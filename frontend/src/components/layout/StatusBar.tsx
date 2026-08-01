import type {TunnelSnapshot} from '@/lib/backend'
import {Tooltip} from '@/components/ui/Tooltip'

function summarize(tunnels: TunnelSnapshot[]) {
  const connected = tunnels.filter((t) => t.state === 'connected').length
  const attention = tunnels.filter(
    (t) => t.state === 'reconnecting' || t.state === 'degraded' || t.state === 'failed',
  ).length
  return {total: tunnels.length, connected, attention}
}

export function StatusBar({
  tunnels,
  pendingAuthCount,
  theme,
  onThemeChange,
}: {
  tunnels: TunnelSnapshot[]
  pendingAuthCount: number
  theme: 'system' | 'light' | 'dark'
  onThemeChange: (theme: 'system' | 'light' | 'dark') => void
}) {
  const {total, connected, attention} = summarize(tunnels)

  return (
    <div className="flex items-center gap-4 border-b border-[var(--color-border)] px-4 py-2 text-xs text-[var(--color-text-muted)]">
      <span>
        <span className="font-medium text-[var(--color-text)]">{connected}</span> / {total} connected
      </span>
      {attention > 0 && (
        <span className="font-medium" style={{color: 'var(--color-status-attention)'}}>
          {attention} need{attention === 1 ? 's' : ''} attention
        </span>
      )}
      {pendingAuthCount > 0 && (
        <span className="font-medium" style={{color: 'var(--color-status-attention)'}}>
          {pendingAuthCount} awaiting sign-in
        </span>
      )}

      <div className="ml-auto flex items-center gap-1">
        {(['system', 'light', 'dark'] as const).map((t) => (
          <Tooltip key={t} content={`${t[0].toUpperCase()}${t.slice(1)} theme`}>
            <button
              onClick={() => onThemeChange(t)}
              aria-pressed={theme === t}
              aria-label={`${t} theme`}
              className={`rounded-[var(--radius-sm)] px-2 py-1 text-xs capitalize transition-colors ${
                theme === t
                  ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                  : 'hover:bg-[var(--color-bg-sunken)]'
              }`}
            >
              {t}
            </button>
          </Tooltip>
        ))}
      </div>
    </div>
  )
}
