#!/usr/bin/env tsx

/**
 * Deploy guard (the `pre-deploy` input of the worker-cd caller): the materialized
 * `wrangler.jsonc` must carry every binding, Durable Object class and var the
 * template declares.
 *
 * A `WRANGLER_JSONC` override outlives the template it was copied from, so a fork
 * that gained a binding can carry a config that never did. Nothing injects a
 * missing binding at deploy time: a config without `EMAIL_EVENTS_QUEUE`,
 * `EMAIL_PROCESSING_WORKFLOW`, `AI`, `EMAIL_CONTEXT_INDEX`, or either Durable Object deploys a worker
 * whose summarising path is silently dead, and a Durable Object bound without its
 * migrated class breaks the same way. Only presence is compared, never the value:
 * a deployment fills `POLICY_AUD`, `TEAM_DOMAIN` and `PUBLIC_BASE_URL`
 * with its own values.
 *
 * TODO(sdk): `rexezuge prepare-wrangler` used to carry this check (the repo's
 * `ensureConfigCoversTemplate`) and 1.17.0 does not. Proposed fix: bring it back
 * into `prepareOne` behind the manifest, so every repo gets it and this file goes.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'jsonc-parser';

interface WranglerConfigShape {
  d1_databases?: Array<{ binding?: string }>;
  kv_namespaces?: Array<{ binding?: string }>;
  queues?: { producers?: Array<{ binding?: string }> };
  durable_objects?: { bindings?: Array<{ name?: string }> };
  workflows?: Array<{ binding?: string }>;
  ai?: { binding?: string };
  vectorize?: Array<{ binding?: string }>;
  migrations?: Array<{ new_sqlite_classes?: string[] }>;
  services?: Array<{ binding?: string }>;
  secrets_store_secrets?: Array<{ binding?: string }>;
  vars?: Record<string, unknown>;
}

export interface CoverageGap {
  field: string;
  missing: string[];
}

function collectKeys(config: WranglerConfigShape): Map<string, string[]> {
  const fields: Array<[string, Array<string | undefined>]> = [
    ['d1_databases[].binding', (config.d1_databases ?? []).map((entry) => entry.binding)],
    ['kv_namespaces[].binding', (config.kv_namespaces ?? []).map((entry) => entry.binding)],
    ['queues.producers[].binding', (config.queues?.producers ?? []).map((entry) => entry.binding)],
    ['durable_objects.bindings[].name', (config.durable_objects?.bindings ?? []).map((entry) => entry.name)],
    ['workflows[].binding', (config.workflows ?? []).map((entry) => entry.binding)],
    ['ai.binding', config.ai?.binding === undefined ? [] : [config.ai.binding]],
    ['vectorize[].binding', (config.vectorize ?? []).map((entry) => entry.binding)],
    ['migrations[].new_sqlite_classes', (config.migrations ?? []).flatMap((entry) => entry.new_sqlite_classes ?? [])],
    ['services[].binding', (config.services ?? []).map((entry) => entry.binding)],
    ['secrets_store_secrets[].binding', (config.secrets_store_secrets ?? []).map((entry) => entry.binding)],
    ['vars', Object.keys(config.vars ?? {})],
  ];
  return new Map(fields.map(([field, keys]) => [field, keys.filter((key): key is string => typeof key === 'string')]));
}

/**
 * Every template binding, class or var the config does not carry, all at once so
 * one run names the whole resync.
 */
export function findCoverageGaps(template: WranglerConfigShape, config: WranglerConfigShape): CoverageGap[] {
  const present = collectKeys(config);
  return [...collectKeys(template)].flatMap(([field, keys]) => {
    const carried = new Set(present.get(field));
    const missing = keys.filter((key) => !carried.has(key));
    return missing.length > 0 ? [{ field, missing }] : [];
  });
}

export function ensureConfigCoversTemplate(
  templatePath: string = resolve(process.cwd(), 'apps/api/wrangler.template.jsonc'),
  configPath: string = resolve(process.cwd(), 'wrangler.jsonc'),
): void {
  const gaps = findCoverageGaps(
    parse(readFileSync(templatePath, 'utf8')) as WranglerConfigShape,
    parse(readFileSync(configPath, 'utf8')) as WranglerConfigShape,
  );
  if (gaps.length === 0) {
    process.stdout.write('wrangler.jsonc carries every binding and var the template requires.\n');
    return;
  }
  const detail = gaps.map((gap) => `  - ${gap.field}: ${gap.missing.join(', ')}`).join('\n');
  const varHint = gaps.some((gap) => gap.field === 'vars')
    ? ' Vars can also be supplied without replacing the whole file, via the WRANGLER_VARS_PATCH_JSON repository variable.'
    : '';
  throw new Error(
    `wrangler.jsonc is missing bindings and vars that apps/api/wrangler.template.jsonc requires:\n${detail}\nRegenerate it from apps/api/wrangler.template.jsonc.${varHint}`,
  );
}

if (process.argv[1]?.endsWith('check-wrangler-coverage.ts')) {
  ensureConfigCoversTemplate();
}
