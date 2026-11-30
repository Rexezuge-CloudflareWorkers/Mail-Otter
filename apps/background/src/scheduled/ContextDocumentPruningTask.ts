import { ApplicationContextDAO } from '@mail-otter/backend-data/dao';
import type { OverLimitApplication } from '@mail-otter/backend-data/dao';
import { createD1SessionEnv } from '@mail-otter/backend-data/utils';
import { ConfigurationManager } from '@mail-otter/backend-runtime/config';
import { Tokens, createRequestScope } from '@mail-otter/backend-services/composition';
import { ContextService } from '@mail-otter/backend-services/email';
import { MailOtterScheduledTask } from './MailOtterScheduledTask';
import type { TaskEnv } from './MailOtterScheduledTask';
import { logTokenAdjacentError } from '@mail-otter/shared/utils';

class ContextDocumentPruningTask extends MailOtterScheduledTask<ContextDocumentPruningTaskEnv> {
  protected async handleScheduledTask(
    _event: ScheduledController,
    env: ContextDocumentPruningTaskEnv,
    _ctx: ExecutionContext,
  ): Promise<void> {
    const globalMax: number = ConfigurationManager.getMaxContextDocumentsPerApplication(env);
    const sessionEnv = createD1SessionEnv(env);
    const scope = createRequestScope(sessionEnv);
    const contextDAO = new ApplicationContextDAO(sessionEnv.DB);
    const overLimitApps: OverLimitApplication[] = await contextDAO.listApplicationsOverDocumentLimit(globalMax);

    for (const app of overLimitApps) {
      try {
        await scope
          .get<ContextService>(Tokens.ContextService)
          .pruneApplicationDocuments(
            app.applicationId,
            { id: app.userId, anchorEmail: app.userEmail },
            app.activeCount,
            app.effectiveLimit,
          );
      } catch {
        logTokenAdjacentError('error', 'Context document pruning failed', { applicationId: app.applicationId });
      }
    }
  }
}

interface ContextDocumentPruningTaskEnv extends TaskEnv {
  DB: D1Database;
  EMAIL_CONTEXT_INDEX: Vectorize;
  MAX_CONTEXT_DOCUMENTS_PER_APPLICATION?: string;
}

export { ContextDocumentPruningTask };
