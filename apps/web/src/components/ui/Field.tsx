import { cn } from '@rexezuge/web';

/**
 * Not the kit's `Select`: that one is `w-full`, and the filter toolbars size theirs with `min-w-*` / `w-*`.
 */
export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'px-3 py-2 rounded-lg bg-[var(--color-surface-base)] border border-[var(--color-border)] text-[var(--color-text-primary)] transition-colors duration-150 focus:outline-none focus:border-[var(--color-accent)] disabled:opacity-60',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

/**
 * Not the kit's `Label`: the kit's is a tighter `text-xs` caption, this one reads at body size.
 */
export function Label({ className, children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label className={cn('block text-sm text-[var(--color-text-secondary)]', className)} {...props}>
      {children}
    </label>
  );
}
