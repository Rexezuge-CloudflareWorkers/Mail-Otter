import { TaskRegistry } from '@rexezuge/runtime';
import { ActionStatusSyncTask } from './ActionStatusSyncTask';
import { AiDailyUsagePruningTask } from './AiDailyUsagePruningTask';
import { AuditLogPruningTask } from './AuditLogPruningTask';
import { BackgroundTaskRunPruningTask } from './BackgroundTaskRunPruningTask';
import { CalendarEventSyncTask } from './CalendarEventSyncTask';
import { ContextDeletionRunPruningTask } from './ContextDeletionRunPruningTask';
import { ContextDocumentPruningTask } from './ContextDocumentPruningTask';
import { EmailActionPruningTask } from './EmailActionPruningTask';
import { GoogleDriveSyncTask } from './GoogleDriveSyncTask';
import { ImapPollingTask } from './ImapPollingTask';
import { IntegrationDeliveryLogPruningTask } from './IntegrationDeliveryLogPruningTask';
import { OAuth2AccessTokenRefreshTask } from './OAuth2AccessTokenRefreshTask';
import { OAuth2SessionPruningTask } from './OAuth2SessionPruningTask';
import { OneDriveSyncTask } from './OneDriveSyncTask';
import { ProcessedMessagePruningTask } from './ProcessedMessagePruningTask';
import { ScheduledActionExecutionTask } from './ScheduledActionExecutionTask';
import { ScheduledDigestTask } from './ScheduledDigestTask';
import { StaleContextDocumentPruningTask } from './StaleContextDocumentPruningTask';
import { SubscriptionRenewalTask } from './SubscriptionRenewalTask';
import { SyncedCalendarEventPruningTask } from './SyncedCalendarEventPruningTask';

/**
 * Mail-Otter's cron surface, in the two phases the cron Durable Object runs in
 * order: keep credentials, subscriptions and synced data alive (phase 1), then
 * prune and deliver (phase 2). Tasks of one phase run together and settle
 * independently, so one failing task never stops the rest.
 *
 * A fresh registry per run: a task holds its active DB only for one invocation,
 * and the Durable Object can receive several cron requests.
 */
function createTaskRegistry(): TaskRegistry {
  return new TaskRegistry()
    .register(1, new OAuth2AccessTokenRefreshTask())
    .register(1, new ContextDocumentPruningTask())
    .register(1, new ImapPollingTask())
    .register(1, new CalendarEventSyncTask())
    .register(1, new GoogleDriveSyncTask())
    .register(1, new OneDriveSyncTask())
    .register(1, new ActionStatusSyncTask())
    .register(1, new SubscriptionRenewalTask())
    .register(2, new ProcessedMessagePruningTask())
    .register(2, new StaleContextDocumentPruningTask())
    .register(2, new OAuth2SessionPruningTask())
    .register(2, new ContextDeletionRunPruningTask())
    .register(2, new AiDailyUsagePruningTask())
    .register(2, new EmailActionPruningTask())
    .register(2, new AuditLogPruningTask())
    .register(2, new IntegrationDeliveryLogPruningTask())
    .register(2, new ScheduledDigestTask())
    .register(2, new SyncedCalendarEventPruningTask())
    .register(2, new BackgroundTaskRunPruningTask())
    .register(2, new ScheduledActionExecutionTask());
}

export { createTaskRegistry };
