import { describe, expect, it } from 'vitest';
import { renderLlmsTxt } from './llms.ts';

describe('renderLlmsTxt', () => {
  const text = renderLlmsTxt(['thessaloniki', 'magnesia'], 'https://example.test');

  it('starts with the name and a one-line summary, as llmstxt.org asks', () => {
    const lines = text.split('\n');
    expect(lines[0]).toBe('# Ανοιχτά Φαρμακεία (Open Pharmacies)');
    expect(lines[2]?.startsWith('> ')).toBe(true);
  });

  it("links each area's page for today in both languages, under the names people search", () => {
    expect(text).toContain(
      "- [Θεσσαλονίκη / Thessaloniki](https://example.test/efimeries/thessaloniki/): today's duty list. In English: https://example.test/en/duty/thessaloniki/",
    );
    expect(text).toContain(
      '- [Βόλος, Μαγνησία / Volos, Magnesia](https://example.test/efimeries/magnesia/)',
    );
  });

  it('carries no dated address, so a data update does not change it', () => {
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it('links the indexes and the sources', () => {
    expect(text).toContain('https://example.test/efimeries/');
    expect(text).toContain('https://example.test/perioxi/');
    expect(text).toContain('https://example.test/plirofories/');
    expect(text).not.toContain('—');
  });
});
