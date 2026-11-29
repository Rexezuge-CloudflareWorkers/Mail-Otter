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

vi.mock('@mail-otter/background/scheduled', () => ({
  OAuth2AccessTokenRefreshTask: class {
    handle = taskSpies.oauth2Refresh;
  },
  ContextDocumentPruningTask: class {
    handle = taskSpies.contextPruning;
  },
  ImapPollingTask: class {
    handle = taskSpies.imapPolling;
  },
  CalendarEventSyncTask: class {
    handle = taskSpies.calendarEventSync;
  },
  ActionStatusSyncTask: class {
    handle = taskSpies.actionStatusSync;
  },
  ProcessedMessagePruningTask: class {
    handle = taskSpies.processedMessagePruning;
  },
  StaleContextDocumentPruningTask: class {
    handle = taskSpies.staleContextDocumentPruning;
  },
  OAuth2SessionPruningTask: class {
    handle = taskSpies.oauth2SessionPruning;
  },
  ContextDeletionRunPruningTask: class {
    handle = taskSpies.contextDeletionRunPruning;
  },
  AiDailyUsagePruningTask: class {
    handle = taskSpies.aiDailyUsagePruning;
  },
  EmailActionPruningTask: class {
    handle = taskSpies.emailActionPruning;
  },
  AuditLogPruningTask: class {
    handle = taskSpies.auditLogPruning;
  },
  IntegrationDeliveryLogPruningTask: class {
    handle = taskSpies.integrationDeliveryLogPruning;
  },
  ScheduledDigestTask: class {
    handle = taskSpies.scheduledDigest;
  },
  SyncedCalendarEventPruningTask: class {
    handle = taskSpies.syncedCalendarEventPruning;
  },
  BackgroundTaskRunPruningTask: class {
    handle = taskSpies.backgroundTaskRunPruning;
  },
  ScheduledActionExecutionTask: class {
    handle = taskSpies.scheduledActionExecution;
  },
  GoogleDriveSyncTask: class {
    handle = taskSpies.googleDriveSync;
  },
  OneDriveSyncTask: class {
    handle = taskSpies.oneDriveSync;
  },
  SubscriptionRenewalTask: class {
    handle = taskSpies.subscriptionRenewal;
  },
  tasksForPhase: (phase: 1 | 2): Array<{ handle: (...args: unknown[]) => Promise<unknown> }> => {
    if (phase === 1) {
      return [
        { handle: taskSpies.oauth2Refresh },
        { handle: taskSpies.contextPruning },
        { handle: taskSpies.imapPolling },
        { handle: taskSpies.calendarEventSync },
        { handle: taskSpies.googleDriveSync },
        { handle: taskSpies.oneDriveSync },
        { handle: taskSpies.actionStatusSync },
        { handle: taskSpies.subscriptionRenewal },
      ];
    }
    return [
      { handle: taskSpies.processedMessagePruning },
      { handle: taskSpies.staleContextDocumentPruning },
      { handle: taskSpies.oauth2SessionPruning },
      { handle: taskSpies.contextDeletionRunPruning },
      { handle: taskSpies.aiDailyUsagePruning },
      { handle: taskSpies.emailActionPruning },
      { handle: taskSpies.auditLogPruning },
      { handle: taskSpies.integrationDeliveryLogPruning },
      { handle: taskSpies.scheduledDigest },
      { handle: taskSpies.syncedCalendarEventPruning },
      { handle: taskSpies.backgroundTaskRunPruning },
      { handle: taskSpies.scheduledActionExecution },
    ];
  },
}));

vi.mock('@mail-otter/backend-services/subscription', () => ({
  SubscriptionRenewalUtil: vi.fn(function () {
    return { renewDueSubscriptions: taskSpies.subscriptionRenewal };
  }),
  SubscriptionRenewalFactory: { create: vi.fn() },
}));

import { CronTasksWorker } from '@mail-otter/background';
import { MAX_RUN_AGE_MS } from '@mail-otter/background/CronTasksWorker';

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
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('Expiring a cron run'));

      // The replacement run released the guard; the next tick is not blocked.
      const next: Response = await worker.fetch(createRunRequest());
      expect(next.status).toBe(200);
    });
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
