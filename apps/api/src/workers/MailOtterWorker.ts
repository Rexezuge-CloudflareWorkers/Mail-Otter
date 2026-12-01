import { isD1DailyLimitError, openSession, readBookmark, withBookmark } from '@rexezuge/d1';
import { createApiApp } from '@rexezuge/http/hono';
import { AbstractEntrypointWorker, createLogger } from '@rexezuge/runtime';
import { logError } from '@mail-otter/shared/utils';
import { allRoutes } from '../endpoints/routeTable';
import { userAuthentication } from '../middleware';
import { registerProviderRoutes } from '../routes/providerRoutes';
import { registerSpaShell } from '../routes/spaShell';
import { registerUserRoutes } from '../routes/userRoutes';
import type { ApiApp, ApiVariables } from '../types/ApiContext';

/**
 * The route that confirms an emailed action is a plain `<form method="post">` with
 * no fields: browsers send it as `application/x-www-form-urlencoded`, and over HTTP/2
 * may omit `Content-Length`. It authenticates with a single-use signed token in the
 * query string, not a cookie, so there is nothing for a cross-site form to ride on,
 * and the body is never read. It keeps a content-type guard of its own: exactly the form type (`allowByPath`), or no
 * body at all (`allowEmptyBody`, since a fieldless form may omit the header). Any other body is 415.
 */
const ACTION_CONFIRMATION_POST: RegExp = /^\/api\/actions\/[^/]+\/execute$/;

/**
 * Microsoft Graph proves a notification URL with an empty POST (`?validationToken=…`) that it declares
 * `text/plain` and may send without a `Content-Length`; the JSON-only guard would answer it 415 and the
 * subscription could never be created. The handshake is a query-string echo on the same path the JSON
 * notifications use, so the path is listed in `contentType.allowEmptyBody`: only a request with no body passes
 * whatever its type (emptiness is read from the stream, not trusted from the header), a body that is there is
 * still checked as JSON (415 otherwise), the body ceiling still applies, and the notification is authenticated by
 * its `clientState` before anything is enqueued.
 */
const OUTLOOK_WEBHOOKS: RegExp = /^\/api\/webhooks\/outlook\/(?:lifecycle\/)?[^/]+$/;

/**
The deployed Worker: HTTP API + SPA shell; the cron entry forwards to the cron Durable Object.
*/
class MailOtterWorker extends AbstractEntrypointWorker {
  protected readonly app: ApiApp;

  constructor() {
    super();
    this.app = createApiApp<Env, ApiVariables>({
      logger: (env) => createLogger('api', 'Rexezuge-CloudflareWorkers/Mail-Otter', env),
      // `/user/*` is account data and `/api/*` carries provider credentials and one-time tokens: both are `no-store`
      // (the default). Bookmarks are read from, and stamped on, the signed-in surface only: a public callback must not
      // be able to steer which replica a session reads, so `/api/*` gets its own `first-primary` session below.
      d1: { binding: 'DB', bookmarks: { openSession, readBookmark, withBookmark }, paths: ['/user/*'] },
      errors: {
        dailyLimit: isD1DailyLimitError,
        // The raw error of a 5xx goes through the redacting logger, never as a bare value.
        reportUnhandled: (error, context) => logError('error', `Responding with a ${String(context.status)} (${context.route})`, error),
      },
      // Guards: the kit's defaults. A `/user/*` mutation needs a same-origin `Origin` (or `Referer`) and a JSON body;
      // `/api/*` is called by providers and by a browser form post, neither of which carries a cookie, so the origin
      // guard (scoped to `/user/*`) never sees them, and they are JSON or body-less. One per-path type list (the form
      // post) and two empty-body allowances (the form post and the Graph handshake), each with its reason above.
      hardening: {
        contentType: {
          allowByPath: [{ match: ACTION_CONFIRMATION_POST, allow: ['application/x-www-form-urlencoded'] }],
          allowEmptyBody: [ACTION_CONFIRMATION_POST, OUTLOOK_WEBHOOKS],
        },
      },
      auth: { '/user/*': userAuthentication() },
      hooks: {
        beforeAuth: [
          {
            path: '/api/*',
            handler: async (c, next) => {
              c.env = { ...c.env, DB: openSession(c.env.DB, null) as unknown as D1Database };
              await next();
            },
          },
        ],
      },
      rateLimits: [
        // Before auth, per address: the public token surfaces have no identity to key on, and forged signatures,
        // replayed action links and `state` / PKCE guessing are the threat. One shared budget for both.
        { path: '/api/actions/*', keyPrefix: 'public-callback', windowMs: 60_000, max: 30, key: 'ip' },
        { path: '/api/oauth2/callback/*', keyPrefix: 'public-callback', windowMs: 60_000, max: 30, key: 'ip' },
        // After auth, per account: a runaway client, not an attacker. Webhooks are deliberately not limited:
        // providers batch and retry, they are authenticated by a secret checked before work is enqueued, and a
        // ceiling low enough to matter would drop real mail.
        { path: '/user/*', keyPrefix: 'user-api', windowMs: 60_000, max: 300 },
      ],
      routes: (app, { hono }) => {
        registerUserRoutes(app);
        registerProviderRoutes(app);
        // TODO(contracts): the class routes below move to contracts group by group; see docs/agents/contracts-todo.md.
        for (const { method, path, handler } of allRoutes) {
          app[method](path, handler);
        }
        registerSpaShell(hono);
      },
    });
  }

  protected onRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return Promise.resolve(this.app.fetch(request, env, ctx));
  }

  /**
   * The kit's default `onScheduled` forwards each tick to `CRON_TASKS`'s `global` instance.
   */
  protected override cronTasksNamespace(env: Env): DurableObjectNamespace {
    return env.CRON_TASKS;
  }
}

export { MailOtterWorker };
