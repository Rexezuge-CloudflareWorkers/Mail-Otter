import { AbstractPruningTask } from '@rexezuge/runtime';
import type { PruningTarget, TaskLogger } from '@rexezuge/runtime';
import { PROCESSED_MESSAGE_STATUS_SKIPPED, PROCESSED_MESSAGE_STATUS_SUMMARIZED } from '@mail-otter/shared/constants';
import { ProcessedMessageDAO } from '@mail-otter/backend-data/dao';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { ConfigurationManager } from '@mail-otter/backend-runtime/config';
import { tokenSafeTaskLogger } from './MailOtterScheduledTask';
import type { TaskEnv } from './MailOtterScheduledTask';

/**
 * Prunes the processed-message log once a finished row is older than the retention
 * window. Only terminal rows (summarized / skipped) are deleted.
 */
class ProcessedMessagePruningTask extends AbstractPruningTask<ProcessedMessagePruningTaskEnv> {
  protected retentionDays(env: ProcessedMessagePruningTaskEnv): number {
    return ConfigurationManager.getProcessedMessageRetentionDays(env);
  }

  protected createTarget(env: ProcessedMessagePruningTaskEnv): PruningTarget {
    const dao = new ProcessedMessageDAO(createD1SessionEnv(env).DB);
    return {
      deleteOlderThan: (cutoff: number, limit: number): Promise<number> =>
        dao.deleteOlderThan(cutoff, [PROCESSED_MESSAGE_STATUS_SUMMARIZED, PROCESSED_MESSAGE_STATUS_SKIPPED], limit),
    };
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }
}

interface ProcessedMessagePruningTaskEnv extends TaskEnv {
  DB: D1Database;
  PROCESSED_MESSAGE_RETENTION_DAYS?: string;
}

export { ProcessedMessagePruningTask };
