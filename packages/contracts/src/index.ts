import { defineContract, defineEndpoint } from '@rexezuge/contracts';
import { z } from 'zod';
import {
  AcceptedSchema,
  CurrentUserSchema,
  FastmailWebhookBodySchema,
  GmailWebhookBodySchema,
  OAuth2CallbackQuerySchema,
  OutlookWebhookBodySchema,
  OutlookWebhookQuerySchema,
  TokenQuerySchema,
  UpdateCurrentUserBodySchema,
} from './schemas';

/**
 * The account endpoints, served behind Cloudflare Access and called by the SPA
 * through `createContractClient`.
 */
const userContract = defineContract({
  getCurrentUser: defineEndpoint({
    method: 'GET',
    path: '/user/me',
    summary: 'Get current user',
    tags: ['User'],
    auth: 'access',
    response: CurrentUserSchema,
  }),
  updateCurrentUser: defineEndpoint({
    method: 'PUT',
    path: '/user/me',
    summary: 'Update current user preferences',
    tags: ['User'],
    auth: 'access',
    body: UpdateCurrentUserBodySchema,
    response: CurrentUserSchema,
  }),
});

const applicationParams = z.object({ applicationId: z.string() });

/**
 * What providers call: the OAuth2 redirect and the webhook families.
 *
 * `auth: 'public'` means no Access session: the callback is protected by its
 * one-time `state` and PKCE verifier, the webhooks by a per-subscription secret
 * or `clientState` that the handler checks before anything is enqueued. These are
 * not browser calls, so the SPA never imports this contract.
 */
const providerContract = defineContract({
  oauth2Callback: defineEndpoint({
    method: 'GET',
    path: '/api/oauth2/callback/:applicationId',
    summary: 'OAuth2 provider callback',
    description: 'Redirects to the user UI after the callback is processed.',
    tags: ['OAuth2'],
    auth: 'public',
    params: applicationParams,
    query: OAuth2CallbackQuerySchema,
    response: z.object({}),
  }),
  gmailWebhook: defineEndpoint({
    method: 'POST',
    path: '/api/webhooks/gmail/:applicationId',
    summary: 'Receive Gmail Pub/Sub push notification',
    tags: ['Webhooks'],
    auth: 'public',
    params: applicationParams,
    query: TokenQuerySchema,
    body: GmailWebhookBodySchema,
    response: AcceptedSchema,
  }),
  fastmailWebhook: defineEndpoint({
    method: 'POST',
    path: '/api/webhooks/fastmail/:applicationId',
    summary: 'Receive Fastmail JMAP push notification',
    tags: ['Webhooks'],
    auth: 'public',
    params: applicationParams,
    query: TokenQuerySchema,
    body: FastmailWebhookBodySchema,
    response: AcceptedSchema,
  }),
  outlookWebhookValidation: defineEndpoint({
    method: 'GET',
    path: '/api/webhooks/outlook/:applicationId',
    summary: 'Answer the Microsoft Graph validation handshake',
    tags: ['Webhooks'],
    auth: 'public',
    params: applicationParams,
    query: OutlookWebhookQuerySchema,
    response: AcceptedSchema,
  }),
  outlookWebhook: defineEndpoint({
    method: 'POST',
    path: '/api/webhooks/outlook/:applicationId',
    summary: 'Receive Microsoft Graph Outlook notification',
    tags: ['Webhooks'],
    auth: 'public',
    params: applicationParams,
    query: OutlookWebhookQuerySchema,
    body: OutlookWebhookBodySchema,
    response: AcceptedSchema,
  }),
  outlookLifecycleValidation: defineEndpoint({
    method: 'GET',
    path: '/api/webhooks/outlook/lifecycle/:applicationId',
    summary: 'Answer the Microsoft Graph lifecycle validation handshake',
    tags: ['Webhooks'],
    auth: 'public',
    params: applicationParams,
    query: OutlookWebhookQuerySchema,
    response: AcceptedSchema,
  }),
  outlookLifecycleWebhook: defineEndpoint({
    method: 'POST',
    path: '/api/webhooks/outlook/lifecycle/:applicationId',
    summary: 'Receive Microsoft Graph lifecycle notification',
    tags: ['Webhooks'],
    auth: 'public',
    params: applicationParams,
    query: OutlookWebhookQuerySchema,
    body: OutlookWebhookBodySchema,
    response: AcceptedSchema,
  }),
});

export { providerContract, userContract };
export type CurrentUserDto = z.infer<typeof CurrentUserSchema>;
