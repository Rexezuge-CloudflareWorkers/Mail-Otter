import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockNow = 1_778_200_000;
const mockUUID = 'run-uuid-1';

vi.mock('@mail-otter/shared/utils', () => ({
  TimestampUtil: { getCurrentUnixTimestampInSeconds: vi.fn(() => mockNow) },
  UUIDUtil: { getRandomUUID: vi.fn(() => mockUUID) },
}));

import { BackgroundTaskRunDAO } from '@mail-otter/backend-data/dao';

function makeDb(overrides?: { firstResult?: unknown; allResults?: unknown[]; runMeta?: { changes: number } }): D1Database {
  const runFn = vi.fn().mockResolvedValue({ success: true, meta: overrides?.runMeta ?? { changes: 1 } });
  const firstFn = vi.fn().mockResolvedValue(overrides?.firstResult ?? null);
  const allFn = vi.fn().mockResolvedValue({ results: overrides?.allResults ?? [] });
  return {
    prepare: vi.fn(() => ({
      bind: vi.fn(() => ({ run: runFn, first: firstFn, all: allFn })),
    })),
  };
}

function makeRunRow(overrides?: Record<string, unknown>) {
  return {
    run_id: mockUUID,
    task_type: 'calendar_sync',
    application_id: 'app-1',
    status: 'success',
    items_processed: 5,
    items_failed: 0,
    summary: 'Synced 5 events',
    details: null,
    error_message: null,
    started_at: mockNow - 30,
    completed_at: mockNow,
    created_at: mockNow - 30,
    ...overrides,
  };
}

describe('BackgroundTaskRunDAO', () => {
  let dao: BackgroundTaskRunDAO;
  let db: D1Database;

  beforeEach(() => {
    vi.clearAllMocks();
    db = makeDb();
    dao = new BackgroundTaskRunDAO(db);
  });

  /**
   * The run history itself (`startRun` / `succeedRun` / `failRun` / `skipRun`, `getById`,
   * `deleteOlderThan`) is `@rexezuge/d1`'s and is tested there. These pin only the surface the
   * tasks and services in this repo depend on, so a kit change that moved it fails here.
   */
  describe('the kit run history', () => {
    it('answers a generated run id and writes a running row', async () => {
      const runId = await dao.startRun({ taskType: 'calendar_sync', applicationId: 'app-1' });
      expect(runId).toMatch(/^[0-9a-f-]{36}$/);
      expect(db.prepare as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO background_task_runs'));
    });

    it('answers null, not undefined, for an unknown run', async () => {
      await expect(dao.getById('missing')).resolves.toBeNull();
    });

    it('prunes through the shared deleteOlderThan port', async () => {
      db = makeDb({ runMeta: { changes: 7 } });
      dao = new BackgroundTaskRunDAO(db);
      await expect(dao.deleteOlderThan(mockNow, 500)).resolves.toBe(7);
      expect(db.prepare as ReturnType<typeof vi.fn>).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM background_task_runs'));
    });
  });

  describe('listForUser', () => {
    it('returns empty list when no runs', async () => {
      const result = await dao.listForUser('user@example.com');
      expect(result.runs).toHaveLength(0);
      expect(result.nextCursor).toBeUndefined();
    });

    it('returns mapped runs', async () => {
      db = makeDb({ allResults: [makeRunRow()] });
      dao = new BackgroundTaskRunDAO(db);

      const result = await dao.listForUser('user@example.com');
      expect(result.runs).toHaveLength(1);
      expect(result.runs[0].runId).toBe(mockUUID);
      expect(result.runs[0].taskType).toBe('calendar_sync');
      expect(result.runs[0].status).toBe('success');
      expect(result.runs[0].itemsProcessed).toBe(5);
    });

    it('parses JSON details when present', async () => {
      db = makeDb({ allResults: [makeRunRow({ details: '{"count":3}' })] });
      dao = new BackgroundTaskRunDAO(db);

      const result = await dao.listForUser('user@example.com');
      expect(result.runs[0].details).toEqual({ count: 3 });
    });

    it('returns null details when details column is null', async () => {
      db = makeDb({ allResults: [makeRunRow({ details: null })] });
      dao = new BackgroundTaskRunDAO(db);

      const result = await dao.listForUser('user@example.com');
      expect(result.runs[0].details).toBeNull();
    });

    it('provides nextCursor when more rows than limit', async () => {
      const rows = Array.from({ length: 26 }, (_, i) => makeRunRow({ run_id: `run-${i}`, started_at: mockNow - i }));
      db = makeDb({ allResults: rows });
      dao = new BackgroundTaskRunDAO(db);

      const result = await dao.listForUser('user@example.com', { limit: 25 });
      expect(result.runs).toHaveLength(25);
      expect(result.nextCursor).toBeDefined();
    });

    it('applies cursor to filter older entries', async () => {
      const cursor = btoa(JSON.stringify({ startedAt: mockNow - 100, runId: 'some-run' }));
      db = makeDb({ allResults: [] });
      dao = new BackgroundTaskRunDAO(db);

      const result = await dao.listForUser('user@example.com', { cursor });
      expect(result.runs).toHaveLength(0);
    });

    it('filters by taskType', async () => {
      db = makeDb({ allResults: [] });
      dao = new BackgroundTaskRunDAO(db);

      await dao.listForUser('user@example.com', { taskType: 'calendar_sync' });
      expect(db.prepare as ReturnType<typeof vi.fn>).toHaveBeenCalled();
    });

    it('filters by applicationId', async () => {
      db = makeDb({ allResults: [] });
      dao = new BackgroundTaskRunDAO(db);

      await dao.listForUser('user@example.com', { applicationId: 'app-1' });
      expect(db.prepare as ReturnType<typeof vi.fn>).toHaveBeenCalled();
    });

    it('filters by status', async () => {
      db = makeDb({ allResults: [] });
      dao = new BackgroundTaskRunDAO(db);

      await dao.listForUser('user@example.com', { status: 'error' });
      expect(db.prepare as ReturnType<typeof vi.fn>).toHaveBeenCalled();
    });

    it('uses latestPerType query when no taskType specified', async () => {
      db = makeDb({ allResults: [makeRunRow()] });
      dao = new BackgroundTaskRunDAO(db);

      const result = await dao.listForUser('user@example.com', { latestPerType: true });
      expect(result.runs).toHaveLength(1);
      expect(result.nextCursor).toBeUndefined();
    });

    it('ignores latestPerType when taskType is specified', async () => {
      db = makeDb({ allResults: [] });
      dao = new BackgroundTaskRunDAO(db);

      const result = await dao.listForUser('user@example.com', { latestPerType: true, taskType: 'calendar_sync' });
      expect(result.runs).toHaveLength(0);
    });

    it('ignores invalid cursor gracefully', async () => {
      const result = await dao.listForUser('user@example.com', { cursor: 'not-valid-base64!!!' });
      expect(result.runs).toHaveLength(0);
    });

    it('clamps limit to 50', async () => {
      const rows = Array.from({ length: 51 }, (_, i) => makeRunRow({ run_id: `run-${i}` }));
      db = makeDb({ allResults: rows });
      dao = new BackgroundTaskRunDAO(db);

      const result = await dao.listForUser('user@example.com', { limit: 200 });
      expect(result.runs).toHaveLength(50);
    });
  });
});
