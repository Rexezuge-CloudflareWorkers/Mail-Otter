# scripts/

Repo tooling that is specific to Mail-Otter. Everything generic (deploy preparation, secrets, the migration lock, the SPA-shell check, god-files, backups) is a command of `@rexezuge/cli` (`pnpm exec rexezuge --help`) and is not vendored here.

| Path                        | Runs from                    | Purpose                                                                                                                                       |
| --------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploy/check-wrangler-coverage.ts` | `continuous-deployment.yml` (`pre-deploy`) | Fails a deploy whose materialized `wrangler.jsonc` lacks a binding, Durable Object class or var the committed template declares. `TODO(sdk)`: the kit's `prepare-wrangler` does not carry this check. |
| `build/verify-kit-css.ts`   | `continuous-integration.yml` (extra gate) | After a build, fails when the SPA stylesheet has lost the kit's utilities (`kit-css-checks.ts` holds the list and the rule).              |
| `change-email.ts`           | a human, as an ops operation | Moves an account's sign-in address without touching the frozen anchor. See `apps/api/AGENTS.md`.                                              |
| `lint-workspaces.mjs`       | `pnpm run lint`              | ESLint once per workspace package plus `test/`, because a single `eslint .` OOMs on a small machine.                                          |
| `god-files.allowlist.json`  | `rexezuge god-files`         | The files already over the 400-line limit. It shrinks; it does not grow.                                                                      |

`scripts/**` is outside the shared ESLint config, so keep `pnpm run typecheck:scripts` and `pnpm run format:check` clean.

An entrypoint starts with `#!`, runs at top level and exports nothing; a module has no `#!` and exports freely, so its guards can be imported by `test/`.

## Running one locally

```bash
pnpm exec rexezuge prepare-wrangler            # materialize wrangler.jsonc from the template (honors WRANGLER_JSONC / the patch variables)
pnpm exec tsx scripts/deploy/check-wrangler-coverage.ts
pnpm run validate:migrations                   # rexezuge migrations verify
pnpm --filter @mail-otter/web build && pnpm run verify:kit-css
```

There is no committed `wrangler.jsonc`. `rexezuge prepare-wrangler` creates it, and the deploy and backup workflows expect it to exist.
