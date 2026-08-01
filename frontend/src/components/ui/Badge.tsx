import type {ReactNode} from 'react'

export function Badge({children, className = ''}: {children: ReactNode; className?: string}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[var(--radius-full)] border border-[var(--color-border)] px-2 py-0.5 text-xs font-medium text-[var(--color-text-muted)] ${className}`}
    >
      {children}
    </span>
  )
}
