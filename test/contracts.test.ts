import { describe, expect, it } from 'vitest';
import { providerContract, userContract } from '@mail-otter/contracts';
import {
  OAuth2CallbackQuerySchema,
  OutlookWebhookBodySchema,
  TokenQuerySchema,
  UpdateCurrentUserBodySchema,
} from '../packages/contracts/src/schemas';

/**
 * `@mail-otter/contracts` is zod and the contract kit only, so the SPA bundle never reaches a backend
 * package. These pin what the contracts declare: which surface each endpoint is on, and the validation
 * that used to live in the path-keyed `RequestInputSchemas` registry before the endpoints moved.
 */
const endpoints = (contract: Record<string, { method: string; path: string; auth: string }>) =>
  Object.values(contract).map((endpoint) => ({ method: endpoint.method, path: endpoint.path, auth: endpoint.auth }));

describe('the contracts keep the wire shape the routes had', () => {
  it('serves the account on /user/me behind Access', () => {
    expect(endpoints(userContract)).toEqual([
      { method: 'GET', path: '/user/me', auth: 'access' },
      { method: 'PUT', path: '/user/me', auth: 'access' },
    ]);
  });

  it('keeps every provider call public, under /api, on the paths providers were given', () => {
    expect(endpoints(providerContract)).toEqual([
      { method: 'GET', path: '/api/oauth2/callback/:applicationId', auth: 'public' },
      { method: 'POST', path: '/api/webhooks/gmail/:applicationId', auth: 'public' },
      { method: 'POST', path: '/api/webhooks/fastmail/:applicationId', auth: 'public' },
      { method: 'GET', path: '/api/webhooks/outlook/:applicationId', auth: 'public' },
      { method: 'POST', path: '/api/webhooks/outlook/:applicationId', auth: 'public' },
      { method: 'GET', path: '/api/webhooks/outlook/lifecycle/:applicationId', auth: 'public' },
      { method: 'POST', path: '/api/webhooks/outlook/lifecycle/:applicationId', auth: 'public' },
    ]);
  });
});

describe('validation that moved with the endpoints', () => {
  it('requires a preferred language and bounds its length', () => {
    expect(UpdateCurrentUserBodySchema.safeParse({}).success).toBe(false);
    expect(UpdateCurrentUserBodySchema.safeParse({ preferredLanguage: ' '.repeat(3) }).success).toBe(false);
    expect(UpdateCurrentUserBodySchema.safeParse({ preferredLanguage: 'x'.repeat(33) }).success).toBe(false);
    expect(UpdateCurrentUserBodySchema.safeParse({ preferredLanguage: 'de' }).success).toBe(true);
  });

  it('accepts an OAuth2 callback only with an error, or with both code and state', () => {
    expect(OAuth2CallbackQuerySchema.safeParse({ error: 'access_denied' }).success).toBe(true);
    expect(OAuth2CallbackQuerySchema.safeParse({ code: 'c', state: 's' }).success).toBe(true);
    expect(OAuth2CallbackQuerySchema.safeParse({ code: 'c' }).success).toBe(false);
    expect(OAuth2CallbackQuerySchema.safeParse({}).success).toBe(false);
  });

  it('requires a bounded webhook token', () => {
    expect(TokenQuerySchema.safeParse({}).success).toBe(false);
    expect(TokenQuerySchema.safeParse({ token: 'x'.repeat(257) }).success).toBe(false);
    expect(TokenQuerySchema.safeParse({ token: 'secret' }).success).toBe(true);
  });

  it('lets an Outlook body omit its notifications, as the handshake carries none', () => {
    expect(OutlookWebhookBodySchema.safeParse({}).success).toBe(true);
    expect(OutlookWebhookBodySchema.safeParse({ value: [{ subscriptionId: 's-1' }] }).success).toBe(true);
    expect(OutlookWebhookBodySchema.safeParse({ value: [{}] }).success).toBe(false);
  });
});
