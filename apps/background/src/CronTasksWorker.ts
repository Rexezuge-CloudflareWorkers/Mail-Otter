import { AbstractDurableObjectWorker } from '@mail-otter/backend-runtime/base';
import { tasksForPhase } from '@mail-otter/background/scheduled';
import { logTokenAdjacentError } from '@mail-otter/shared/utils';

const CRON_TASKS_RUN_PATH: string = '/run';

/**
 * How long an in-flight run may hold the `already_running` guard.
 *
 * The guard is in-memory, so a task whose provider call never settles would make
 * every later tick answer 202 until the Durable Object is evicted, and the whole
 * cron pipeline (token refresh, polling, pruning) would silently stop. Fifteen
 * minutes is generous against the 10-minute cron interval: only a run that has
 * outlived more than one full tick is treated as wedged. Same semantics as
 * AWS-AccessBridge's `CronTasksWorker`, pending the kit's cron Durable Object.
 */
const MAX_RUN_AGE_MS: number = 15 * 60 * 1000;

interface ActiveRun {
  promise: Promise<void>;
  startedAt: number;
}

interface CronTasksRunRequest {
  cron?: unknown;
  scheduledTime?: unknown;
}

class CronTasksWorker extends AbstractDurableObjectWorker {
  protected currentRun: ActiveRun | undefined;

  protected async onRequest(request: Request): Promise<Response> {
    const url: URL = new URL(request.url);
    if (url.pathname !== CRON_TASKS_RUN_PATH) {
      return Response.json({ error: 'Not Found' }, { status: 404 });
    }
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method Not Allowed' }, { status: 405, headers: { Allow: 'POST' } });
    }
    if (this.currentRun) {
      const ageMs: number = Date.now() - this.currentRun.startedAt;
      if (ageMs < MAX_RUN_AGE_MS) {
        return Response.json({ status: 'already_running' }, { status: 202 });
      }
      // The old promise is abandoned, not cancelled: nothing can cancel a hung
      // await. Its `finally` below compares identity, so when (if) it settles it
      // cannot clear the guard of the run that replaced it.
      logTokenAdjacentError('warn', 'Expiring a cron run that outlived the maximum age; starting a new one', {
        ageMs: String(ageMs),
        maxAgeMs: String(MAX_RUN_AGE_MS),
      });
      this.currentRun = undefined;
    }

    const run: ActiveRun = { promise: this.runScheduledTaskRequest(request), startedAt: Date.now() };
    this.currentRun = run;

    try {
      await run.promise;
      return Response.json({ status: 'completed' });
    } catch {
      logTokenAdjacentError('error', 'Cron task run failed');
      return Response.json({ status: 'failed' }, { status: 500 });
    } finally {
      if (this.currentRun === run) {
        this.currentRun = undefined;
      }
    }
  }

  protected async runScheduledTaskRequest(request: Request): Promise<void> {
    const event: ScheduledController = await this.createScheduledController(request);
    await this.runScheduledTasks(event);
  }

  protected async createScheduledController(request: Request): Promise<ScheduledController> {
    const payload: CronTasksRunRequest = await this.readRunRequest(request);
    return {
      cron: typeof payload.cron === 'string' ? payload.cron : '',
      scheduledTime: typeof payload.scheduledTime === 'number' ? payload.scheduledTime : Date.now(),
      noRetry: (): void => undefined,
    };
  }

  protected async readRunRequest(request: Request): Promise<CronTasksRunRequest> {
    try {
      return await request.json();
    } catch {
      return {};
    }
  }

  protected async runScheduledTasks(event: ScheduledController): Promise<void> {
    const ctx: ExecutionContext = this.createExecutionContext();
    await Promise.all(tasksForPhase(1).map((task) => task.handle(event, this.env, ctx)));
    await Promise.all(tasksForPhase(2).map((task) => task.handle(event, this.env, ctx)));
  }

  /**
   * A cron task runs against sealed provider credentials, so an unhandled
   * rejection here can carry a token. `logTokenAdjacentError` takes only the
   * static message the kit base supplies and never interpolates the caught value
   * — which is the whole point of overriding this, since the kit's default is
   * `console.error(message, error)`.
   */
  protected override reportUnhandled(message: string): void {
    logTokenAdjacentError('error', message);
  }
}

export { CronTasksWorker, MAX_RUN_AGE_MS };
