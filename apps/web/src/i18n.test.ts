import { describe, expect, it } from 'vitest';
import { LANGUAGE_STORAGE_KEY, SUPPORTED_LANGUAGES, normalizeLanguage, spaI18n } from './i18n';

/**
 * Tag resolution is the kit's (`createSpaI18n`). These pin the outcomes this app
 * relies on, including the one that changed when the local resolver was dropped.
 */
describe('normalizeLanguage', () => {
  it.each([
    ['de', 'de'],
    ['de-AT', 'de'],
    ['pt_BR', 'pt'],
    ['zh-CN', 'zh-CN'],
    ['zh-TW', 'zh-TW'],
    ['zh', 'zh-CN'],
  ])('resolves %s to %s', (tag, expected) => {
    expect(normalizeLanguage(tag)).toBe(expected);
  });

  it('sends Traditional Chinese regions to zh-TW rather than zh-CN', () => {
    expect(normalizeLanguage('zh-HK')).toBe('zh-TW');
    expect(normalizeLanguage('zh-Hant-TW')).toBe('zh-TW');
  });

  it('falls back to English for an unsupported or missing tag', () => {
    expect(normalizeLanguage('xx')).toBe('en');
    expect(normalizeLanguage(null)).toBe('en');
    expect(normalizeLanguage(undefined)).toBe('en');
  });

  it('only ever answers a supported language', () => {
    for (const tag of ['en-GB', 'fr-CA', 'ko-KR', 'ja-JP', 'es-MX']) {
      expect(SUPPORTED_LANGUAGES).toContain(normalizeLanguage(tag));
    }
  });
});

describe('storage key', () => {
  it('keeps the key existing browsers already stored their choice under', () => {
    expect(LANGUAGE_STORAGE_KEY).toBe('mail-otter-lng');
  });
});

describe('bundle loading', () => {
  it('loads every non-English bundle lazily and switches to it', async () => {
    for (const tag of SUPPORTED_LANGUAGES) {
      await expect(spaI18n.load(tag)).resolves.toBeUndefined();
    }
    await spaI18n.load('en');
  });
});
