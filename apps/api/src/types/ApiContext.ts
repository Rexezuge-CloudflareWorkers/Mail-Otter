import type { ApiApp as KitApiApp, FamilyContext } from '@rexezuge/http/hono';
import type { AccountIdentity } from '@mail-otter/backend-services/identity';

/**
 * What `userAuthentication` adds to the kit's context variables: the frozen
 * anchor address that the legacy `*_email` columns still hold. The account id
 * and current address are the kit's `AuthenticatedUserId` /
 * `AuthenticatedUserEmailAddress`.
 */
interface ApiVariables {
  AuthenticatedUserAnchorEmail: string;
}

type ApiContext = FamilyContext<Env, ApiVariables>;
type ApiApp = KitApiApp<Env, ApiVariables>;

/**
 * The authenticated account.
 *
 * Pass this to any service that authorizes against a user-owned resource:
 * ownership matches on `id`, so an account keeps its mailboxes after changing
 * address. `anchorEmail` is the frozen value the legacy `*_email` columns hold —
 * never substitute the current address for it.
 */
function accountOf(c: ApiContext): AccountIdentity {
  return {
    id: c.get('AuthenticatedUserId'),
    email: c.get('AuthenticatedUserEmailAddress'),
    anchorEmail: c.get('AuthenticatedUserAnchorEmail'),
  };
}

export { accountOf };
export type { ApiApp, ApiContext, ApiVariables };
