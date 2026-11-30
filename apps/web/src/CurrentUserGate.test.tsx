import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCurrentUser } from '@rexezuge/web';
import { LocalizedCurrentUserGate } from '@rexezuge/web/i18n';
import '@/i18n';
import { currentUserClient } from '@/services/userService';
import type { CurrentUser } from '@/types';

/**
 * The shell's pre-user states: the kit's `LocalizedCurrentUserGate` over `useCurrentUser` and the real `/user/me`
 * client (as `SpaApp` wires it), so the status that reaches the gate is the one the API worker would send. The gate
 * replaced a local `SessionGate` with the same decision table and the same English labels.
 */
function Harness() {
  const session = useCurrentUser<CurrentUser>(currentUserClient);
  return <LocalizedCurrentUserGate state={session}>{() => <p>Signed In</p>}</LocalizedCurrentUserGate>;
}

let container: HTMLDivElement;
let root: Root;

const respondWith = (status: number) =>
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(() => Promise.resolve(Response.json({ error: 'Failure', message: 'Failure' }, { status }))),
  );

async function renderHarness(): Promise<string> {
  await act(async () => {
    root.render(<Harness />);
  });
  // Let the rejected request settle into state.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return container.textContent ?? '';
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // `appendChild`, not `append`: the root tsconfig pulls in the Workers types,
  // whose `Element.append` (HTMLRewriter's) shadows the DOM signature.
  // eslint-disable-next-line unicorn/prefer-dom-node-append -- see above
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('the shell session gate', () => {
  it.each([401, 403])('renders the sign-in prompt for %i', async (status) => {
    respondWith(status);
    const text = await renderHarness();
    expect(text).toContain('Access Required');
    expect(text).not.toContain('Unable To Load Your Account');
  });

  it.each([500, 502, 503])('does not render the sign-in prompt for %i', async (status) => {
    respondWith(status);
    const text = await renderHarness();
    expect(text).not.toContain('Access Required');
    expect(text).toContain('Unable To Load Your Account');
    expect(container.querySelector(':scope [role="alert"] button')?.textContent).toBe('Retry');
  });

  it('does not render the sign-in prompt for a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const text = await renderHarness();
    expect(text).not.toContain('Access Required');
    expect(text).toContain('Unable To Load Your Account');
  });

  it('retries and renders the app once the session loads', async () => {
    respondWith(503);
    await renderHarness();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => Promise.resolve(Response.json({ email: 'a@example.com' }))),
    );
    const button = container.querySelector<HTMLButtonElement>(':scope [role="alert"] button');
    await act(async () => {
      button?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.textContent).toBe('Signed In');
  });
});
