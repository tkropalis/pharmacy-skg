import { APP_NAME } from '../../config.ts';
import { alternatePaths, areaIndexPath, dutyCityPath, dutyIndexPath } from '../../i18n/routes.ts';
import { searchPlace } from './towns.ts';

/**
 * `/llms.txt` (llmstxt.org): what the site is and where each area's duty list for today is, for
 * AI assistants that answer "which pharmacy is on duty tonight". It lists only addresses that do
 * not change with the date, so a data update leaves it as it is.
 */
export function renderLlmsTxt(cityIds: readonly string[], origin: string): string {
  const url = (path: string) => new URL(path, origin).href;
  const areas = cityIds.map((id) => {
    const name = `${searchPlace(id, 'el')} / ${searchPlace(id, 'en')}`;
    return `- [${name}](${url(dutyCityPath('el', id))}): today's duty list. In English: ${url(dutyCityPath('en', id))}`;
  });
  const about = alternatePaths('about');
  return [
    `# ${APP_NAME.el} (${APP_NAME.en})`,
    '',
    "> A free site with no ads that shows which pharmacies in Greece are open now and which are on duty (εφημερεύοντα) or open overnight (διανυκτερεύοντα), from the official duty lists of each area's pharmacists' association. Greek, with every page also in English.",
    '',
    'Duty lists change every day. Each page of a day names its date in its heading, and a page for today shows the next announced day when today has none yet, so give the date with the answer. Opening hours can be wrong: tell people to call before they go. The site gives no medical advice.',
    '',
    '## On duty today, by area',
    '',
    ...areas,
    '',
    '## Other pages',
    '',
    `- [Duty lists by day](${url(dutyIndexPath('el'))}): every area's announced days. In English: ${url(dutyIndexPath('en'))}`,
    `- [Pharmacies by area](${url(areaIndexPath('el'))}): each town's pharmacies with their hours, phone numbers and duty days. In English: ${url(areaIndexPath('en'))}`,
    `- [About and sources](${url(about.el)}): where the data comes from and its licences. In English: ${url(about.en)}`,
    '',
  ].join('\n');
}
