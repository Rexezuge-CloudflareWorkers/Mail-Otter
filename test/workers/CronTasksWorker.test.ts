import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { taskSpies } = vi.hoisted(() => ({
  taskSpies: {
    oauth2Refresh: vi.fn(),
    contextPruning: vi.fn(),
    imapPolling: vi.fn(),
    calendarEventSync: vi.fn(),
    actionStatusSync: vi.fn(),
    processedMessagePruning: vi.fn(),
    staleContextDocumentPruning: vi.fn(),
    oauth2SessionPruning: vi.fn(),
    contextDeletionRunPruning: vi.fn(),
    aiDailyUsagePruning: vi.fn(),
    emailActionPruning: vi.fn(),
    auditLogPruning: vi.fn(),
    integrationDeliveryLogPruning: vi.fn(),
    scheduledDigest: vi.fn(),
    syncedCalendarEventPruning: vi.fn(),
    backgroundTaskRunPruning: vi.fn(),
    scheduledActionExecution: vi.fn(),
    googleDriveSync: vi.fn(),
    oneDriveSync: vi.fn(),
    subscriptionRenewal: vi.fn(),
  },
}));

/**
 * The registry is mocked down to the twenty named spies, in the registration order of
 * `createTaskRegistry`, so the run-order assertions below are about the kit's phase loop
 * and not about task internals.
 */
vi.mock('@mail-otter/background/scheduled/TaskRegistry', async () => {
  const { TaskRegistry } = await import('@rexezuge/runtime');
  const phase1 = [
    taskSpies.oauth2Refresh,
    taskSpies.contextPruning,
    taskSpies.imapPolling,
    taskSpies.calendarEventSync,
    taskSpies.googleDriveSync,
    taskSpies.oneDriveSync,
    taskSpies.actionStatusSync,
    taskSpies.subscriptionRenewal,
  ];
  const phase2 = [
    taskSpies.processedMessagePruning,
    taskSpies.staleContextDocumentPruning,
    taskSpies.oauth2SessionPruning,
    taskSpies.contextDeletionRunPruning,
    taskSpies.aiDailyUsagePruning,
    taskSpies.emailActionPruning,
    taskSpies.auditLogPruning,
    taskSpies.integrationDeliveryLogPruning,
    taskSpies.scheduledDigest,
    taskSpies.syncedCalendarEventPruning,
    taskSpies.backgroundTaskRunPruning,
    taskSpies.scheduledActionExecution,
  ];
  return {
    createTaskRegistry: () => {
      const registry = new TaskRegistry();
      for (const handle of phase1) registry.register(1, { handle } as never);
      for (const handle of phase2) registry.register(2, { handle } as never);
      return registry;
    },
  };
});

vi.mock('@mail-otter/backend-services/subscription', () => ({
  SubscriptionRenewalUtil: vi.fn(function () {
    return { renewDueSubscriptions: taskSpies.subscriptionRenewal };
  }),
  SubscriptionRenewalFactory: { create: vi.fn() },
}));

import { DEFAULT_MAX_RUN_AGE_MS as MAX_RUN_AGE_MS } from '@rexezuge/runtime';
import { CronTasksWorker } from '@mail-otter/background';

function createDurableObjectState(): DurableObjectState {
  return {
    waitUntil: vi.fn(),
  };
}

function createRunRequest(): Request {
  return new Request('https://cron-tasks.invalid/run', {
    method: 'POST',
    body: JSON.stringify({
      cron: '*/10 * * * *',
      scheduledTime: 1_778_200_000_000,
    }),
  });
}

function createEnv(): Env {
  return {
    DB: {
      withSession: vi.fn(() => ({}) as D1DatabaseSession),
    } as unknown as D1Database,
  } as Env;
}

describe('CronTasksWorker', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    taskSpies.oauth2Refresh.mockReset().mockResolvedValue(undefined);
    taskSpies.contextPruning.mockReset().mockResolvedValue(undefined);
    taskSpies.imapPolling.mockReset().mockResolvedValue(undefined);
    taskSpies.calendarEventSync.mockReset().mockResolvedValue(undefined);
    taskSpies.actionStatusSync.mockReset().mockResolvedValue(undefined);
    taskSpies.processedMessagePruning.mockReset().mockResolvedValue(undefined);
    taskSpies.staleContextDocumentPruning.mockReset().mockResolvedValue(undefined);
    taskSpies.oauth2SessionPruning.mockReset().mockResolvedValue(undefined);
    taskSpies.contextDeletionRunPruning.mockReset().mockResolvedValue(undefined);
    taskSpies.aiDailyUsagePruning.mockReset().mockResolvedValue(undefined);
    taskSpies.emailActionPruning.mockReset().mockResolvedValue(undefined);
    taskSpies.auditLogPruning.mockReset().mockResolvedValue(undefined);
    taskSpies.integrationDeliveryLogPruning.mockReset().mockResolvedValue(undefined);
    taskSpies.scheduledDigest.mockReset().mockResolvedValue(undefined);
    taskSpies.syncedCalendarEventPruning.mockReset().mockResolvedValue(undefined);
    taskSpies.backgroundTaskRunPruning.mockReset().mockResolvedValue(undefined);
    taskSpies.scheduledActionExecution.mockReset().mockResolvedValue(undefined);
    taskSpies.googleDriveSync.mockReset().mockResolvedValue(undefined);
    taskSpies.oneDriveSync.mockReset().mockResolvedValue(undefined);
    taskSpies.subscriptionRenewal.mockReset().mockResolvedValue(undefined);
  });

  it('runs token refresh before provider subscription renewal', async () => {
    const env = createEnv();
    const worker = new CronTasksWorker(createDurableObjectState(), env);

    const response: Response = await worker.fetch(createRunRequest());

    await expect(response.json()).resolves.toEqual({ status: 'completed' });
    expect(taskSpies.oauth2Refresh).toHaveBeenCalledOnce();
    expect(taskSpies.contextPruning).toHaveBeenCalledOnce();
    expect(taskSpies.processedMessagePruning).toHaveBeenCalledOnce();
    expect(taskSpies.staleContextDocumentPruning).toHaveBeenCalledOnce();
    expect(taskSpies.oauth2SessionPruning).toHaveBeenCalledOnce();
    expect(taskSpies.contextDeletionRunPruning).toHaveBeenCalledOnce();
    expect(taskSpies.aiDailyUsagePruning).toHaveBeenCalledOnce();
    expect(taskSpies.emailActionPruning).toHaveBeenCalledOnce();
    expect(taskSpies.auditLogPruning).toHaveBeenCalledOnce();
    expect(taskSpies.googleDriveSync).toHaveBeenCalledOnce();
    expect(taskSpies.oneDriveSync).toHaveBeenCalledOnce();
    expect(taskSpies.subscriptionRenewal).toHaveBeenCalledOnce();
    expect(taskSpies.oauth2Refresh.mock.invocationCallOrder[0]).toBeLessThan(taskSpies.contextPruning.mock.invocationCallOrder[0]);
    expect(taskSpies.contextPruning.mock.invocationCallOrder[0]).toBeLessThan(
      taskSpies.processedMessagePruning.mock.invocationCallOrder[0],
    );
    expect(taskSpies.oauth2Refresh.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        cron: '*/10 * * * *',
        scheduledTime: 1_778_200_000_000,
      }),
    );
  });

  it('returns accepted when a cron run is already active', async () => {
    let resolveRefresh: () => void = () => {};
    taskSpies.oauth2Refresh.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveRefresh = resolve;
      }),
    );
    const worker = new CronTasksWorker(createDurableObjectState(), createEnv());
    const firstResponsePromise: Promise<Response> = worker.fetch(createRunRequest());
    await Promise.resolve();
    await Promise.resolve();

    const secondResponse: Response = await worker.fetch(createRunRequest());

    expect(secondResponse.status).toBe(202);
    await expect(secondResponse.json()).resolves.toEqual({ status: 'already_running' });

    resolveRefresh();
    await expect(firstResponsePromise).resolves.toHaveProperty('status', 200);
  });

  describe('stale run expiry', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('still blocks a run younger than the maximum age', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(1_778_200_000_000);
      taskSpies.oauth2Refresh.mockReturnValueOnce(new Promise<void>(() => {}));
      const worker = new CronTasksWorker(createDurableObjectState(), createEnv());
      void worker.fetch(createRunRequest());
      await Promise.resolve();

      vi.setSystemTime(1_778_200_000_000 + MAX_RUN_AGE_MS - 1);
      const response: Response = await worker.fetch(createRunRequest());

      expect(response.status).toBe(202);
      await expect(response.json()).resolves.toEqual({ status: 'already_running' });
    });

    it('expires a wedged run older than the maximum age and starts a new one', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(1_778_200_000_000);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      // The first run never settles: a provider call that hangs forever.
      taskSpies.oauth2Refresh.mockReturnValueOnce(new Promise<void>(() => {}));
      const worker = new CronTasksWorker(createDurableObjectState(), createEnv());
      void worker.fetch(createRunRequest());
      await Promise.resolve();

      vi.setSystemTime(1_778_200_000_000 + MAX_RUN_AGE_MS);
      const response: Response = await worker.fetch(createRunRequest());

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ status: 'completed' });
      expect(taskSpies.oauth2Refresh).toHaveBeenCalledTimes(2);
      expect(warn.mock.calls.flat().join(' ')).toContain('Expiring a cron run');

      // The replacement run released the guard; the next tick is not blocked.
      const next: Response = await worker.fetch(createRunRequest());
      expect(next.status).toBe(200);
    });
  });

  it('answers failed (500) when a task rejects, and still runs every other task', async () => {
    taskSpies.contextPruning.mockRejectedValueOnce(new Error('prune exploded'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const worker = new CronTasksWorker(createDurableObjectState(), createEnv());

    const response: Response = await worker.fetch(createRunRequest());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ status: 'failed' });
    // The phase settles together: one failing task does not cancel its siblings, nor phase 2.
    expect(taskSpies.subscriptionRenewal).toHaveBeenCalledOnce();
    expect(taskSpies.scheduledActionExecution).toHaveBeenCalledOnce();
    // A failed run releases the guard, so the next tick is not blocked.
    expect((await worker.fetch(createRunRequest())).status).toBe(200);
  });

  it('rejects unsupported routes and methods', async () => {
    const worker = new CronTasksWorker(createDurableObjectState(), {} as Env);

    const notFoundResponse: Response = await worker.fetch(new Request('https://cron-tasks.invalid/missing', { method: 'POST' }));
    const methodResponse: Response = await worker.fetch(new Request('https://cron-tasks.invalid/run'));

    expect(notFoundResponse.status).toBe(404);
    expect(methodResponse.status).toBe(405);
    expect(methodResponse.headers.get('Allow')).toBe('POST');
  });
});
