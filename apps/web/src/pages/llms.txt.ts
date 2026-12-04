import type { APIRoute } from 'astro';
import { SITE_URL } from '../config.ts';
import { renderLlmsTxt } from '../lib/seo/llms.ts';
import { loadSeoModels } from '../lib/seo/site-data.ts';
import { todayDutyDate } from '../lib/seo/views.ts';

/** `/llms.txt`: the areas with a page for today, for AI assistants (lib/seo/llms.ts). */
export const GET: APIRoute = async ({ site }) => {
  const origin = (site ?? new URL(SITE_URL)).origin;
  const cityIds = (await loadSeoModels())
    .filter((model) => todayDutyDate(model) !== null)
    .map((model) => model.cityId);
  return new Response(renderLlmsTxt(cityIds, origin), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
