# Contracts: what is converted, and what is left

Scope: `packages/contracts`, `apps/api/src/{routes,endpoints}`, `apps/web/src/{lib,services}`. Parent index: `../../AGENTS.md`.

`@mail-otter/contracts` is the repo's set of `@rexezuge/contracts` endpoints. An endpoint is declared once (path, method, auth surface, params / query / body / response in zod), registered on the worker with `registerContract` and called from the SPA with `createContractClient`, so validation, the OpenAPI document and the client's types cannot drift apart.

## Converted

| Contract           | Endpoints                                                                                                                                                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userContract`     | `GET /user/me` · `PUT /user/me`                                                                                                                                                                                                                      |
| `providerContract` | `GET /api/oauth2/callback/:applicationId` · `POST /api/webhooks/gmail/:applicationId` · `POST /api/webhooks/fastmail/:applicationId` · `GET\|POST /api/webhooks/outlook/:applicationId` · `GET\|POST /api/webhooks/outlook/lifecycle/:applicationId` |

The provider group has no SPA caller: `providerContract` is for the worker and the OpenAPI document only.

## Left (42 class routes, in conversion order)

Each is a class under `apps/api/src/endpoints/` validated through `RequestInputSchemas` (`packages/shared/src/schema/input.ts`), with its response hand-typed in `apps/web/src/types.ts`. Converting a group means: add the endpoints to `packages/contracts`, register them in `apps/api/src/routes/`, delete the class files, the `routeTable.ts` rows and the `RequestInputSchemas` / `normalizePathname` entries, and move the SPA service onto `api` (`apps/web/src/lib/api.ts`). Then delete `IBaseRoute` / `IUserRoute` when the last group is gone.

1. **Applications** (the SPA's main resource; `ApplicationResponse` needs a response schema for the nested digest config, rules, integrations and context counters first)
   `GET /user/applications` · `POST|PUT|DELETE /user/application` (DELETE carries its `applicationId` in a JSON body; keep that on the wire or move it to the query in the same change as the client) · `POST /user/application/dismiss-error` · `POST /user/application/oauth2/authorize` · `POST /user/application/watch` · `POST /user/application/stop` · `GET /user/application/folders` · `PUT /user/application/watch-settings`
2. **Rules and labels** — `GET|PUT /user/application/rules` · `POST /user/application/rules/suggest` · `GET /user/application/labels`
3. **Digest** — `GET|PUT /user/application/digest` · `POST /user/application/digest/send`
4. **Integrations** — `GET /user/application/integrations` · `POST|PUT|DELETE /user/application/integration` · `POST /user/application/integration/test` · `GET /user/application/integration/deliveries`
5. **Context documents** — `PUT /user/application/context` · `POST /user/application/context/delete-documents` · `GET /user/application/context/documents` · `GET /user/application/context/deletions` · `GET /user/application/context/document/:contextDocumentId/provider-link` · `GET /user/application/context/document/:contextDocumentId/logs`
6. **Actions** — `GET /user/actions` · `GET /user/actions/:actionId/executions` · `POST /user/actions/:actionId/execute` · `POST /user/actions/:actionId/snooze` · `POST /user/actions/:actionId/schedule`
7. **Activity, analytics, chat** — `GET /user/activity` (JSON and `format=csv`; the CSV needs a `text` response kind) · `GET /user/analytics` · `POST /user/chat`
8. **Processing** — `GET /user/processing/task-runs` · `GET /user/processing/calendar-events` · `GET /user/processing/messages` · `POST /user/processing/run-task`
9. **Public actions** (`auth: 'public'`, HTML responses) — `GET /api/actions/:actionId` · `POST /api/actions/:actionId/execute`. The second one is excluded from the JSON-only guard in `MailOtterWorker.ts`; keep that exclude when it moves.

SDK gap to settle on the way: a contract's `auth` does not emit OpenAPI `security` / `securitySchemes`, so the converted `/user/me` document no longer says it sits behind Cloudflare Access. `TODO(sdk)` in `MailOtterWorker.ts` once a fix is published.
