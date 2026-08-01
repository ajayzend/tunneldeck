import type {ReactNode} from 'react'

export function PageHeader({title, subtitle, actions}: {title: string; subtitle?: string; actions?: ReactNode}) {
  return (
    <header className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-2.5">
      <div>
        <h1 className="text-sm font-semibold">{title}</h1>
        {subtitle && <p className="text-xs text-[var(--color-text-muted)]">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  )
}
