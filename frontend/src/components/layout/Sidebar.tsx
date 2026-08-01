import type {View} from '@/app/routes'

const NAV_ITEMS: {view: View; label: string; icon: string; shortcut?: string}[] = [
  {view: 'tunnels', label: 'Tunnels', icon: '⇄'},
  {view: 'diagnostics', label: 'Diagnostics', icon: '⚑', shortcut: 'D'},
  {view: 'settings', label: 'Settings', icon: '⚙'},
]

export function Sidebar({active, onNavigate}: {active: View; onNavigate: (view: View) => void}) {
  return (
    <nav
      aria-label="Primary"
      className="flex w-44 shrink-0 flex-col gap-0.5 border-r border-[var(--color-border)] bg-[var(--color-bg-sunken)] p-2"
    >
      <div className="px-2 py-2 text-sm font-semibold">TunnelDeck</div>
      {NAV_ITEMS.map((item) => {
        const isActive = item.view === active
        return (
          <button
            key={item.view}
            onClick={() => onNavigate(item.view)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex items-center gap-2 rounded-[var(--radius-md)] px-2 py-1.5 text-left text-sm transition-colors ${
              isActive
                ? 'bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]'
                : 'text-[var(--color-text-muted)] hover:bg-[var(--color-bg-elevated)] hover:text-[var(--color-text)]'
            }`}
          >
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
            {item.shortcut && (
              <kbd className="ml-auto rounded border border-[var(--color-border)] px-1 text-[10px] text-[var(--color-text-muted)]">
                {item.shortcut}
              </kbd>
            )}
          </button>
        )
      })}
    </nav>
  )
}
