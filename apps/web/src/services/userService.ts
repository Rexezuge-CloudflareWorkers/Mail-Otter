import type { CurrentUser } from '../types';
import { api, apiClient } from '../lib/api';

/**
 * The client the kit's `useCurrentUser` reads `/user/me` through: the shared
 * transport, so the D1 session bookmark still rides along on the profile request,
 * exactly as it does for every other `/user/*` call.
 */
export const currentUserClient = apiClient;

export function updatePreferredLanguage(preferredLanguage: string): Promise<CurrentUser> {
  return api.updateCurrentUser({ body: { preferredLanguage } });
}

export { fetchDocumentAuditLogs } from '../lib/api';
