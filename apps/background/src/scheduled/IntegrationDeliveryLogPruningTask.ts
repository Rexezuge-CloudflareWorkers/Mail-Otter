import { AbstractPruningTask } from '@rexezuge/runtime';
import type { PruningTarget, TaskLogger } from '@rexezuge/runtime';
import { IntegrationDeliveryLogDAO } from '@mail-otter/backend-data/dao';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { ConfigurationManager } from '@mail-otter/backend-runtime/config';
import { tokenSafeTaskLogger } from './MailOtterScheduledTask';
import type { TaskEnv } from './MailOtterScheduledTask';

class IntegrationDeliveryLogPruningTask extends AbstractPruningTask<IntegrationDeliveryLogPruningTaskEnv> {
  protected retentionDays(env: IntegrationDeliveryLogPruningTaskEnv): number {
    return ConfigurationManager.getIntegrationDeliveryLogRetentionDays(env);
  }

  protected createTarget(env: IntegrationDeliveryLogPruningTaskEnv): PruningTarget {
    const dao = new IntegrationDeliveryLogDAO(createD1SessionEnv(env).DB);
    return { deleteOlderThan: (cutoff: number, limit: number): Promise<number> => dao.deleteOlderThan(cutoff, limit) };
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }
}

interface IntegrationDeliveryLogPruningTaskEnv extends TaskEnv {
  DB: D1Database;
  INTEGRATION_DELIVERY_LOG_RETENTION_DAYS?: string;
}

export { IntegrationDeliveryLogPruningTask };
