import { openSession } from '@rexezuge/d1';

/**
 * Swap a `DB` binding for a session-bound one.
 *
 * `D1Database.withSession` pins every subsequent query to one replica (or to a
 * bookmark), which is what makes a request's reads and writes see one
 * consistent snapshot. The API worker's session (and its bookmark header) is the
 * kit's `createApiApp`; the background workers open a `first-primary` session
 * through the kit's `openSession` instead.
 *
 * The session type is narrower than `D1Database` — it drops the session-only
 * methods — so the env is retyped rather than cast, and a `DB` handed to this
 * function is not usable as a session afterwards.
 */
type D1SessionEnv<TEnv extends { DB: D1Database }> = Omit<TEnv, 'DB'> & {
  DB: D1DatabaseSession;
};

function createD1SessionEnv<TEnv extends { DB: D1Database }>(env: TEnv): D1SessionEnv<TEnv> {
  return {
    ...env,
    DB: openSession(env.DB, null),
  };
}

export { createD1SessionEnv };
export type { D1SessionEnv };
