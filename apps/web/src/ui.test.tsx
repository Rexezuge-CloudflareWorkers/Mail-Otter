import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Button, Card, Input, configureClassMerge } from '@rexezuge/web';
import { twMerge } from 'tailwind-merge';
import { ActionStatusBadge } from '@/components/ui/Badge';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  // `main.tsx` registers Tailwind's merger once at startup; the test sees what the SPA renders.
  configureClassMerge(twMerge);
  // `appendChild`, not `append`: the Workers types' `Element.append` (HTMLRewriter's) shadows the DOM signature.
  // eslint-disable-next-line unicorn/prefer-dom-node-append -- see above
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  configureClassMerge(null);
});

const classesOf = (selector: string): string[] => (container.querySelector(selector)?.className ?? '').split(/\s+/);

describe('kit components in the SPA', () => {
  it('keeps the border beside its arbitrary colour on Card and Input, and the focus ring on Button', () => {
    act(() =>
      root.render(
        <Card className="p-6">
          <Input />
          <Button variant="primary" size="sm">
            Save
          </Button>
        </Card>,
      ),
    );
    expect(classesOf('div')).toEqual(expect.arrayContaining(['border', 'border-[var(--color-border)]', 'p-6']));
    expect(classesOf('input')).toEqual(expect.arrayContaining(['border', 'border-[var(--color-border)]']));
    const button = classesOf('button');
    expect(button).toEqual(
      expect.arrayContaining(['focus-visible:ring-2', 'focus-visible:ring-[var(--color-accent)]', 'bg-[var(--color-accent)]']),
    );
    expect(button).toContain('px-3');
    expect(button).not.toContain('px-4');
  });

  it('renders the app status badges with the kit tone', () => {
    act(() => root.render(<ActionStatusBadge status="succeeded" />));
    expect(classesOf('span')).toContain('bg-[var(--color-success-bg)]');
  });
});
