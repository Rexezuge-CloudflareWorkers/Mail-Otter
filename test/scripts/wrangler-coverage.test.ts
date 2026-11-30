import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureConfigCoversTemplate, findCoverageGaps } from '../../scripts/deploy/check-wrangler-coverage';

const template = {
  d1_databases: [{ binding: 'DB' }],
  queues: { producers: [{ binding: 'EMAIL_EVENTS_QUEUE' }] },
  durable_objects: { bindings: [{ name: 'CRON_TASKS' }] },
  workflows: [{ binding: 'EMAIL_PROCESSING_WORKFLOW' }],
  ai: { binding: 'AI' },
  vectorize: [{ binding: 'EMAIL_CONTEXT_INDEX' }],
  migrations: [{ new_sqlite_classes: ['CronTasksWorker'] }],
  vars: { PUBLIC_BASE_URL: '', TEAM_DOMAIN: 'https://team.example.com' },
};

describe('findCoverageGaps', () => {
  it('passes a config that carries every key, whatever the values', () => {
    const config = { ...template, vars: { PUBLIC_BASE_URL: 'https://otter.example', TEAM_DOMAIN: 'https://real.example.com', EXTRA: '1' } };
    expect(findCoverageGaps(template, config)).toEqual([]);
  });

  it('names every missing binding, class and var at once', () => {
    const config = { d1_databases: [{ binding: 'DB' }], vars: { TEAM_DOMAIN: 'x' } };
    expect(findCoverageGaps(template, config)).toEqual([
      { field: 'queues.producers[].binding', missing: ['EMAIL_EVENTS_QUEUE'] },
      { field: 'durable_objects.bindings[].name', missing: ['CRON_TASKS'] },
      { field: 'workflows[].binding', missing: ['EMAIL_PROCESSING_WORKFLOW'] },
      { field: 'ai.binding', missing: ['AI'] },
      { field: 'vectorize[].binding', missing: ['EMAIL_CONTEXT_INDEX'] },
      { field: 'migrations[].new_sqlite_classes', missing: ['CronTasksWorker'] },
      { field: 'vars', missing: ['PUBLIC_BASE_URL'] },
    ]);
  });
});

describe('ensureConfigCoversTemplate', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function write(configBody: unknown): [string, string] {
    dir = mkdtempSync(path.join(tmpdir(), 'mail-otter-coverage-'));
    const templatePath = path.join(dir, 'template.jsonc');
    const configPath = path.join(dir, 'wrangler.jsonc');
    writeFileSync(templatePath, `// comment\n${JSON.stringify(template)}`);
    writeFileSync(configPath, JSON.stringify(configBody));
    return [templatePath, configPath];
  }

  it('accepts a config copied from the template', () => {
    const [templatePath, configPath] = write(template);
    expect(() => ensureConfigCoversTemplate(templatePath, configPath)).not.toThrow();
  });

  it('refuses a config that fell behind the template, with the vars hint', () => {
    const [templatePath, configPath] = write({ d1_databases: [{ binding: 'DB' }] });
    expect(() => ensureConfigCoversTemplate(templatePath, configPath)).toThrow(/EMAIL_EVENTS_QUEUE[\s\S]*WRANGLER_VARS_PATCH_JSON/);
  });
});
