import { BadRequestError } from '@rexezuge/errors';
import { registerContract } from '@rexezuge/http/hono';
import { providerContract } from '@mail-otter/contracts';
import { Tokens, createRequestScope } from '@mail-otter/backend-services/composition';
import { FastmailWebhookService, GmailWebhookService, OutlookWebhookService } from '@mail-otter/backend-services/webhook';
import { BaseUrlUtil } from '@mail-otter/shared/utils';
import type { ApiApp, ApiContext } from '../types/ApiContext';

/**
 * Microsoft Graph's subscription handshake: a request carrying `validationToken`
 * must be answered with that token as `text/plain` and a 200, before anything
 * else is checked.
 */
function validationEcho(token: string | undefined): Response | null {
  return token ? new Response(token, { status: 200, headers: { 'Content-Type': 'text/plain' } }) : null;
}

function accepted(): Response {
  return Response.json({ message: 'accepted' }, { status: 202 });
}

function oauth2Redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location } });
}

/**
 * What providers call: the OAuth2 redirect and the webhooks.
 *
 * None of these is browser-originated, which is why they sit outside the `/user/*`
 * origin guard (the guard's default scope); the content-type guard still covers
 * them. Authentication is the handler's job: `state` and PKCE for the callback, a
 * per-subscription secret or `clientState` for the webhooks, checked before
 * anything is enqueued.
 */
function registerProviderRoutes(app: ApiApp): void {
  registerContract(app, providerContract, {
    oauth2Callback: async ({ params, query }, c) => {
      if (query.error) return oauth2Redirect(`/user/?oauth2=error&message=${encodeURIComponent(query.error)}`);
      if (!query.code || !query.state) throw new BadRequestError('OAuth2 callback is missing code or state.');
      try {
        await createRequestScope(c.env)
          .get(Tokens.OAuth2AuthorizationService)
          .completeCallback({ applicationId: params.applicationId, code: query.code, state: query.state });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'OAuth2 authorization failed.';
        return oauth2Redirect(`/user/?oauth2=error&message=${encodeURIComponent(message)}`);
      }
      return oauth2Redirect(`/user/?oauth2=connected&applicationId=${encodeURIComponent(params.applicationId)}`);
    },

    gmailWebhook: async ({ params, query, body }, c) => {
      await GmailWebhookService.handleNotification(
        {
          applicationId: params.applicationId,
          token: query.token,
          messageData: body.message.data,
          pubsubMessageId: body.message.messageId,
          callbackBaseUrl: BaseUrlUtil.getBaseUrl(c.req.raw),
        },
        c.env,
      );
      return { message: 'accepted' };
    },

    fastmailWebhook: async ({ params, query, body }, c) => {
      await FastmailWebhookService.handleNotification(
        {
          applicationId: params.applicationId,
          token: query.token,
          emailId: body.emailId,
          callbackBaseUrl: BaseUrlUtil.getBaseUrl(c.req.raw),
        },
        c.env,
      );
      return { message: 'accepted' };
    },

    outlookWebhookValidation: ({ params, query }, c) => outlookNotifications(c, params.applicationId, query.validationToken, []),
    outlookWebhook: ({ params, query, body }, c) => outlookNotifications(c, params.applicationId, query.validationToken, body.value ?? []),

    outlookLifecycleValidation: ({ params, query }, c) => outlookLifecycle(c, params.applicationId, query.validationToken, []),
    outlookLifecycleWebhook: ({ params, query, body }, c) =>
      outlookLifecycle(c, params.applicationId, query.validationToken, body.value ?? []),
  });

  async function outlookNotifications(
    c: ApiContext,
    id: string,
    validationToken: string | undefined,
    value: Parameters<typeof OutlookWebhookService.handleNotifications>[1],
  ): Promise<Response> {
    const echo = validationEcho(validationToken);
    if (echo) return echo;
    if (!id) throw new BadRequestError('Outlook webhook is missing applicationId.');
    await OutlookWebhookService.handleNotifications(id, value, c.env, BaseUrlUtil.getBaseUrl(c.req.raw));
    return accepted();
  }

  async function outlookLifecycle(
    c: ApiContext,
    id: string,
    validationToken: string | undefined,
    value: Parameters<typeof OutlookWebhookService.handleLifecycleNotifications>[1],
  ): Promise<Response> {
    const echo = validationEcho(validationToken);
    if (echo) return echo;
    if (!id) throw new BadRequestError('Outlook lifecycle webhook is missing applicationId.');
    await OutlookWebhookService.handleLifecycleNotifications(id, value, c.env);
    return accepted();
  }
}

export { registerProviderRoutes };
