import { AbstractPruningTask } from '@rexezuge/runtime';
import type { PruningTarget, TaskLogger } from '@rexezuge/runtime';
import { BackgroundTaskRunDAO } from '@mail-otter/backend-data/dao';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { ConfigurationManager } from '@mail-otter/backend-runtime/config';
import { tokenSafeTaskLogger } from './MailOtterScheduledTask';
import type { TaskEnv } from './MailOtterScheduledTask';

class BackgroundTaskRunPruningTask extends AbstractPruningTask<BackgroundTaskRunPruningTaskEnv> {
  protected retentionDays(env: BackgroundTaskRunPruningTaskEnv): number {
    return ConfigurationManager.processing.getTaskRunRetentionDays(env);
  }

  protected createTarget(env: BackgroundTaskRunPruningTaskEnv): PruningTarget {
    return new BackgroundTaskRunDAO(createD1SessionEnv(env).DB);
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }
}

interface BackgroundTaskRunPruningTaskEnv extends TaskEnv {
  DB: D1Database;
  BACKGROUND_TASK_RUN_RETENTION_DAYS?: string;
}

export { BackgroundTaskRunPruningTask };
