import { createApiClient, createContractClient } from '@rexezuge/web';
import type { ApiClient, FetchFn, QueryParams } from '@rexezuge/web';
import { userContract } from '@mail-otter/contracts';

/**
 * Same-origin API. Every endpoint the SPA calls lives under `/user`, so relative
 * paths keep the Access session and the browser sends the `Origin` header the
 * worker's CSRF guard requires on a mutation. The kit client also round-trips the
 * `x-d1-bookmark` header (the store belongs to the client, newest wins), which is
 * what gives the SPA read-your-writes.
 *
 * `api` is the contract client for the endpoints already on `@mail-otter/contracts`;
 * `apiGet` / `apiPost` / `apiPut` / `apiDelete` are the same transport for the rest.
 *
 * TODO(contracts): the helpers below go as the remaining endpoints move onto
 * `@mail-otter/contracts` (see `docs/agents/contracts-todo.md`).
 *
 * The client is built over a `fetch` passed in, so a test drives it with a fake
 * transport. The arrow in `appClient` defers the global lookup to call time, so a
 * test that stubs `globalThis.fetch` after import still intercepts every request.
 */
export function createClient(fetchFn: FetchFn): {
  apiClient: ApiClient;
  api: ReturnType<typeof createContractClient<typeof userContract>>;
} {
  const apiClient = createApiClient(fetchFn, { credentials: 'same-origin' });
  return { apiClient, api: createContractClient(userContract, { apiClient }) };
}

export const { apiClient, api } = createClient((input, init) => fetch(input, init));

export function apiGet<T>(path: string, params?: QueryParams): Promise<T> {
  return apiClient.get<T>(path, params);
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return apiClient.post<T>(path, body);
}

export function apiPut<T>(path: string, body: unknown): Promise<T> {
  return apiClient.put<T>(path, body);
}

export function apiDelete<T>(path: string, body: unknown): Promise<T> {
  return apiClient.delete<T>(path, body);
}

export async function fetchDocumentAuditLogs(
  contextDocumentId: string,
  cursor?: string,
): Promise<{ logs: import('../types').ContextAuditLog[]; nextCursor?: string | null }> {
  return apiGet<{ logs: import('../types').ContextAuditLog[]; nextCursor?: string | null }>(
    `/user/application/context/document/${encodeURIComponent(contextDocumentId)}/logs`,
    cursor ? { cursor } : undefined,
  );
}
