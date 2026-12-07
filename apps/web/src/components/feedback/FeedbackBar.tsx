import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Dictionary } from '../../i18n/index.ts';
import { track, trackOnce } from '../../lib/analytics.ts';
import { COMMENT_MAX, loadState, recordDone, saveState, sendFeedback } from '../../lib/feedback.ts';
import type { FeedbackAnswer, FeedbackTrigger } from '../../lib/feedback.ts';
import { Icon } from '../app/icons.tsx';
import './feedback.css';

type Text = Dictionary['app']['feedback'];

interface FeedbackBarProps {
  readonly text: Text;
  /** What brought the bar up, for the counted event. */
  readonly from: FeedbackTrigger;
  /** Takes the bar off the page. */
  readonly onClosed: () => void;
}

type Stage = 'ask' | 'comment' | 'sent';

const SPACE_PROPERTY = '--feedback-space';
const ACTIVE_CLASS = 'has-feedback-bar';
const SENT_MS = 2000;

/** Not again for 30 days, after a thumb or a close (lib/feedback.ts). */
function markDone(): void {
  saveState(recordDone(loadState(), Date.now()));
}

/**
 * "Σας βοήθησε;" (decision D33): a floating bar with two thumbs and a close. A thumb is counted
 * at once; the same box then grows in place to offer one optional comment, emailed privately
 * to the owner. While it shows, it keeps its room at the bottom of the screen (like the update
 * notice), so the home sheet and the pages end above it and it never covers a Call button.
 */
export function FeedbackBar({ text, from, onClosed }: FeedbackBarProps) {
  const [stage, setStage] = useState<Stage>('ask');
  const [answer, setAnswer] = useState<FeedbackAnswer | null>(null);
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLParagraphElement>(null);

  // Counted once a page view, so the report can tell shown from answered, closed and ignored.
  useEffect(() => {
    trackOnce('bar', 'feedback-shown', { from });
  }, [from]);

  // The room the bar takes, measured, so nothing under it is covered while it grows.
  useLayoutEffect(() => {
    const node = box.current;
    if (node === null) return;
    const root = document.documentElement;
    const publish = () => {
      const { height } = node.getBoundingClientRect();
      root.style.setProperty(
        SPACE_PROPERTY,
        `calc(${Math.ceil(height)}px + 1.5rem + env(safe-area-inset-bottom, 0px))`,
      );
    };
    root.classList.add(ACTIVE_CLASS);
    publish();
    const observer = 'ResizeObserver' in window ? new ResizeObserver(publish) : null;
    observer?.observe(node);
    return () => {
      observer?.disconnect();
      root.classList.remove(ACTIVE_CLASS);
      root.style.removeProperty(SPACE_PROPERTY);
    };
  }, []);

  // The comment area opens on the frame after it is drawn closed, so it grows rather than jumps.
  useEffect(() => {
    if (stage !== 'comment') return;
    const frame = requestAnimationFrame(() => setOpen(true));
    title.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(frame);
  }, [stage]);

  useEffect(() => {
    if (stage !== 'sent') return;
    // Send went with the form: keep the focus in the bar instead of on <body>.
    if (document.activeElement === document.body) box.current?.focus({ preventScroll: true });
    const timer = window.setTimeout(close, SENT_MS);
    return () => window.clearTimeout(timer);
  }, [stage]);

  function close() {
    // Keyboard and screen-reader users would otherwise be dropped on <body>.
    if (box.current?.contains(document.activeElement)) {
      document.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true });
    }
    onClosed();
  }

  function dismiss() {
    if (answer === null) markDone();
    track('feedback-closed', { stage: answer === null ? 'ask' : 'comment' });
    close();
  }

  function choose(chosen: FeedbackAnswer) {
    markDone();
    track('feedback', { answer: chosen, from });
    setAnswer(chosen);
    setStage('comment');
  }

  async function submit() {
    if (answer === null || sending.current) return;
    // Nothing typed: the thumb is already counted, so the bar just goes.
    if (comment.trim() === '') {
      close();
      return;
    }
    sending.current = true;
    setFailed(false);
    const ok = await sendFeedback(answer, comment, window.location.pathname);
    sending.current = false;
    if (ok) setStage('sent');
    else setFailed(true);
  }

  return (
    <div ref={box} className="feedback-bar" role="group" aria-label={text.question} tabIndex={-1}>
      {/* One live region for the whole bar, there from the start, so the outcome is announced. */}
      <p className="sr-only" role="status">
        {stage === 'sent' ? text.sent : failed ? text.failed : ''}
      </p>

      {stage === 'ask' && (
        <div className="feedback-row">
          <p className="feedback-question">{text.question}</p>
          <button
            type="button"
            className="icon-button"
            aria-label={text.up}
            onClick={() => choose('up')}
          >
            <Icon name="thumbsUp" size={20} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={text.down}
            onClick={() => choose('down')}
          >
            <Icon name="thumbsDown" size={20} />
          </button>
          <button type="button" className="icon-button" aria-label={text.close} onClick={dismiss}>
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      {stage === 'comment' && (
        <>
          <div className="feedback-row">
            <p ref={title} className="feedback-question" tabIndex={-1}>
              {text.thanks}
            </p>
            <button type="button" className="icon-button" aria-label={text.close} onClick={dismiss}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="feedback-more" data-open={open || undefined}>
            <form
              className="feedback-form"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <textarea
                className="feedback-field"
                rows={2}
                maxLength={COMMENT_MAX}
                placeholder={text.placeholder}
                aria-label={text.placeholder}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
              />
              <div className="feedback-actions">
                <p className="feedback-status" aria-hidden="true">
                  {failed ? text.failed : ''}
                </p>
                <button type="submit" className="button">
                  {text.send}
                </button>
              </div>
            </form>
          </div>
        </>
      )}

      {stage === 'sent' && (
        <div className="feedback-row">
          <p className="feedback-question" aria-hidden="true">
            {text.sent}
          </p>
        </div>
      )}
    </div>
  );
}
