import { DEFAULT_PRUNE_BATCH_SIZE, DEFAULT_PRUNE_MAX_BATCHES } from '@rexezuge/runtime';
import type { TaskLogger } from '@rexezuge/runtime';
import { ApplicationContextDAO } from '@mail-otter/backend-data/dao';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { ConfigurationManager } from '@mail-otter/backend-runtime/config';
import { TimestampUtil } from '@mail-otter/shared/utils';
import { MailOtterScheduledTask, tokenSafeTaskLogger } from './MailOtterScheduledTask';
import type { TaskEnv, TaskRunSummary } from './MailOtterScheduledTask';

const SECONDS_PER_DAY = 86_400;

/**
 * Delete in bounded batches, as the kit's pruning tasks do: at most
 * `DEFAULT_PRUNE_MAX_BATCHES` per run, the next tick continues where this one stopped.
 */
async function drain(deleteBatch: (batchSize: number) => Promise<number>): Promise<number> {
  let total = 0;
  for (let batch = 0; batch < DEFAULT_PRUNE_MAX_BATCHES; batch++) {
    const deleted: number = await deleteBatch(DEFAULT_PRUNE_BATCH_SIZE);
    total += deleted;
    if (deleted < DEFAULT_PRUNE_BATCH_SIZE) break;
  }
  return total;
}

class StaleContextDocumentPruningTask extends MailOtterScheduledTask<StaleContextDocumentPruningTaskEnv> {
  protected async handleScheduledTask(
    _event: ScheduledController,
    env: StaleContextDocumentPruningTaskEnv,
    _ctx: ExecutionContext,
  ): Promise<TaskRunSummary> {
    const deletedGraceDays: number = ConfigurationManager.getStaleContextDocumentDeletedGraceDays(env);
    const errorGraceDays: number = ConfigurationManager.getStaleContextDocumentErrorGraceDays(env);
    const now: number = TimestampUtil.getCurrentUnixTimestampInSeconds();
    const deletedBefore: number = now - deletedGraceDays * SECONDS_PER_DAY;
    const errorBefore: number = now - errorGraceDays * SECONDS_PER_DAY;
    const sessionEnv = createD1SessionEnv(env);
    const dao = new ApplicationContextDAO(sessionEnv.DB);

    const totalDeleted = await drain((batchSize) => dao.deleteStaleDeletedDocuments(deletedBefore, batchSize));
    const totalError = await drain((batchSize) => dao.deleteStaleErrorDocuments(errorBefore, batchSize));
    return {
      itemsProcessed: totalDeleted + totalError,
      itemsFailed: 0,
      summary: `Deleted ${totalDeleted} stale deleted documents and ${totalError} stale error documents`,
    };
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }
}

interface StaleContextDocumentPruningTaskEnv extends TaskEnv {
  DB: D1Database;
  STALE_CONTEXT_DOCUMENT_DELETED_GRACE_DAYS?: string;
  STALE_CONTEXT_DOCUMENT_ERROR_GRACE_DAYS?: string;
}

export { StaleContextDocumentPruningTask };
