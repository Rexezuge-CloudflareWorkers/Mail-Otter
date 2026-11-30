import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, apiDelete, apiGet, apiPost, apiPut, createClient } from '@/lib/api';
import { formatNumberLocale, resolveLocale } from '@/lib/locale';
import { LANGUAGE_STORAGE_KEY } from '@/i18n';

const jsonResponse = (body: unknown, init: ResponseInit = {}): Response =>
  // `init` may carry its own headers (e.g. the D1 bookmark), so the status and
  // content type are defaults rather than fixed.
  Response.json(body, { status: 200, ...init });

describe('api client', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // A fresh Response per call: a Response body can only be read once.
    fetchMock = vi.fn().mockImplementation((): Promise<Response> => Promise.resolve(jsonResponse({ ok: true })));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /*
   * `RequestInit.body` is a `BodyInit`; these tests only ever send JSON, so the
   * narrowing cast is sound.
   */
  const bodyText = (): string => lastInit()?.body as string;

  const lastInit = (): RequestInit | undefined => {
    const calls = fetchMock.mock.calls;
    // Index form, not `.at(-1)`: this package targets ES2020, where `Array#at`
    // ships in every browser but is absent from the lib's types. See the
    // `apps/web` block in `eslint.config.mjs`.
    const last = calls[calls.length - 1];
    return last?.[1] as RequestInit | undefined;
  };
  const headerOf = (init: RequestInit | undefined, name: string): string | null => {
    const headers = init?.headers;
    if (!headers) return null;
    if (headers instanceof Headers) return headers.get(name);
    // Covers both the tuple and record forms of `HeadersInit`.
    return new Headers(headers).get(name);
  };

  describe('errors', () => {
    it('surfaces the server envelope message', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ Exception: { Type: 'BadRequest', Message: 'bad input' } }, { status: 400 }));
      await expect(apiGet('/user/applications')).rejects.toThrow('bad input');
    });

    it('decodes the legacy error shape', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'Failure', message: 'legacy failure' }, { status: 500 }));
      await expect(apiGet('/user/applications')).rejects.toThrow('legacy failure');
    });

    it('carries the status on the error', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({}, { status: 503 }));
      await expect(apiGet('/user/applications')).rejects.toMatchObject({ status: 503 });
    });
  });

  describe('contract client', () => {
    it('reads and updates the current user through the user contract', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ email: 'a@example.com' }));
      await expect(api.getCurrentUser()).resolves.toEqual({ email: 'a@example.com' });
      expect(String(fetchMock.mock.calls[0][0])).toBe('/user/me');

      fetchMock.mockResolvedValueOnce(jsonResponse({ email: 'a@example.com', preferredLanguage: 'de' }));
      await api.updateCurrentUser({ body: { preferredLanguage: 'de' } });
      expect(String(fetchMock.mock.calls[1][0])).toBe('/user/me');
      expect(lastInit()?.method).toBe('PUT');
      expect(bodyText()).toBe('{"preferredLanguage":"de"}');
    });
  });

  describe('query building', () => {
    it('appends params and omits undefined and empty values', async () => {
      await apiGet('/user/actions', { status: 'pending', cursor: undefined, applicationId: '', limit: '10' });
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url).toContain('status=pending');
      expect(url).toContain('limit=10');
      expect(url).not.toContain('cursor');
      expect(url).not.toContain('applicationId');
    });

    it('repeats a key for each array value', async () => {
      await apiGet('/user/activity', { types: ['action_created', 'action_executed'] });
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url.match(/types=/g)).toHaveLength(2);
      expect(url).toContain('types=action_created');
      expect(url).toContain('types=action_executed');
    });

    it('omits the question mark when there are no params', async () => {
      await apiGet('/user/applications');
      expect(String(fetchMock.mock.calls[0][0])).toBe('/user/applications');
    });
  });

  describe('request bodies', () => {
    it('sends JSON for a POST', async () => {
      await apiPost('/user/chat', { query: 'hi' });
      const init = lastInit();
      expect(init?.method).toBe('POST');
      expect(bodyText()).toBe('{"query":"hi"}');
      expect(headerOf(init, 'Content-Type')).toBe('application/json');
    });

    it('sends no body when one is not supplied', async () => {
      await apiPost('/user/application/integration/test');
      expect(lastInit()?.body).toBeUndefined();
    });

    it('uses the right verb for PUT and DELETE', async () => {
      await apiPut('/user/me', { preferredLanguage: 'de' });
      expect(lastInit()?.method).toBe('PUT');
      await apiDelete('/user/application/integration', { integrationId: 'x' });
      expect(lastInit()?.method).toBe('DELETE');
    });
  });

  describe('D1 bookmark handling', () => {
    // A client owns its bookmark store, so each test builds its own over the stubbed transport.
    const client = () => createClient((input, init) => fetch(input, init)).apiClient;

    it('sends the bookmark back on subsequent requests', async () => {
      const apiClient = client();
      fetchMock.mockResolvedValueOnce(jsonResponse({}, { headers: { 'x-d1-bookmark': 'bookmark-2' } }));
      await apiClient.get('/user/me');
      expect(headerOf(fetchMock.mock.calls[0]?.[1] as RequestInit | undefined, 'x-d1-bookmark')).toBeNull();

      await apiClient.get('/user/applications');
      expect(headerOf(lastInit(), 'x-d1-bookmark')).toBe('bookmark-2');
    });

    it('keeps the newest bookmark rather than regressing', async () => {
      const apiClient = client();
      fetchMock.mockResolvedValueOnce(jsonResponse({}, { headers: { 'x-d1-bookmark': 'bookmark-5' } }));
      await apiClient.get('/user/me');
      fetchMock.mockResolvedValueOnce(jsonResponse({}, { headers: { 'x-d1-bookmark': 'bookmark-1' } }));
      await apiClient.get('/user/me');

      // The stale 'bookmark-1' must not replace 'bookmark-5'.
      fetchMock.mockImplementation((): unknown => jsonResponse({}));
      await apiClient.get('/user/applications');
      expect(headerOf(lastInit(), 'x-d1-bookmark')).toBe('bookmark-5');
    });

    it('ignores an empty bookmark header', async () => {
      const apiClient = client();
      fetchMock.mockResolvedValueOnce(jsonResponse({}, { headers: { 'x-d1-bookmark': ' '.repeat(3) } }));
      await apiClient.get('/user/me');
      fetchMock.mockImplementation((): unknown => jsonResponse({}));
      await apiClient.get('/user/applications');
      expect(headerOf(lastInit(), 'x-d1-bookmark')).toBeNull();
    });
  });
});

describe('locale resolution', () => {
  beforeEach(() => {
    // Node 24 exposes its own `localStorage` global (experimental, and absent
    // without --localstorage-file), so Vitest's jsdom environment does not copy
    // the jsdom Storage object over it. These tests need the real Storage; the
    // jsdom instance Vitest installs is still available on `globalThis.jsdom`.
    const jsdomWindow = (globalThis as { jsdom?: { window: Window & typeof globalThis } }).jsdom?.window;
    if (jsdomWindow) vi.stubGlobal('localStorage', jsdomWindow.localStorage);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('prefers an explicit language', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'fr');
    expect(resolveLocale('de')).toBe('de');
  });

  it('falls back to the stored preference', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'ja');
    expect(resolveLocale()).toBe('ja');
  });

  it('falls back to the browser language, then to English', () => {
    localStorage.clear();
    expect(resolveLocale()).toBe('en');
  });

  it('normalizes a regional tag to a supported locale', () => {
    localStorage.clear();
    expect(resolveLocale('de-AT')).toBe('de');
  });

  it('survives a localStorage that throws', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(resolveLocale()).toBe('en');
    getItem.mockRestore();
  });

  it('formats numbers for the resolved locale', () => {
    expect(formatNumberLocale(1234.5, 'de')).toBe((1234.5).toLocaleString('de'));
    expect(formatNumberLocale(1234.5, 'en', { maximumFractionDigits: 0 })).toBe('1,235');
  });
});
