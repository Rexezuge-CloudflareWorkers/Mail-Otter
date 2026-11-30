import { AbstractPruningTask } from '@rexezuge/runtime';
import type { PruningTarget, TaskLogger } from '@rexezuge/runtime';
import { ApplicationContextDAO } from '@mail-otter/backend-data/dao';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { ConfigurationManager } from '@mail-otter/backend-runtime/config';
import { tokenSafeTaskLogger } from './MailOtterScheduledTask';
import type { TaskEnv } from './MailOtterScheduledTask';

class ContextDeletionRunPruningTask extends AbstractPruningTask<ContextDeletionRunPruningTaskEnv> {
  protected retentionDays(env: ContextDeletionRunPruningTaskEnv): number {
    return ConfigurationManager.getContextDeletionRunRetentionDays(env);
  }

  protected createTarget(env: ContextDeletionRunPruningTaskEnv): PruningTarget {
    const dao = new ApplicationContextDAO(createD1SessionEnv(env).DB);
    return { deleteOlderThan: (cutoff: number, limit: number): Promise<number> => dao.deleteOldDeletionRuns(cutoff, limit) };
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }
}

interface ContextDeletionRunPruningTaskEnv extends TaskEnv {
  DB: D1Database;
  CONTEXT_DELETION_RUN_RETENTION_DAYS?: string;
}

export { ContextDeletionRunPruningTask };
