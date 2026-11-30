import { AbstractPruningTask } from '@rexezuge/runtime';
import type { PruningTarget, TaskLogger } from '@rexezuge/runtime';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { ConfigurationManager } from '@mail-otter/backend-runtime/config';
import { ActionService } from '@mail-otter/backend-services/action';
import { tokenSafeTaskLogger } from './MailOtterScheduledTask';
import type { TaskEnv } from './MailOtterScheduledTask';

class EmailActionPruningTask extends AbstractPruningTask<EmailActionPruningTaskEnv> {
  protected retentionDays(env: EmailActionPruningTaskEnv): number {
    return ConfigurationManager.getActionRetentionDays(env);
  }

  // Both phases operate on disjoint row sets (expirable pending rows vs. old terminal
  // rows), so running them together per batch drains both correctly: the batch loop only
  // stops once the batch comes back smaller than the batch size.
  // The cutoff is unused: ActionService derives its own expiry/retention timestamps.
  protected createTarget(env: EmailActionPruningTaskEnv): PruningTarget {
    return {
      deleteOlderThan: async (_cutoff: number, limit: number): Promise<number> => {
        const sessionEnv = createD1SessionEnv(env);
        const expired: number = await ActionService.expirePendingActions(sessionEnv, limit);
        const deleted: number = await ActionService.deleteOldActions(sessionEnv, limit);
        return expired + deleted;
      },
    };
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }
}

interface EmailActionPruningTaskEnv extends TaskEnv {
  DB: D1Database;
  ACTION_ENCRYPTION_KEY_SECRET: SecretsStoreSecret;
  ACTION_RETENTION_DAYS?: string;
}

export { EmailActionPruningTask };
