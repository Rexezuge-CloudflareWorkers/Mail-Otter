import { describe, expect, it } from 'vitest';
import { createTaskRegistry } from '../../apps/background/src/scheduled/TaskRegistry';

const names = (phase: number): string[] =>
  createTaskRegistry()
    .tasksForPhase(phase)
    .map((task) => task.constructor.name);

describe('createTaskRegistry', () => {
  it('contains all 20 cron tasks across two phases, in order', () => {
    const registry = createTaskRegistry();
    expect(registry.phases()).toEqual([1, 2]);
    expect(registry.tasksForPhase(1)).toHaveLength(8);
    expect(registry.tasksForPhase(2)).toHaveLength(12);
  });

  it('keeps drive sync tasks in phase 1 and digests in phase 2', () => {
    expect(names(1)).toContain('GoogleDriveSyncTask');
    expect(names(1)).toContain('OneDriveSyncTask');
    expect(names(1)).toContain('SubscriptionRenewalTask');
    expect(names(2)).toContain('ScheduledDigestTask');
    expect(names(2)).toContain('ProcessedMessagePruningTask');
  });

  it('runs credential refresh before anything that uses the tokens, and delivery last', () => {
    expect(names(1)[0]).toBe('OAuth2AccessTokenRefreshTask');
    expect(names(2).at(-1)).toBe('ScheduledActionExecutionTask');
  });

  it('creates fresh task instances per call', () => {
    expect(createTaskRegistry().tasksForPhase(1)[0]).not.toBe(createTaskRegistry().tasksForPhase(1)[0]);
  });
});
