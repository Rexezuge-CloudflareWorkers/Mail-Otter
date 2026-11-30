import { CronTasksDurableObject } from '@rexezuge/runtime';
import type { TaskRegistry as KitTaskRegistry } from '@rexezuge/runtime';
import { logTokenAdjacentError } from '@mail-otter/shared/utils';
import { createTaskRegistry } from './scheduled/TaskRegistry';

/**
 * The cron Durable Object (`CRON_TASKS`, instance `global`).
 *
 * Single-flight, the `already_running` answer, the 15-minute run-age expiry (a
 * wedged run is abandoned, so the cron cannot stall forever) and the
 * phases-in-order, tasks-settled-together loop are the kit's
 * `CronTasksDurableObject`. This class only names the registry and keeps the
 * repo's rule that an unhandled rejection never logs the caught value, because a
 * cron task runs against sealed provider credentials.
 */
class CronTasksWorker extends CronTasksDurableObject<Env> {
  protected createRegistry(): KitTaskRegistry {
    return createTaskRegistry();
  }

  protected override reportUnhandled(message: string): void {
    logTokenAdjacentError('error', message);
  }
}

export { CronTasksWorker };
