import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  startRun: vi.fn(),
  succeedRun: vi.fn(),
  failRun: vi.fn(),
  skipRun: vi.fn(),
}));

vi.mock('@mail-otter/backend-data/dao', () => ({
  BackgroundTaskRunDAO: class {
    startRun = mocks.startRun;
    succeedRun = mocks.succeedRun;
    failRun = mocks.failRun;
    skipRun = mocks.skipRun;
  },
}));

import { MailOtterScheduledTask } from '@mail-otter/background/scheduled';

interface TestEnv {
  DB: D1Database;
}

class SuccessTask extends MailOtterScheduledTask<TestEnv> {
  protected getTaskType(): string | null {
    return 'test_task';
  }

  protected async handleScheduledTask(): Promise<{ itemsProcessed: number; itemsFailed: number }> {
    return { itemsProcessed: 3, itemsFailed: 0 };
  }
}

class VoidTask extends MailOtterScheduledTask<TestEnv> {
  protected getTaskType(): string | null {
    return 'void_task';
  }

  protected async handleScheduledTask(): Promise<void> {
    // Returns void — the template method records a zeroed summary.
  }
}

class FailingTask extends MailOtterScheduledTask<TestEnv> {
  protected getTaskType(): string | null {
    return 'failing_task';
  }

  protected async handleScheduledTask(): Promise<void> {
    throw new Error('prune exploded');
  }
}

class UntrackedTask extends MailOtterScheduledTask<TestEnv> {
  public calls = 0;

  protected async handleScheduledTask(): Promise<void> {
    this.calls += 1;
  }
}

class StartFailureTask extends UntrackedTask {
  protected getTaskType(): string | null {
    return 'flaky_task';
  }
}

class PerApplicationTask extends MailOtterScheduledTask<TestEnv> {
  protected async handleScheduledTask(): Promise<void> {
    const ok = await this.openApplicationRun('per_app_task', 'app-1');
    await ok.succeed({ itemsProcessed: 2, itemsFailed: 0 });
    const failed = await this.openApplicationRun('per_app_task', 'app-2');
    await failed.fail('boom', { itemsProcessed: 1, itemsFailed: 1 });
    const skipped = await this.openApplicationRun('per_app_task', 'app-3');
    await skipped.skip('nothing to do');
  }
}

class TokenLeakTask extends MailOtterScheduledTask<TestEnv> {
  protected getTaskType(): string | null {
    return 'leaky_task';
  }

  protected async handleScheduledTask(): Promise<void> {
    throw new Error('refresh failed: access_token=ya29.super-secret-value rejected');
  }
}

function createScheduledController(): ScheduledController {
  return { scheduledTime: 1_000_000, cron: '* * * * *', noRetry: vi.fn() };
}

function createExecutionContext(): ExecutionContext {
  return { waitUntil: vi.fn(), passThroughOnException: vi.fn() };
}

function createEnv(): Env {
  return { DB: {} };
}

describe('MailOtterScheduledTask (the kit template method, bound to the run-record DAO)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.startRun.mockResolvedValue('run-1');
    mocks.succeedRun.mockResolvedValue(undefined);
    mocks.failRun.mockResolvedValue(undefined);
    mocks.skipRun.mockResolvedValue(undefined);
  });

  it('records a global run and marks it succeeded with the task summary', async () => {
    await new SuccessTask().handle(createScheduledController(), createEnv(), createExecutionContext());

    expect(mocks.startRun).toHaveBeenCalledWith({ taskType: 'test_task' });
    expect(mocks.succeedRun).toHaveBeenCalledWith('run-1', { itemsProcessed: 3, itemsFailed: 0 });
    expect(mocks.failRun).not.toHaveBeenCalled();
  });

  it('records a zeroed summary when the task returns void', async () => {
    await new VoidTask().handle(createScheduledController(), createEnv(), createExecutionContext());

    expect(mocks.startRun).toHaveBeenCalledWith({ taskType: 'void_task' });
    expect(mocks.succeedRun).toHaveBeenCalledWith('run-1', { itemsProcessed: 0, itemsFailed: 0 });
  });

  it('marks the run failed and rethrows, so the cron run reports the failure', async () => {
    await expect(new FailingTask().handle(createScheduledController(), createEnv(), createExecutionContext())).rejects.toThrow(
      'prune exploded',
    );

    expect(mocks.failRun).toHaveBeenCalledWith('run-1', expect.stringContaining('prune exploded'));
    expect(mocks.succeedRun).not.toHaveBeenCalled();
  });

  it('never writes a credential into the user-visible run record', async () => {
    await expect(new TokenLeakTask().handle(createScheduledController(), createEnv(), createExecutionContext())).rejects.toThrow();

    const message = String(mocks.failRun.mock.calls[0]?.[1]);
    expect(message).not.toContain('ya29.super-secret-value');
  });

  it('skips run tracking when the task opts out via getTaskType', async () => {
    const task = new UntrackedTask();
    await task.handle(createScheduledController(), createEnv(), createExecutionContext());

    expect(task.calls).toBe(1);
    expect(mocks.startRun).not.toHaveBeenCalled();
    expect(mocks.succeedRun).not.toHaveBeenCalled();
    expect(mocks.failRun).not.toHaveBeenCalled();
  });

  it('still runs the task when starting the run record fails', async () => {
    mocks.startRun.mockRejectedValue(new Error('D1 down'));
    const task = new StartFailureTask();

    await expect(task.handle(createScheduledController(), createEnv(), createExecutionContext())).resolves.toBeUndefined();
    expect(task.calls).toBe(1);
    expect(mocks.succeedRun).not.toHaveBeenCalled();
  });

  it('supports per-application run handles for succeed, fail, and skip', async () => {
    mocks.startRun.mockResolvedValueOnce('run-app-1').mockResolvedValueOnce('run-app-2').mockResolvedValueOnce('run-app-3');

    await new PerApplicationTask().handle(createScheduledController(), createEnv(), createExecutionContext());

    expect(mocks.startRun).toHaveBeenCalledWith({ taskType: 'per_app_task', applicationId: 'app-1' });
    expect(mocks.succeedRun).toHaveBeenCalledWith('run-app-1', { itemsProcessed: 2, itemsFailed: 0 });
    expect(mocks.failRun).toHaveBeenCalledWith('run-app-2', 'boom', { itemsProcessed: 1, itemsFailed: 1 });
    expect(mocks.skipRun).toHaveBeenCalledWith('run-app-3', 'nothing to do');
  });

  it('hands back an inert run handle when no DB is bound, rather than failing the task', async () => {
    class NoDbTask extends MailOtterScheduledTask<TestEnv> {
      protected async handleScheduledTask(): Promise<void> {
        const run = await this.openApplicationRun('per_app_task', 'app-1');
        await run.succeed({ itemsProcessed: 1, itemsFailed: 0 });
      }
    }
    // Called outside `handle`, no DB has been captured, so no recorder exists.
    await expect(new NoDbTask()['handleScheduledTask']()).resolves.toBeUndefined();
    expect(mocks.startRun).not.toHaveBeenCalled();
  });
});
