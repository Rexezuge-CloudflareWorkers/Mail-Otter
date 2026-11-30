import { ConnectedApplicationDAO, scopeForAnchor } from '@mail-otter/backend-data/dao';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { CalendarEventSyncUtil } from '@mail-otter/backend-services/digest';
import { Tokens, createRequestScope } from '@mail-otter/backend-services/composition';
import { EmailProviderRegistry } from '@mail-otter/backend-services/provider';
import { OAuth2AccessTokenService } from '@mail-otter/backend-services/oauth2';
import { CalendarSyncWindow, logInfo, logTokenAdjacentError } from '@mail-otter/shared/utils';
import {
  BACKGROUND_TASK_TYPE_CALENDAR_SYNC,
  CONNECTED_APPLICATION_STATUS_CONNECTED,
  DIGEST_CONFIG_KEY_ENABLED,
} from '@mail-otter/shared/constants';
import { MailOtterScheduledTask } from './MailOtterScheduledTask';
import type { TaskEnv, TaskRunSummary } from './MailOtterScheduledTask';

class CalendarEventSyncTask extends MailOtterScheduledTask<CalendarEventSyncTaskEnv> {
  private static supportsCalendarSync(providerId: string, connectionMethod?: string): boolean {
    try {
      const provider = EmailProviderRegistry.get(providerId, connectionMethod);
      return typeof provider.listCalendarEvents === 'function';
    } catch {
      return false;
    }
  }

  protected async handleScheduledTask(
    _event: ScheduledController,
    env: CalendarEventSyncTaskEnv,
    _ctx: ExecutionContext,
  ): Promise<TaskRunSummary> {
    const scope = createRequestScope(env);
    const sessionEnv = createD1SessionEnv(env);
    const masterKey: string = await env.AES_ENCRYPTION_KEY_SECRET.get();
    const applicationDAO = new ConnectedApplicationDAO(sessionEnv.DB, masterKey);

    const applicationIds = await applicationDAO.listApplicationIdsWithProviderConfig(DIGEST_CONFIG_KEY_ENABLED, 'true');
    if (applicationIds.length === 0) return { itemsProcessed: 0, itemsFailed: 0 };

    const syncUtil = new CalendarEventSyncUtil(sessionEnv.DB);
    const now = new Date();

    let synced = 0;
    let failed = 0;
    for (const applicationId of applicationIds) {
      const run = await this.openApplicationRun(BACKGROUND_TASK_TYPE_CALENDAR_SYNC, applicationId);
      try {
        const application = await applicationDAO.getById(applicationId);
        if (!application || application.status !== CONNECTED_APPLICATION_STATUS_CONNECTED) {
          await run.skip('Application not connected');
          continue;
        }
        if (!CalendarEventSyncTask.supportsCalendarSync(application.providerId, application.connectionMethod)) {
          await run.skip(`Provider does not support calendar sync: ${application.providerId}`);
          continue;
        }
        const hasCalendarFeature = application.enabledFeatures?.some((f) => f.includes('calendar')) ?? false;
        if (!hasCalendarFeature) {
          await run.skip('Calendar feature not enabled');
          continue;
        }

        const accessToken = await scope.get<OAuth2AccessTokenService>(Tokens.OAuth2AccessTokenService).getAccessToken(applicationId);
        // Window is per mailbox: anchored to that mailbox's local midnight so it
        // matches the digest section it feeds. Shared with the manual trigger
        // path via `CalendarSyncWindow` so the two cannot drift.
        const metadata = await applicationDAO.getMetadataByIdForUser(applicationId, scopeForAnchor(application.userEmail));
        const { startIso: windowStartIso, endIso: windowEndIso } = CalendarSyncWindow.build(now, metadata?.timeZone ?? null);
        await syncUtil.syncForApplication(application, accessToken, windowStartIso, windowEndIso);
        synced++;
        await run.succeed({ itemsProcessed: 1, itemsFailed: 0, summary: 'Calendar events synced' });
      } catch {
        failed++;
        logTokenAdjacentError('error', '[CalendarEventSyncTask] Failed to sync calendar for application', { applicationId });
        await run.fail('Calendar sync failed');
      }
    }
    logInfo(`[CalendarEventSyncTask] Synced calendar events for ${synced}/${applicationIds.length} applications`);
    return {
      itemsProcessed: synced,
      itemsFailed: failed,
      summary: `Synced ${synced} of ${applicationIds.length} mailboxes`,
    };
  }
}

interface CalendarEventSyncTaskEnv extends TaskEnv {
  DB: D1Database;
  AES_ENCRYPTION_KEY_SECRET: SecretsStoreSecret;
  OAUTH2_TOKEN_CACHE: KVNamespace;
  OAUTH2_TOKEN_REFRESHERS: DurableObjectNamespace;
  OAUTH2_ACCESS_TOKEN_MIN_VALID_SECONDS?: string;
}

export { CalendarEventSyncTask };
