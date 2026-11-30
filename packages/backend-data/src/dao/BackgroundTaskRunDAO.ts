import { BackgroundTaskRunDAO as KitBackgroundTaskRunDAO } from '@rexezuge/d1';
import type { BackgroundTaskRunList, BackgroundTaskRunRow, ListTaskRunsOptions as KitListTaskRunsOptions } from '@rexezuge/d1';
import { CursorCodec } from '@rexezuge/shared';
import { userScopeSql } from './userScope';
import type { UserScope, UserScopeSql } from './userScope';

interface ListTaskRunsOptions extends KitListTaskRunsOptions {
  latestPerType?: boolean;
}

/**
 * The kit's run history (`startRun` / `succeedRun` / `failRun` / `skipRun`,
 * `getById`, `deleteOlderThan`) plus the one query that is this app's: the
 * ownership-scoped listing, which joins through `connected_applications`.
 *
 * The table keeps its `application_id REFERENCES connected_applications ON DELETE
 * CASCADE` clause from `0023_background_task_runs.sql`; the kit's schema omits the clause but
 * its columns and indexes are identical, so no migration is needed.
 */
class BackgroundTaskRunDAO extends KitBackgroundTaskRunDAO {
  public async listForUser(scope: UserScope, options: ListTaskRunsOptions = {}): Promise<BackgroundTaskRunList> {
    const limit = Math.min(Math.max(options.limit ?? 25, 1), 50);
    const where: UserScopeSql = userScopeSql(scope, 'ca');
    const conditions: string[] = [where.clause];
    const bindings: Array<string | number | null> = [...where.bindings];

    if (options.taskType) {
      conditions.push('btr.task_type = ?');
      bindings.push(options.taskType);
    }
    if (options.applicationId) {
      conditions.push('btr.application_id = ?');
      bindings.push(options.applicationId);
    }
    if (options.status) {
      conditions.push('btr.status = ?');
      bindings.push(options.status);
    }

    // When latestPerType is requested and no specific task type is selected,
    // use a window function to return only the most recent run per task type.
    if (options.latestPerType && !options.taskType) {
      const whereClause = conditions.join(' AND ');
      const rows: BackgroundTaskRunRow[] = await this.all<BackgroundTaskRunRow>(
        `SELECT run_id, task_type, application_id, status, items_processed, items_failed, summary, details, error_message, started_at, completed_at, created_at FROM ( SELECT btr.run_id, btr.task_type, btr.application_id, btr.status, btr.items_processed, btr.items_failed, btr.summary, btr.details, btr.error_message, btr.started_at, btr.completed_at, btr.created_at, ROW_NUMBER() OVER ( PARTITION BY btr.task_type ORDER BY btr.started_at DESC, btr.run_id DESC ) AS rn FROM background_task_runs btr INNER JOIN connected_applications ca ON ca.application_id = btr.application_id WHERE ${whereClause} ) WHERE rn = 1 ORDER BY started_at DESC, run_id DESC`,
        [...bindings],
      );

      return {
        runs: rows.map((r) => BackgroundTaskRunDAO.toRun(r)),
        nextCursor: undefined,
      };
    }

    const cursor = BackgroundTaskRunDAO.parseListCursor(options.cursor);
    if (cursor) {
      conditions.push('(btr.started_at < ? OR (btr.started_at = ? AND btr.run_id < ?))');
      bindings.push(cursor.startedAt, cursor.startedAt, cursor.runId);
    }

    const rows: BackgroundTaskRunRow[] = await this.all<BackgroundTaskRunRow>(
      `SELECT btr.run_id, btr.task_type, btr.application_id, btr.status, btr.items_processed, btr.items_failed, btr.summary, btr.details, btr.error_message, btr.started_at, btr.completed_at, btr.created_at FROM background_task_runs btr INNER JOIN connected_applications ca ON ca.application_id = btr.application_id WHERE ${conditions.join(' AND ')} ORDER BY btr.started_at DESC, btr.run_id DESC LIMIT ?`,
      [...bindings, limit + 1],
    );

    const pageRows = rows.slice(0, limit);
    return {
      runs: pageRows.map((r) => BackgroundTaskRunDAO.toRun(r)),
      nextCursor:
        rows.length > limit ? BackgroundTaskRunDAO.encodeListCursor(pageRows.at(-1)!.started_at, pageRows.at(-1)!.run_id) : undefined,
    };
  }

  private static encodeListCursor(startedAt: number, runId: string): string {
    return CursorCodec.encode({ startedAt, runId });
  }

  private static parseListCursor(cursor: string | undefined): { startedAt: number; runId: string } | undefined {
    const parsed = CursorCodec.decode<{ startedAt?: unknown; runId?: unknown }>(cursor);
    return !parsed || typeof parsed.startedAt !== 'number' || typeof parsed.runId !== 'string'
      ? undefined
      : { startedAt: parsed.startedAt, runId: parsed.runId };
  }
}

export { BackgroundTaskRunDAO };
export type { ListTaskRunsOptions };

export {
  type BackgroundTaskRun,
  type BackgroundTaskRunStatus,
  type StartTaskRunInput,
  type CompleteTaskRunInput,
  type BackgroundTaskRunList,
} from '@rexezuge/d1';
