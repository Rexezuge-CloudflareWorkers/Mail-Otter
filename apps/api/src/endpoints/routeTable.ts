import type { OpenAPIRoute } from 'chanfana';
import {
  GetAnalyticsRoute,
  ListBackgroundTaskRunsRoute,
  ListProcessingCalendarEventsRoute,
  ListProcessedMessagesRoute,
  RunTaskNowRoute,
  ListActivityRoute,
  ChatRoute,
  CreateApplicationRoute,
  GetApplicationRulesRoute,
  UpdateApplicationRulesRoute,
  SuggestApplicationRuleRoute,
  GetApplicationLabelsRoute,
  GetDigestConfigRoute,
  UpdateDigestConfigRoute,
  SendDigestNowRoute,
  ListIntegrationsRoute,
  CreateIntegrationRoute,
  UpdateIntegrationRoute,
  DeleteIntegrationRoute,
  TestIntegrationRoute,
  ListIntegrationDeliveriesRoute,
  CreateOAuth2AuthorizationRoute,
  DeleteApplicationRoute,
  DeleteApplicationContextDocumentsRoute,
  DismissApplicationErrorRoute,
  ExecuteActionCallbackRoute,
  ExecuteUserEmailActionRoute,
  GetActionConfirmationRoute,
  GetApplicationContextDocumentProviderLinkRoute,
  GetApplicationFoldersRoute,
  ListApplicationContextDeletionRunsRoute,
  ListApplicationContextDocumentsRoute,
  ListContextDocumentAuditLogsRoute,
  ListEmailActionExecutionsRoute,
  ListEmailActionsRoute,
  ScheduleEmailActionRoute,
  SnoozeEmailActionRoute,
  ListApplicationsRoute,
  StartApplicationWatchRoute,
  StopApplicationWatchRoute,
  UpdateApplicationContextRoute,
  UpdateApplicationRoute,
  UpdateApplicationWatchSettingsRoute,
} from '@/endpoints';

type RouteMethod = 'get' | 'post' | 'put' | 'delete';

interface RouteDefinition {
  readonly method: RouteMethod;
  readonly path: string;
  readonly handler: typeof OpenAPIRoute;
}

/**
 * Declarative table of the class-based (Chanfana) routes the API worker serves.
 *
 * Endpoints already on `@mail-otter/contracts` (`/user/me`, the OAuth2 callback and
 * the provider webhooks) are registered by `routes/*` with `registerContract` and
 * are not here. The rest are listed in `docs/agents/contracts-todo.md` and move
 * over one group at a time; each move deletes its row here and its entry in
 * `RequestInputSchemas`.
 *
 * Registration used to be three imperative `openapi.get(path, Class)` blocks
 * inside `MailOtterWorker`. That made the route list impossible to enumerate
 * from outside the worker, so nothing could check it against
 * `RequestInputSchemas` — which is how twenty routes ended up with no input
 * schema while `validateRequestInput` failed open. Exposing the table lets
 * `test/schema/RequestValidation.test.ts` assert the two stay in sync.
 *
 * The two groups mirror the auth boundary documented in `apps/api/AGENTS.md`:
 * `userRoutes` sit behind Cloudflare Access, `publicApiRoutes` carry a signed token.
 */
const userRoutes: readonly RouteDefinition[] = [
  { method: 'get', path: '/user/analytics', handler: GetAnalyticsRoute },
  { method: 'get', path: '/user/applications', handler: ListApplicationsRoute },
  { method: 'post', path: '/user/application', handler: CreateApplicationRoute },
  { method: 'put', path: '/user/application', handler: UpdateApplicationRoute },
  { method: 'delete', path: '/user/application', handler: DeleteApplicationRoute },
  { method: 'post', path: '/user/application/dismiss-error', handler: DismissApplicationErrorRoute },
  { method: 'post', path: '/user/application/oauth2/authorize', handler: CreateOAuth2AuthorizationRoute },
  { method: 'post', path: '/user/application/watch', handler: StartApplicationWatchRoute },
  { method: 'post', path: '/user/application/stop', handler: StopApplicationWatchRoute },
  { method: 'get', path: '/user/application/folders', handler: GetApplicationFoldersRoute },
  { method: 'put', path: '/user/application/watch-settings', handler: UpdateApplicationWatchSettingsRoute },
  { method: 'put', path: '/user/application/context', handler: UpdateApplicationContextRoute },
  { method: 'post', path: '/user/application/context/delete-documents', handler: DeleteApplicationContextDocumentsRoute },
  { method: 'get', path: '/user/application/context/documents', handler: ListApplicationContextDocumentsRoute },
  { method: 'get', path: '/user/application/context/deletions', handler: ListApplicationContextDeletionRunsRoute },
  {
    method: 'get',
    path: '/user/application/context/document/:contextDocumentId/provider-link',
    handler: GetApplicationContextDocumentProviderLinkRoute,
  },
  { method: 'get', path: '/user/application/context/document/:contextDocumentId/logs', handler: ListContextDocumentAuditLogsRoute },
  { method: 'get', path: '/user/application/rules', handler: GetApplicationRulesRoute },
  { method: 'put', path: '/user/application/rules', handler: UpdateApplicationRulesRoute },
  { method: 'post', path: '/user/application/rules/suggest', handler: SuggestApplicationRuleRoute },
  { method: 'get', path: '/user/application/labels', handler: GetApplicationLabelsRoute },
  { method: 'get', path: '/user/application/digest', handler: GetDigestConfigRoute },
  { method: 'put', path: '/user/application/digest', handler: UpdateDigestConfigRoute },
  { method: 'post', path: '/user/application/digest/send', handler: SendDigestNowRoute },
  { method: 'get', path: '/user/application/integrations', handler: ListIntegrationsRoute },
  { method: 'post', path: '/user/application/integration', handler: CreateIntegrationRoute },
  { method: 'put', path: '/user/application/integration', handler: UpdateIntegrationRoute },
  { method: 'delete', path: '/user/application/integration', handler: DeleteIntegrationRoute },
  { method: 'post', path: '/user/application/integration/test', handler: TestIntegrationRoute },
  { method: 'get', path: '/user/application/integration/deliveries', handler: ListIntegrationDeliveriesRoute },
  { method: 'get', path: '/user/actions', handler: ListEmailActionsRoute },
  { method: 'get', path: '/user/actions/:actionId/executions', handler: ListEmailActionExecutionsRoute },
  { method: 'post', path: '/user/actions/:actionId/execute', handler: ExecuteUserEmailActionRoute },
  { method: 'post', path: '/user/actions/:actionId/snooze', handler: SnoozeEmailActionRoute },
  { method: 'post', path: '/user/actions/:actionId/schedule', handler: ScheduleEmailActionRoute },
  { method: 'get', path: '/user/activity', handler: ListActivityRoute },
  { method: 'post', path: '/user/chat', handler: ChatRoute },
  { method: 'get', path: '/user/processing/task-runs', handler: ListBackgroundTaskRunsRoute },
  { method: 'get', path: '/user/processing/calendar-events', handler: ListProcessingCalendarEventsRoute },
  { method: 'get', path: '/user/processing/messages', handler: ListProcessedMessagesRoute },
  { method: 'post', path: '/user/processing/run-task', handler: RunTaskNowRoute },
];

const publicApiRoutes: readonly RouteDefinition[] = [
  { method: 'get', path: '/api/actions/:actionId', handler: GetActionConfirmationRoute },
  { method: 'post', path: '/api/actions/:actionId/execute', handler: ExecuteActionCallbackRoute },
];

const allRoutes: readonly RouteDefinition[] = [...userRoutes, ...publicApiRoutes];

/**
Every route as the `METHOD /path` key that `RequestInputSchemas` is keyed by.
*/
const allRouteKeys: readonly string[] = allRoutes.map((route: RouteDefinition): string => `${route.method.toUpperCase()} ${route.path}`);

export { allRouteKeys, allRoutes, publicApiRoutes, userRoutes };
export type { RouteDefinition, RouteMethod };
