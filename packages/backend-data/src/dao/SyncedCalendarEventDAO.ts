import { UUIDUtil, TimestampUtil } from '@mail-otter/shared/utils';
import { CursorCodec } from '@rexezuge/shared';
import type { SyncedCalendarEvent, SyncedCalendarEventInternal, SyncedCalendarEventList } from '@mail-otter/shared/model';
import { userScopeSql } from './userScope';
import type { UserScope, UserScopeSql } from './userScope';
import { BaseDAO } from '@rexezuge/d1';

class SyncedCalendarEventDAO extends BaseDAO {
  public async upsertEvents(applicationId: string, events: UpsertCalendarEventInput[]): Promise<void> {
    const now: number = TimestampUtil.getCurrentUnixTimestampInSeconds();
    for (const event of events) {
      await this.run(
        ` INSERT INTO synced_calendar_events (sync_event_id, application_id, provider_event_id, event_title, start_time, end_time, time_zone, location, notes, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(application_id, provider_event_id) DO UPDATE SET event_title = excluded.event_title, start_time = excluded.start_time, end_time = excluded.end_time, time_zone = excluded.time_zone, location = excluded.location, notes = excluded.notes, synced_at = excluded.synced_at `,
        [
          UUIDUtil.getRandomUUID(),
          applicationId,
          event.providerEventId,
          event.eventTitle,
          event.startTime,
          event.endTime,
          event.timeZone,
          event.location ?? null,
          event.notes ?? null,
          now,
        ],
      );
    }
  }

  public async listEventsForRange(applicationId: string, startUnix: number, endUnix: number): Promise<SyncedCalendarEvent[]> {
    const rows: SyncedCalendarEventInternal[] = await this.all<SyncedCalendarEventInternal>(
      ` SELECT sync_event_id, application_id, provider_event_id, event_title, start_time, end_time, time_zone, location, notes, synced_at FROM synced_calendar_events WHERE application_id = ? AND start_time >= ? AND start_time < ? ORDER BY start_time ASC `,
      [applicationId, startUnix, endUnix],
    );
    return rows.map((r) => SyncedCalendarEventDAO.toEvent(r));
  }

  public async listForUser(scope: UserScope, options: ListCalendarEventsOptions = {}): Promise<SyncedCalendarEventList> {
    const limit = Math.min(Math.max(options.limit ?? 25, 1), 50);
    const where: UserScopeSql = userScopeSql(scope, 'ca');
    const conditions: string[] = [where.clause];
    const bindings: Array<string | number> = [...where.bindings];

    if (options.applicationId) {
      conditions.push('sce.application_id = ?');
      bindings.push(options.applicationId);
    }

    const cursor = SyncedCalendarEventDAO.parseCursor(options.cursor);
    if (cursor) {
      conditions.push('(sce.synced_at < ? OR (sce.synced_at = ? AND sce.sync_event_id < ?))');
      bindings.push(cursor.syncedAt, cursor.syncedAt, cursor.syncEventId);
    }

    const rows: SyncedCalendarEventInternal[] = await this.all<SyncedCalendarEventInternal>(
      `SELECT sce.sync_event_id, sce.application_id, sce.provider_event_id, sce.event_title, sce.start_time, sce.end_time, sce.time_zone, sce.location, sce.notes, sce.synced_at FROM synced_calendar_events sce INNER JOIN connected_applications ca ON ca.application_id = sce.application_id WHERE ${conditions.join(' AND ')} ORDER BY sce.synced_at DESC, sce.sync_event_id DESC LIMIT ?`,
      [...bindings, limit + 1],
    );

    const pageRows = rows.slice(0, limit);
    return {
      events: pageRows.map((r) => SyncedCalendarEventDAO.toEvent(r)),
      nextCursor:
        rows.length > limit ? SyncedCalendarEventDAO.encodeCursor(pageRows.at(-1)!.synced_at, pageRows.at(-1)!.sync_event_id) : undefined,
    };
  }

  public async pruneOldEvents(beforeUnixSeconds: number, limit: number): Promise<number> {
    return this.deleteRowsOlderThan('synced_calendar_events', 'end_time', beforeUnixSeconds, limit, { idColumn: 'sync_event_id' });
  }

  private static encodeCursor(syncedAt: number, syncEventId: string): string {
    return CursorCodec.encode({ syncedAt, syncEventId });
  }

  private static parseCursor(cursor: string | undefined): { syncedAt: number; syncEventId: string } | undefined {
    const parsed = CursorCodec.decode<{ syncedAt?: unknown; syncEventId?: unknown }>(cursor);
    return !parsed || typeof parsed.syncedAt !== 'number' || typeof parsed.syncEventId !== 'string'
      ? undefined
      : { syncedAt: parsed.syncedAt, syncEventId: parsed.syncEventId };
  }

  private static toEvent(row: SyncedCalendarEventInternal): SyncedCalendarEvent {
    return {
      syncEventId: row.sync_event_id,
      applicationId: row.application_id,
      providerEventId: row.provider_event_id,
      eventTitle: row.event_title,
      startTime: row.start_time,
      endTime: row.end_time,
      timeZone: row.time_zone,
      location: row.location,
      notes: row.notes,
      syncedAt: row.synced_at,
    };
  }
}

interface UpsertCalendarEventInput {
  providerEventId: string;
  eventTitle: string;
  startTime: number;
  endTime: number;
  timeZone: string;
  location?: string | null;
  notes?: string | null;
}

interface ListCalendarEventsOptions {
  applicationId?: string;
  cursor?: string;
  limit?: number;
}

export { SyncedCalendarEventDAO };
export type { UpsertCalendarEventInput, ListCalendarEventsOptions };
