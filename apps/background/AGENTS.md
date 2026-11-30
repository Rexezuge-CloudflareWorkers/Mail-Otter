# Mail-Otter — Background Worker

Scope: `apps/background/**`. Parent index: `../../AGENTS.md`.

- `CronTasksWorker.ts` — a subclass of the kit's `CronTasksDurableObject` (single-flight with the `already_running` 202, the 15-minute wedged-run expiry, phases in order, each phase's tasks settled together) that only names the registry; `scheduled/TaskRegistry.ts` (`createTaskRegistry()`; add tasks there, not in the worker):
  - Phase 1 (parallel): `OAuth2AccessTokenRefreshTask`, `ContextDocumentPruningTask`, `ImapPollingTask`, `CalendarEventSyncTask`, `GoogleDriveSyncTask`, `OneDriveSyncTask`, `ActionStatusSyncTask`, `SubscriptionRenewalTask` (wraps `SubscriptionRenewalUtil`)
  - Phase 2 (parallel): `ProcessedMessagePruningTask`, `StaleContextDocumentPruningTask`, `OAuth2SessionPruningTask`, `ContextDeletionRunPruningTask`, `AiDailyUsagePruningTask`, `EmailActionPruningTask`, `AuditLogPruningTask`, `IntegrationDeliveryLogPruningTask`, `ScheduledDigestTask`, `SyncedCalendarEventPruningTask`, `BackgroundTaskRunPruningTask`, `ScheduledActionExecutionTask`
- Tasks resolve services via `createRequestScope(env)` from `@mail-otter/backend-services/composition` (`scope.get(Tokens.X)`); never `new XService(env)` in new code.
- Shared scheduled bases: `MailOtterScheduledTask` (the kit's `AbstractScheduledTask` bound to `BackgroundTaskRunDAO` and the token-safe logger; `openApplicationRun` is the per-application run handle), the kit's `AbstractPruningTask` (`retentionDays` + `createTarget`; the kit owns the cutoff, the batch loop, the 20-batch cap and the run summary — six pruning tasks extend it directly), and `BaseDriveSyncTask` (both Drive sync tasks). `OAuth2SessionPruningTask` and `StaleContextDocumentPruningTask` do not fit the kit's retention model (an expiry marker; two grace windows) and keep a local bounded loop over the kit's `DEFAULT_PRUNE_BATCH_SIZE` / `DEFAULT_PRUNE_MAX_BATCHES`.

### How a task failure behaves

A task that throws is recorded as `error` in `background_task_runs` (visible at `GET /user/processing/task-runs`) with its message passed through `ErrorSanitizationUtil` first (`describeFailure`), and then **rethrown**. The cron Durable Object settles every task of a phase together and still runs phase 2, then answers `failed` (500) for the run, so the scheduled handler logs it. Before the move this base swallowed the error and the run always answered `completed`; the per-task record and the "one failure does not stop the others" contract are unchanged.

A pruning run is bounded: at most 20 batches of 500 rows per tick, then the next tick continues. The previous loop drained a backlog in one run, which on a large table could exhaust the Durable Object's CPU budget partway through.

- `EmailEventsDispatcherWorker.ts` — Queue consumer → `EmailProcessingWorkflow`.
- `EmailProcessingWorkflow.ts` — Workflow: resolve apps, list messages, summarize, post replies. IMAP connect options delegate to `buildImapConnectOptions` in `@mail-otter/backend-services/provider` (`ImapConnectionFactory`, single source of host/port defaults); no local defaults table.
- `OAuth2TokenRefreshWorker.ts` — DO for token refresh and auth-code exchange.
- Error logging in token-adjacent `try` blocks: use `logTokenAdjacentError(level, message, ids)` from `@mail-otter/shared/utils` — static messages with application/subscription IDs only, never the caught error (CodeQL `js/clear-text-logging` traces OAuth2 token taint through the thrown error and does not model `String#replaceAll` as a masking barrier). Use `logError(level, message, error)` for non-token paths; it redacts Bearer/Basic headers, token KV pairs, query params, JWTs, and `ya29.` tokens via `ErrorSanitizationUtil`. Never call `console.*` at all in `apps/background` or the packages (lint refuses it): progress lines go through `logInfo`, failures through the two helpers above, all of which land in the kit's `createLogger`. Values persisted for later display (e.g. `BackgroundTaskRunDAO.failRun`, surfaced by `GET /user/processing/task-runs`) must be run through `ErrorSanitizationUtil` first.

## Background Task Visibility

`ProcessingView` (`apps/web/src/components/views/`) exposes cron task run history, synced calendar events, and processed messages. Routes:

- `GET /user/processing/task-runs` — `BackgroundTaskRunDAO`
- `GET /user/processing/calendar-events` — `SyncedCalendarEventDAO`
- `GET /user/processing/messages` — `ProcessedMessageDAO`
- `POST /user/processing/run-task` — manual trigger via `ProcessingService`

Retention: `BACKGROUND_TASK_RUN_RETENTION_DAYS` (default 30), pruned by `BackgroundTaskRunPruningTask`.
