import { AbstractPruningTask } from '@rexezuge/runtime';
import type { PruningTarget, TaskLogger } from '@rexezuge/runtime';
import { ApplicationContextDAO } from '@mail-otter/backend-data/dao';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { ConfigurationManager } from '@mail-otter/backend-runtime/config';
import { tokenSafeTaskLogger } from './MailOtterScheduledTask';
import type { TaskEnv } from './MailOtterScheduledTask';

class AuditLogPruningTask extends AbstractPruningTask<AuditLogPruningTaskEnv> {
  protected retentionDays(env: AuditLogPruningTaskEnv): number {
    return ConfigurationManager.getContextAuditLogRetentionDays(env);
  }

  protected createTarget(env: AuditLogPruningTaskEnv): PruningTarget {
    const dao = new ApplicationContextDAO(createD1SessionEnv(env).DB);
    return { deleteOlderThan: (cutoff: number, limit: number): Promise<number> => dao.deleteOldAuditLogs(cutoff, limit) };
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }
}

interface AuditLogPruningTaskEnv extends TaskEnv {
  DB: D1Database;
  CONTEXT_AUDIT_LOG_RETENTION_DAYS?: string;
}

export { AuditLogPruningTask };
