import { bundlesByTag, createSpaI18n } from '@rexezuge/web/i18n';
import en from './locales/en/translation.json';

export const SUPPORTED_LANGUAGES = ['en', 'de', 'fr', 'es', 'it', 'nl', 'pt', 'pl', 'ja', 'zh-CN', 'zh-TW', 'ko'] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/**
 * The SPA's i18next instance, built by the kit.
 *
 * English ships in the main bundle; every other language is one lazily-loaded
 * chunk (`import.meta.glob` is static so Vite emits a chunk per locale instead of
 * a variable dynamic import that warns INEFFECTIVE_DYNAMIC_IMPORT and can 404
 * under Workers Assets serving). Tag resolution is the kit's: `zh-HK` and
 * `zh-Hant-TW` resolve to `zh-TW`, the other `zh-*` tags to `zh-CN`.
 */
export const spaI18n = createSpaI18n({
  supported: SUPPORTED_LANGUAGES,
  fallback: 'en',
  resources: { en },
  // English is eager (above), so it is left out of the lazy set: a loader for it would be a dynamic import of a module
  // that is already statically imported, which the bundler reports and cannot split.
  loaders: bundlesByTag(import.meta.glob(['./locales/*/translation.json', '!./locales/en/translation.json'])),
  storageKey: 'mail-otter-lng',
});

export const LANGUAGE_STORAGE_KEY: string = spaI18n.storageKey;

export const normalizeLanguage = (tag: string | null | undefined): SupportedLanguage => spaI18n.normalize(tag);
