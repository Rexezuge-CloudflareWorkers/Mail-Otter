import { createApiClient } from '@rexezuge/web';
import type { CurrentUser } from '../types';
import { apiFetch, apiPut } from '../lib/api';

/**
 * The client the kit's `useCurrentUser` reads `/user/me` through.
 *
 * Built on `apiFetch` so the D1 session bookmark still rides along on the
 * profile request, exactly as it does for every other `/user/*` call.
 */
export const currentUserClient = createApiClient(apiFetch);

export async function updatePreferredLanguage(preferredLanguage: string): Promise<CurrentUser> {
  return apiPut<CurrentUser>('/user/me', { preferredLanguage });
}

export { fetchDocumentAuditLogs } from '../lib/api';
