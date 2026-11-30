import { BadRequestError } from '@rexezuge/errors';
import { registerContract } from '@rexezuge/http/hono';
import { userContract } from '@mail-otter/contracts';
import { Tokens, createRequestScope } from '@mail-otter/backend-services/composition';
import { LocaleUtil } from '@mail-otter/shared/utils';
import type { ApiApp } from '../types/ApiContext';

const ENGLISH_ALIASES: ReadonlySet<string> = new Set(['en', 'en-us', 'en_us', 'en-gb', 'en_gb']);

/**
 * The `/user/*` endpoints already on `@mail-otter/contracts`, behind Cloudflare
 * Access. The rest are still class routes (`endpoints/routeTable.ts`).
 *
 * The request is already validated by the contract (params, query and body), so
 * a handler reads `input` and never re-parses the URL.
 */
function registerUserRoutes(app: ApiApp): void {
  registerContract(app, userContract, {
    getCurrentUser: async (_input, c) => {
      const scope = createRequestScope(c.env);
      // The current sign-in address, shown back to the user.
      const email = c.get('AuthenticatedUserEmailAddress');
      const summary = await scope.get(Tokens.UserService).getCurrentUserSummary(email);
      return { email, ...summary };
    },

    updateCurrentUser: async ({ body }, c) => {
      const candidate = body.preferredLanguage.trim().toLowerCase();
      if (
        !LocaleUtil.isSupported(body.preferredLanguage) &&
        LocaleUtil.normalize(body.preferredLanguage) === 'en' &&
        !ENGLISH_ALIASES.has(candidate)
      ) {
        throw new BadRequestError('Unsupported language.');
      }
      const scope = createRequestScope(c.env);
      // The current sign-in address, shown back to the user. `updatePreferredLanguage`
      // resolves the account from it and writes via the frozen anchor.
      const email = c.get('AuthenticatedUserEmailAddress');
      const normalized = await scope.get(Tokens.UserService).updatePreferredLanguage(email, body.preferredLanguage);
      const summary = await scope.get(Tokens.UserService).getCurrentUserSummary(email);
      return { email, limits: summary.limits, aiUsage: summary.aiUsage, preferredLanguage: normalized };
    },
  });
}

export { registerUserRoutes };
