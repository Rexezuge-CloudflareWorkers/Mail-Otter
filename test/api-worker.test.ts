import { NotFoundError } from '@rexezuge/errors';
import { accessJwksFetch, createMemoryD1, forgeAccessJwt, resetRateLimitForTests } from '@rexezuge/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The deployed worker (`MailOtterWorker`) end to end through `createApiApp`, with real
 * RS256-signed Access tokens and the services behind the routes mocked.
 *
 * What this pins is the HTTP boundary: Access authentication, the CSRF and content
 * guards on `/user/*` (a mutation with no `Origin` is rejected), the body ceiling,
 * contract validation, and that the provider callbacks and webhooks, which are not
 * browser calls, still work with no `Origin` and no Access session. The Microsoft
 * Graph `validationToken` handshake is covered both ways it can arrive.
 */
const {
  upsertUser,
  getCurrentUserSummary,
  updatePreferredLanguage,
  listUserApplications,
  handleGmail,
  handleFastmail,
  handleOutlook,
  handleLifecycle,
  completeCallback,
  confirmationResponse,
  executeWithToken,
} = vi.hoisted(() => ({
  upsertUser: vi.fn(),
  getCurrentUserSummary: vi.fn(),
  updatePreferredLanguage: vi.fn(),
  listUserApplications: vi.fn(),
  handleGmail: vi.fn(),
  handleFastmail: vi.fn(),
  handleOutlook: vi.fn(),
  handleLifecycle: vi.fn(),
  completeCallback: vi.fn(),
  confirmationResponse: vi.fn(),
  executeWithToken: vi.fn(),
}));

vi.mock('@mail-otter/backend-services/composition', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mail-otter/backend-services/composition')>();
  const services = new Map<symbol, unknown>([
    [actual.Tokens.UserService, { upsertUser, getCurrentUserSummary, updatePreferredLanguage }],
    [actual.Tokens.ApplicationService, { listUserApplications }],
    [actual.Tokens.OAuth2AuthorizationService, { completeCallback }],
  ]);
  return { ...actual, createRequestScope: () => ({ get: (token: symbol) => services.get(token) }) };
});

vi.mock('@mail-otter/backend-services/webhook', () => ({
  GmailWebhookService: { handleNotification: handleGmail },
  FastmailWebhookService: { handleNotification: handleFastmail },
  OutlookWebhookService: { handleNotifications: handleOutlook, handleLifecycleNotifications: handleLifecycle },
}));

vi.mock('@mail-otter/backend-services/action', () => ({
  ActionService: { getConfirmationResponse: confirmationResponse, executeActionWithToken: executeWithToken },
}));

import { MailOtterWorker } from '@/workers';

const TEAM = 'https://team.example.com';
const AUD = 'aud-123';
const ORIGIN = 'https://app.example.com';
const APP_ID = '123e4567-e89b-42d3-a456-426614174000';

const db = createMemoryD1();
const sessionFor = (constraint: unknown) => Object.assign(db.asD1(), { getBookmark: () => `bm-for-${String(constraint)}` });
const withSession = vi.fn((constraint?: unknown) => sessionFor(constraint));
const env = {
  DB: Object.assign(db.asD1<D1Database>(), { withSession }),
  TEAM_DOMAIN: TEAM,
  POLICY_AUD: AUD,
} as unknown as Env;

const worker = new MailOtterWorker();
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;

async function call(path: string, init: RequestInit & { signedIn?: boolean } = {}): Promise<Response> {
  const { signedIn = true, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (signedIn)
    headers.set(
      'cf-access-jwt-assertion',
      await forgeAccessJwt({ email: 'alice@example.com', aud: AUD, teamDomain: TEAM, emailVerified: true }),
    );
  return worker.fetch(new Request(new URL(path, ORIGIN), { ...rest, headers }), env, ctx);
}

const json = (body: unknown, method = 'PUT'): RequestInit => ({
  method,
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', origin: ORIGIN },
});

const SUMMARY = {
  preferredLanguage: null,
  limits: { maxApplicationsPerUser: 20, maxContextDocumentsPerApplication: 5 },
  aiUsage: { estimatedNeurons: 0, dailyNeuronLimit: 10, fallbackThreshold: 8 },
};

describe('MailOtterWorker over createApiApp', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', accessJwksFetch(TEAM));
    resetRateLimitForTests();
    for (const level of ['warn', 'error', 'info', 'debug'] as const) vi.spyOn(console, level).mockImplementation(() => {});
    upsertUser.mockResolvedValue({ id: 'user-1', email: 'alice@example.com', anchorEmail: 'alice@anchor.example' });
    getCurrentUserSummary.mockResolvedValue(SUMMARY);
    updatePreferredLanguage.mockResolvedValue('de');
    listUserApplications.mockResolvedValue([]);
    for (const spy of [handleGmail, handleFastmail, handleOutlook, handleLifecycle, completeCallback]) spy.mockResolvedValue(undefined);
    confirmationResponse.mockResolvedValue({ statusCode: 200, html: '<form>confirm</form>' });
    executeWithToken.mockResolvedValue({ statusCode: 200, html: '<p>done</p>' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  describe('Access authentication', () => {
    it('serves the account to a signed-in caller, no-store, with the D1 bookmark round-tripped', async () => {
      const response = await call('/user/me');
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({ email: 'alice@example.com', limits: { maxApplicationsPerUser: 20 } });
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(response.headers.get('x-d1-bookmark')).toBe('bm-for-first-primary');
      expect(response.headers.get('x-request-id')).toBeTruthy();
    });

    it('resumes the session a caller names with its bookmark', async () => {
      await call('/user/me', { headers: { 'x-d1-bookmark': 'bookmark-7' } });
      expect(withSession).toHaveBeenCalledWith('bookmark-7');
    });

    it('rejects a request with no Access token', async () => {
      const response = await call('/user/me', { signedIn: false });
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toHaveProperty('Exception.Type');
      expect(upsertUser).not.toHaveBeenCalled();
    });

    it('rejects a token whose email is unverified', async () => {
      const token = await forgeAccessJwt({ email: 'alice@example.com', aud: AUD, teamDomain: TEAM, emailVerified: false });
      const response = await worker.fetch(new Request(`${ORIGIN}/user/me`, { headers: { 'cf-access-jwt-assertion': token } }), env, ctx);
      expect(response.status).toBe(401);
    });

    it('fails closed when the account cannot be resolved', async () => {
      upsertUser.mockResolvedValue({ id: '', email: 'alice@example.com', anchorEmail: 'alice@anchor.example' });
      expect((await call('/user/me')).status).toBe(401);
    });

    it('hands the class routes the frozen anchor as well as the account id', async () => {
      await call('/user/applications');
      expect(listUserApplications).toHaveBeenCalledWith(
        { id: 'user-1', email: 'alice@example.com', anchorEmail: 'alice@anchor.example' },
        expect.any(Request),
      );
    });
  });

  describe('the OpenAPI document', () => {
    it('says a converted /user endpoint sits behind Cloudflare Access', async () => {
      const response = await call('/openapi.json', { signedIn: false });
      const document = (await response.json()) as {
        components: { securitySchemes: Record<string, { in?: string; name?: string }> };
        paths: Record<string, Record<string, { security?: unknown }>>;
      };

      expect(response.status).toBe(200);
      expect(document.components.securitySchemes.CloudflareAccess).toMatchObject({ in: 'header', name: 'Cf-Access-Jwt-Assertion' });
      expect(document.paths['/user/me']?.get?.security).toEqual([{ CloudflareAccess: [] }]);
    });
  });

  describe('request guards on /user/*', () => {
    it('rejects a mutation that carries neither Origin nor Referer', async () => {
      const response = await call('/user/me', {
        method: 'PUT',
        body: JSON.stringify({ preferredLanguage: 'de' }),
        headers: { 'content-type': 'application/json' },
      });
      expect(response.status).toBe(403);
      expect(updatePreferredLanguage).not.toHaveBeenCalled();
    });

    it('rejects a mutation from another origin, on a contract route and on a class route', async () => {
      const cross = {
        ...json({ preferredLanguage: 'de' }),
        headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      };
      expect((await call('/user/me', cross)).status).toBe(403);
      expect((await call('/user/application', { ...cross, method: 'DELETE' })).status).toBe(403);
      expect(updatePreferredLanguage).not.toHaveBeenCalled();
    });

    it('rejects a DELETE without an Origin too', async () => {
      const response = await call('/user/application', { method: 'DELETE', body: JSON.stringify({ applicationId: APP_ID }) });
      expect(response.status).toBe(403);
    });

    it('rejects a mutation that is not JSON', async () => {
      const response = await call('/user/me', { method: 'PUT', body: 'x=1', headers: { 'content-type': 'text/plain', origin: ORIGIN } });
      expect(response.status).toBe(415);
    });

    it('rejects a body over the 1 MiB ceiling', async () => {
      const response = await call('/user/chat', json({ query: 'x'.repeat(1_100_000) }, 'POST'));
      expect(response.status).toBe(413);
    });

    it('answers a method outside the allow-list with 405, and a cross-origin preflight is no longer approved', async () => {
      expect((await call('/user/me', { method: 'PROPFIND' })).status).toBe(405);
      const preflight = await call('/user/me', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
      expect(preflight.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('accepts a same-origin JSON mutation and validates it against the contract', async () => {
      const ok = await call('/user/me', json({ preferredLanguage: 'de' }));
      expect(ok.status).toBe(200);
      await expect(ok.json()).resolves.toMatchObject({ email: 'alice@example.com', preferredLanguage: 'de' });
      expect(updatePreferredLanguage).toHaveBeenCalledWith('alice@example.com', 'de');

      expect((await call('/user/me', json({}))).status).toBe(400);
      expect((await call('/user/me', json({ preferredLanguage: 'xx-unsupported' }))).status).toBe(400);
    });

    it('accepts a Referer from the same origin in place of Origin', async () => {
      const response = await call('/user/me', {
        method: 'PUT',
        body: JSON.stringify({ preferredLanguage: 'de' }),
        headers: { 'content-type': 'application/json', referer: `${ORIGIN}/user/` },
      });
      expect(response.status).toBe(200);
    });

    it('answers a class route failure in the family envelope, masking a 5xx', async () => {
      listUserApplications.mockRejectedValueOnce(new NotFoundError('Connected application was not found.'));
      const missing = await call('/user/applications');
      expect(missing.status).toBe(404);
      await expect(missing.json()).resolves.toEqual({ Exception: { Type: 'NotFound', Message: 'Connected application was not found.' } });

      listUserApplications.mockRejectedValueOnce(new Error('D1_ERROR: no such table secret_table'));
      const broken = await call('/user/applications');
      expect(broken.status).toBe(500);
      const body = JSON.stringify(await broken.json());
      expect(body).not.toContain('secret_table');
      expect(body).toContain('Exception');
    });

    it('still validates a class route through the registry', async () => {
      const response = await call('/user/application', { ...json({ applicationId: 'not-a-uuid' }), method: 'DELETE' });
      expect(response.status).toBe(400);
    });
  });

  describe('provider calls (not browser-originated)', () => {
    it('accepts a Gmail push with no Origin and no Access session', async () => {
      const response = await call(`/api/webhooks/gmail/${APP_ID}?token=secret`, {
        signedIn: false,
        method: 'POST',
        body: JSON.stringify({ message: { data: 'eyJ9', messageId: 'm-1' } }),
        headers: { 'content-type': 'application/json' },
      });
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ message: 'accepted' });
      expect(handleGmail).toHaveBeenCalledWith(
        expect.objectContaining({ applicationId: APP_ID, token: 'secret', pubsubMessageId: 'm-1' }),
        expect.anything(),
      );
    });

    it('rejects a Gmail push without its token', async () => {
      const response = await call(`/api/webhooks/gmail/${APP_ID}`, {
        signedIn: false,
        method: 'POST',
        body: JSON.stringify({ message: { data: 'eyJ9' } }),
        headers: { 'content-type': 'application/json' },
      });
      expect(response.status).toBe(400);
      expect(handleGmail).not.toHaveBeenCalled();
    });

    it('accepts a Fastmail push and requires its emailId', async () => {
      const headers = { 'content-type': 'application/json' };
      const ok = await call(`/api/webhooks/fastmail/${APP_ID}?token=secret`, {
        signedIn: false,
        method: 'POST',
        body: JSON.stringify({ emailId: 'e-1', type: 'EmailDelivery' }),
        headers,
      });
      expect(ok.status).toBe(200);
      expect(handleFastmail).toHaveBeenCalledWith(
        expect.objectContaining({ applicationId: APP_ID, token: 'secret', emailId: 'e-1' }),
        expect.anything(),
      );
      const missing = await call(`/api/webhooks/fastmail/${APP_ID}?token=secret`, {
        signedIn: false,
        method: 'POST',
        body: JSON.stringify({ type: 'EmailDelivery' }),
        headers,
      });
      expect(missing.status).toBe(400);
    });

    it('still refuses a non-JSON webhook body', async () => {
      const response = await call(`/api/webhooks/gmail/${APP_ID}?token=secret`, {
        signedIn: false,
        method: 'POST',
        body: 'data=1',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      });
      expect(response.status).toBe(415);
    });

    it('answers the Outlook handshake with the token as text/plain, as a GET and as an empty POST', async () => {
      for (const path of [`/api/webhooks/outlook/${APP_ID}`, `/api/webhooks/outlook/lifecycle/${APP_ID}`]) {
        const get = await call(`${path}?validationToken=abc%20123`, { signedIn: false });
        expect(get.status).toBe(200);
        expect(get.headers.get('content-type')).toContain('text/plain');
        await expect(get.text()).resolves.toBe('abc 123');
        // Microsoft Graph sends the handshake as an empty POST declared text/plain.
        const post = await call(`${path}?validationToken=abc`, {
          signedIn: false,
          method: 'POST',
          headers: { 'content-length': '0', 'content-type': 'text/plain' },
        });
        expect(post.status).toBe(200);
        expect(post.headers.get('content-type')).toContain('text/plain');
        await expect(post.text()).resolves.toBe('abc');
        // ...and when the declaration and the length are both absent.
        const bare = await call(`${path}?validationToken=abc`, { signedIn: false, method: 'POST' });
        expect(bare.status).toBe(200);
        await expect(bare.text()).resolves.toBe('abc');
      }
      expect(handleOutlook).not.toHaveBeenCalled();
      expect(handleLifecycle).not.toHaveBeenCalled();
    });

    it('keeps the body ceiling and refuses a non-JSON body on the Outlook paths the empty-body allowance covers', async () => {
      const path = `/api/webhooks/outlook/${APP_ID}`;
      const big = await call(path, {
        signedIn: false,
        method: 'POST',
        body: JSON.stringify({ value: [{ subscriptionId: 'x'.repeat(1_100_000) }] }),
        headers: { 'content-type': 'application/json' },
      });
      expect(big.status).toBe(413);
      // Only an empty body skips the content-type guard: one that is there must still be JSON, with or without a Content-Length.
      const notJson = await call(path, { signedIn: false, method: 'POST', body: 'not json', headers: { 'content-type': 'text/plain' } });
      expect(notJson.status).toBe(415);
      expect(handleOutlook).not.toHaveBeenCalled();
    });

    it('queues Outlook notifications and lifecycle events with a 202', async () => {
      const body = JSON.stringify({ value: [{ subscriptionId: 's-1', clientState: 'cs' }] });
      const headers = { 'content-type': 'application/json' };
      const notify = await call(`/api/webhooks/outlook/${APP_ID}`, { signedIn: false, method: 'POST', body, headers });
      expect(notify.status).toBe(202);
      expect(handleOutlook).toHaveBeenCalledWith(
        APP_ID,
        [{ subscriptionId: 's-1', clientState: 'cs' }],
        expect.anything(),
        expect.any(String),
      );
      const lifecycle = await call(`/api/webhooks/outlook/lifecycle/${APP_ID}`, { signedIn: false, method: 'POST', body, headers });
      expect(lifecycle.status).toBe(202);
      expect(handleLifecycle).toHaveBeenCalledWith(APP_ID, expect.any(Array), expect.anything());
    });

    it('redirects the OAuth2 callback into the SPA, on success and on failure', async () => {
      const ok = await call(`/api/oauth2/callback/${APP_ID}?code=c&state=s`, { signedIn: false });
      expect(ok.status).toBe(302);
      expect(ok.headers.get('location')).toBe(`/user/?oauth2=connected&applicationId=${APP_ID}`);

      completeCallback.mockRejectedValueOnce(new Error('state mismatch'));
      const failed = await call(`/api/oauth2/callback/${APP_ID}?code=c&state=s`, { signedIn: false });
      expect(failed.headers.get('location')).toBe('/user/?oauth2=error&message=state%20mismatch');

      const denied = await call(`/api/oauth2/callback/${APP_ID}?error=access_denied`, { signedIn: false });
      expect(denied.headers.get('location')).toBe('/user/?oauth2=error&message=access_denied');

      expect((await call(`/api/oauth2/callback/${APP_ID}`, { signedIn: false })).status).toBe(400);
    });

    it('is not throttled on the webhook paths, but is on the OAuth2 callback', async () => {
      const statuses = new Set<number>();
      for (let index = 0; index < 35; index++) {
        statuses.add((await call(`/api/webhooks/outlook/${APP_ID}?validationToken=t`, { signedIn: false })).status);
      }
      expect(statuses).toEqual(new Set([200]));

      let last = 0;
      for (let index = 0; index < 31; index++) {
        last = (await call(`/api/oauth2/callback/${APP_ID}?code=c&state=s`, { signedIn: false })).status;
      }
      expect(last).toBe(429);
    });
  });

  describe('the emailed action confirmation', () => {
    it('serves the confirmation page with no Access session, no-store', async () => {
      const response = await call('/api/actions/action-1?token=t', { signedIn: false });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/html');
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(confirmationResponse).toHaveBeenCalledWith('action-1', 't', expect.anything());
    });

    it('accepts the confirmation form post, which is urlencoded and unauthenticated by cookie', async () => {
      const response = await call('/api/actions/action-1/execute?token=t', {
        signedIn: false,
        method: 'POST',
        body: '',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      });
      expect(response.status).toBe(200);
      expect(executeWithToken).toHaveBeenCalledWith('action-1', 't', expect.any(Request), expect.anything());
    });

    it('refuses any other body type on the confirmation post, and takes a fieldless post with no type', async () => {
      const text = await call('/api/actions/action-1/execute?token=t', {
        signedIn: false,
        method: 'POST',
        body: 'x=1',
        headers: { 'content-type': 'text/plain' },
      });
      expect(text.status).toBe(415);
      const json = await call('/api/actions/action-1/execute?token=t', {
        signedIn: false,
        method: 'POST',
        body: '{}',
        headers: { 'content-type': 'application/json' },
      });
      expect(json.status).toBe(415);
      const bare = await call('/api/actions/action-1/execute?token=t', { signedIn: false, method: 'POST' });
      expect(bare.status).toBe(200);
    });

    it('does not extend the form-type allowance to the neighbouring action routes', async () => {
      const response = await call('/api/actions/action-1/other?token=t', {
        signedIn: false,
        method: 'POST',
        body: 'x=1',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      });
      expect(response.status).toBe(415);
    });
  });

  describe('D1 sessions', () => {
    it('opens a first-primary session for /api/* and ignores a bookmark a public caller sends', async () => {
      withSession.mockClear();
      const response = await call(`/api/webhooks/outlook/${APP_ID}?validationToken=t`, {
        signedIn: false,
        headers: { 'x-d1-bookmark': 'attacker-chosen' },
      });
      expect(response.headers.get('x-d1-bookmark')).toBeNull();
      expect(withSession).toHaveBeenCalledWith('first-primary');
      expect(withSession).not.toHaveBeenCalledWith('attacker-chosen');
    });
  });

  describe('the shell', () => {
    it('redirects / and /user into the SPA and serves it only behind Access', async () => {
      const root = await call('/', { signedIn: false });
      expect(root.status).toBe(302);
      expect(root.headers.get('location')).toBe('/user/');
      expect((await call('/user/anything', { signedIn: false })).status).toBe(401);
      expect((await call('/user/anything')).status).toBe(200);
      expect((await call('/elsewhere', { signedIn: false })).status).toBe(404);
    });
  });
});
