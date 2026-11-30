import { AbstractPruningTask } from '@rexezuge/runtime';
import type { PruningTarget, TaskLogger } from '@rexezuge/runtime';
import { SyncedCalendarEventDAO } from '@mail-otter/backend-data/dao';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { tokenSafeTaskLogger } from './MailOtterScheduledTask';
import type { TaskEnv } from './MailOtterScheduledTask';

/**
 * Synced events are kept until the day after they end.
 */
const PRUNE_BEFORE_DAYS = 1;

class SyncedCalendarEventPruningTask extends AbstractPruningTask<SyncedCalendarEventPruningTaskEnv> {
  protected retentionDays(_env: SyncedCalendarEventPruningTaskEnv): number {
    return PRUNE_BEFORE_DAYS;
  }

  protected createTarget(env: SyncedCalendarEventPruningTaskEnv): PruningTarget {
    const dao = new SyncedCalendarEventDAO(createD1SessionEnv(env).DB);
    return { deleteOlderThan: (cutoff: number, limit: number): Promise<number> => dao.pruneOldEvents(cutoff, limit) };
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }
}

interface SyncedCalendarEventPruningTaskEnv extends TaskEnv {
  DB: D1Database;
}

export { SyncedCalendarEventPruningTask };
