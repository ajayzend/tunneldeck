import {useState} from 'react'
import * as Switch from '@radix-ui/react-switch'
import type {TunnelSnapshot} from '@/lib/backend'
import {IconButton} from '@/components/ui/IconButton'
import {Spinner} from '@/components/ui/Spinner'
import {formatUptime} from '@/lib/formatting/duration'
import {useDelayedFlag} from '@/lib/useDelayedFlag'
import {usePendingAction, useTunnelActions} from '../hooks/useTunnels'
import {TunnelStatusBadge} from './TunnelStatusBadge'

export function TunnelRow({
  tunnel,
  selected,
  onSelectChange,
  onOpen,
  onEdit,
  onDelete,
}: {
  tunnel: TunnelSnapshot
  selected: boolean
  onSelectChange: (selected: boolean) => void
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const {start, stop, reconnect} = useTunnelActions()
  const pending = usePendingAction(tunnel.id)
  const showBusy = useDelayedFlag(!!pending)
  const [actionError, setActionError] = useState<string | null>(null)

  async function run(fn: () => Promise<void>) {
    setActionError(null)
    try {
      await fn()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err))
    }
  }

  const busy = !!pending
  const uptime = formatUptime(tunnel.upSince)

  return (
    <div
      className="grid grid-cols-[auto_auto_1fr_auto_auto] items-center gap-3 border-b border-[var(--color-border)] px-3 py-2.5 text-sm last:border-b-0 hover:bg-[var(--color-bg-sunken)]"
      role="row"
    >
      <div role="cell" className="contents">
        <input
          type="checkbox"
          checked={selected}
          onChange={(e) => onSelectChange(e.target.checked)}
          aria-label={`Select ${tunnel.displayName}`}
          className="h-3.5 w-3.5"
        />
      </div>

      <div role="cell" className="contents">
        <Switch.Root
          checked={tunnel.desiredOn}
          disabled={busy}
          onCheckedChange={() => {
            void run(() => (tunnel.desiredOn ? stop(tunnel.id) : start(tunnel.id)))
          }}
          aria-label={`${tunnel.desiredOn ? 'Stop' : 'Start'} ${tunnel.displayName}`}
          className="relative h-5 w-9 shrink-0 rounded-[var(--radius-full)] bg-[var(--color-border-strong)] outline-none transition-colors data-[state=checked]:bg-[var(--color-accent)] disabled:opacity-50"
        >
          <Switch.Thumb className="block h-4 w-4 translate-x-0.5 rounded-full bg-white transition-transform duration-[var(--motion-fast)] will-change-transform data-[state=checked]:translate-x-[18px]" />
        </Switch.Root>
      </div>

      <div role="cell" className="contents">
        <button onClick={onOpen} className="min-w-0 text-left">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-medium">{tunnel.displayName}</span>
            <span className="rounded border border-[var(--color-border)] px-1 py-0.5 text-[10px] uppercase tracking-wide text-[var(--color-text-muted)]">
              {tunnel.environment}
            </span>
            {tunnel.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-[var(--radius-full)] bg-[var(--color-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--color-accent)]"
              >
                {tag}
              </span>
            ))}
          </div>
          <div className="mt-0.5 truncate font-[var(--font-mono)] text-xs text-[var(--color-text-muted)]">
            :{tunnel.local.port} → {tunnel.remote.host}:{tunnel.remote.port}
          </div>
          {(tunnel.lastError ?? actionError) && (
            <div className="mt-0.5 truncate text-xs" style={{color: 'var(--color-status-danger)'}}>
              {actionError ?? tunnel.lastError}
            </div>
          )}
        </button>
      </div>

      <div role="cell" className="contents">
        <div className="flex items-center gap-3 text-xs text-[var(--color-text-muted)]">
          {uptime && <span title="Uptime">{uptime}</span>}
          {tunnel.restarts > 0 && (
            <span title={`${tunnel.restarts} reconnect attempt${tunnel.restarts === 1 ? '' : 's'}`}>
              ↻ {tunnel.restarts}
            </span>
          )}
          {showBusy && <Spinner label="Working" />}
          <TunnelStatusBadge state={tunnel.state} />
        </div>
      </div>

      <div role="cell" className="contents">
        <div className="flex items-center gap-0.5">
          <IconButton
            label={`Reconnect ${tunnel.displayName}`}
            icon={<span aria-hidden="true">↻</span>}
            disabled={busy || !tunnel.desiredOn}
            onClick={() => {
              void run(() => reconnect(tunnel.id))
            }}
          />
          <IconButton label={`Edit ${tunnel.displayName}`} icon={<span aria-hidden="true">✎</span>} onClick={onEdit} />
          <IconButton
            label={`Delete ${tunnel.displayName}`}
            icon={<span aria-hidden="true">🗑</span>}
            onClick={onDelete}
          />
        </div>
      </div>
    </div>
  )
}
