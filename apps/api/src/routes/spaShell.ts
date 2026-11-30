import type { Hono } from 'hono';
import type { FamilyEnv } from '@rexezuge/http/hono';
import { SPA_HTML } from '@/generated/spa-shell';
import type { ApiVariables } from '../types/ApiContext';

/**
 * The embedded SPA: `/` and `/user` land on the shell, and any other GET under
 * `/user/` that no API route claimed serves it (client-side routing). The shell
 * sits behind Access like every `/user/*` response; it is registered last so the
 * API routes win.
 */
function registerSpaShell(hono: Hono<FamilyEnv<Env, ApiVariables>>): void {
  hono.get('/', (c) => c.redirect('/user/'));
  hono.get('/user', (c) => c.redirect('/user/' + new URL(c.req.url).search));
  hono.get('*', (c) => (new URL(c.req.url).pathname.startsWith('/user/') ? c.html(SPA_HTML) : c.notFound()));
}

export { registerSpaShell };
