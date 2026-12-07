import { createRoot } from 'react-dom/client';
import type { Locale } from '@pharmacy-skg/core';
import { appEl } from '../../i18n/app.el.ts';
import { appEn } from '../../i18n/app.en.ts';
import type { FeedbackTrigger } from '../../lib/feedback.ts';
import { FeedbackBar } from './FeedbackBar.tsx';

/**
 * Shows the "Did this help?" bar. Loaded on demand by scripts/feedback.ts, so no page downloads
 * it until the bar is due. It goes straight into <body>, outside every sticky or transformed
 * parent (the home sheet has its own layer), and leaves no trace when closed.
 */
export function showFeedbackBar(locale: Locale, from: FeedbackTrigger): void {
  const container = document.createElement('div');
  container.className = 'feedback-region';
  document.body.append(container);
  const root = createRoot(container);
  root.render(
    <FeedbackBar
      text={(locale === 'en' ? appEn : appEl).feedback}
      from={from}
      onClosed={() => {
        // After the event or timer that closed it has finished with the tree.
        queueMicrotask(() => {
          root.unmount();
          container.remove();
        });
      }}
    />,
  );
}
