import { BackgroundTaskRunDAO } from '@mail-otter/backend-data/dao';
import type { D1Queryable } from '@mail-otter/backend-data/utils';
import { ErrorSanitizationUtil, logTokenAdjacentError } from '@mail-otter/shared/utils';
import { AbstractScheduledTask } from '@rexezuge/runtime';
import type { ApplicationRunHandle, ExecutionContextLike, ScheduledControllerLike, TaskLogger, TaskRunRecorder } from '@rexezuge/runtime';
export type { ApplicationRunHandle, TaskRunSummary } from '@rexezuge/runtime';

/**
 * The SDK's Template Method, bound to Mail-Otter's run-record DAO and its
 * token-adjacent logging rules.
 *
 * The kit cannot import a consumer's DAO or redactor without inverting its
 * package graph, so this subclass supplies those seams once. Tasks then
 * implement only `handleScheduledTask`, and the kit owns the run record, the
 * catch and the error ordering.
 *
 * A task that throws is recorded as failed and then rethrown, so the cron
 * Durable Object answers `failed` (500) for the run while every other task in
 * the phase still completes (the phases settle together).
 */
abstract class MailOtterScheduledTask<TEnv extends TaskEnv> extends AbstractScheduledTask<TEnv> {
  private activeDb: D1Queryable | undefined;

  /**
   * The kit's recorder factory takes no arguments, because the kit cannot know
   * what a consumer's env looks like. Capture the DB for the duration of the
   * invocation so the factory can bind the DAO without making every task hold
   * a binding in its constructor.
   */
  public override async handle(event: ScheduledControllerLike, env: TEnv, ctx: ExecutionContextLike): Promise<void> {
    this.activeDb = env.DB;
    try {
      await super.handle(event, env, ctx);
    } finally {
      this.activeDb = undefined;
    }
  }

  protected override createRunRecorder(): TaskRunRecorder | null {
    if (!this.activeDb) return null;
    return new BackgroundTaskRunDAO(this.activeDb);
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }

  /**
   * Run records are user-visible: an OAuth error message can carry a bearer
   * token, so the SDK's default (the raw error message) must be replaced.
   */
  protected override describeFailure(error: unknown): string {
    return ErrorSanitizationUtil.sanitizeErrorForLogging(error);
  }

  /**
   * A per-application run record. The kit answers `null` when no recorder is
   * bound (no DB); a task then runs unrecorded rather than failing, so this
   * hands back a handle whose methods do nothing.
   */
  protected async openApplicationRun(taskType: string, applicationId: string): Promise<ApplicationRunHandle> {
    return (await this.createApplicationRun(taskType, applicationId)) ?? UNRECORDED_RUN;
  }
}

const UNRECORDED_RUN: ApplicationRunHandle = {
  succeed: (): Promise<void> => Promise.resolve(),
  fail: (): Promise<void> => Promise.resolve(),
  skip: (): Promise<void> => Promise.resolve(),
};

/**
 * The task log port: a static message only, never the caught value, because an
 * OAuth error can carry a bearer token. Shared with the pruning tasks, which
 * extend the kit's `AbstractPruningTask` rather than this class.
 */
const tokenSafeTaskLogger: TaskLogger = (level: 'warn' | 'error', message: string): void => {
  logTokenAdjacentError(level, message);
};

interface TaskEnv {
  DB: D1Queryable;
}

export { MailOtterScheduledTask, tokenSafeTaskLogger };
export type { TaskEnv };
