import {Fragment} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import {VisuallyHidden} from '@radix-ui/react-visually-hidden'
import type {TunnelSnapshot} from '@/lib/backend'
import {Button} from '@/components/ui/Button'
import {useEventsStore} from '@/stores/eventsStore'
import {formatRelativeTime, formatUptime} from '@/lib/formatting/duration'
import {redactSecrets} from '@/lib/formatting/redact'
import {useTunnelActions, usePendingAction} from '../hooks/useTunnels'
import {TunnelStatusBadge} from './TunnelStatusBadge'
import {providerRegistry} from '@/features/providers/registry'

function ProviderSummary({tunnel}: {tunnel: TunnelSnapshot}) {
  const descriptor = providerRegistry[tunnel.provider.kind]
  const fields = descriptor.summarize(tunnel.provider)
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
      <dt className="text-[var(--color-text-muted)]">Provider</dt>
      <dd>{descriptor.label}</dd>
      {fields.map(([label, value]) => (
        <Fragment key={label}>
          <dt className="text-[var(--color-text-muted)]">{label}</dt>
          <dd className="font-[var(--font-mono)]">{value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

export function TunnelDetailPanel({tunnel, onClose}: {tunnel: TunnelSnapshot | null; onClose: () => void}) {
  const events = useEventsStore((s) => s.events)
  const {stop, start, reconnect} = useTunnelActions()
  const pending = usePendingAction(tunnel?.id ?? '')

  const tunnelEvents = tunnel
    ? events
        .filter((e) => e.tunnelId === tunnel.id)
        .slice(-25)
        .reverse()
    : []

  function copyDiagnosticInfo() {
    if (!tunnel) return
    const lines = [
      `Tunnel: ${tunnel.displayName} (${tunnel.id})`,
      `State: ${tunnel.state}`,
      `Local: ${tunnel.local.host}:${tunnel.local.port}`,
      `Remote: ${tunnel.remote.host}:${tunnel.remote.port}`,
      `Provider: ${tunnel.provider.kind}`,
      `Restarts: ${tunnel.restarts}`,
      tunnel.lastError ? `Last error: ${tunnel.lastError}` : null,
      'Recent events:',
      ...tunnelEvents.map((e) => `  [${e.timestamp}] ${e.severity} ${e.message}`),
    ].filter((line): line is string => line !== null)
    void navigator.clipboard.writeText(redactSecrets(lines.join('\n')))
  }

  return (
    <Dialog.Root open={!!tunnel} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[var(--z-overlay)] bg-black/20" />
        <Dialog.Content
          className="fixed inset-y-0 right-0 z-[var(--z-dialog)] flex w-full max-w-md flex-col border-l border-[var(--color-border)] bg-[var(--color-bg-elevated)] shadow-[var(--shadow-md)] focus:outline-none"
          aria-describedby={undefined}
        >
          {tunnel && (
            <>
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3">
                <div>
                  <Dialog.Title className="text-sm font-semibold">{tunnel.displayName}</Dialog.Title>
                  <VisuallyHidden asChild>
                    <Dialog.Description>Details for tunnel {tunnel.displayName}</Dialog.Description>
                  </VisuallyHidden>
                  <TunnelStatusBadge state={tunnel.state} />
                </div>
                <Dialog.Close asChild>
                  <Button variant="ghost" size="sm" aria-label="Close details">
                    ✕
                  </Button>
                </Dialog.Close>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-4">
                <section>
                  <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    Endpoints
                  </h2>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    <dt className="text-[var(--color-text-muted)]">Local</dt>
                    <dd className="font-[var(--font-mono)]">
                      {tunnel.local.host}:{tunnel.local.port}
                    </dd>
                    <dt className="text-[var(--color-text-muted)]">Remote</dt>
                    <dd className="font-[var(--font-mono)]">
                      {tunnel.remote.host}:{tunnel.remote.port}
                    </dd>
                    <dt className="text-[var(--color-text-muted)]">Uptime</dt>
                    <dd>{formatUptime(tunnel.upSince) ?? '—'}</dd>
                    <dt className="text-[var(--color-text-muted)]">Reconnects</dt>
                    <dd>{tunnel.restarts}</dd>
                  </dl>
                </section>

                <section>
                  <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    Provider
                  </h2>
                  <ProviderSummary tunnel={tunnel} />
                </section>

                <section>
                  <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    Reconnect policy
                  </h2>
                  {tunnel.reconnect ? (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                      <dt className="text-[var(--color-text-muted)]">Base delay</dt>
                      <dd>{tunnel.reconnect.baseDelayMs ?? '—'} ms</dd>
                      <dt className="text-[var(--color-text-muted)]">Max delay</dt>
                      <dd>{tunnel.reconnect.maxDelayMs ?? '—'} ms</dd>
                      <dt className="text-[var(--color-text-muted)]">Stable reset</dt>
                      <dd>{tunnel.reconnect.stableResetMs ?? '—'} ms</dd>
                    </dl>
                  ) : (
                    <p className="text-xs text-[var(--color-text-muted)]">Using default reconnect policy.</p>
                  )}
                </section>

                <section>
                  <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    Health checks
                  </h2>
                  {tunnel.health && tunnel.health.length > 0 ? (
                    <ul className="space-y-1 text-xs">
                      {tunnel.health.map((h) => (
                        <li key={h.name} className="flex items-center gap-1.5">
                          <span aria-hidden="true">{h.healthy ? '✓' : '✕'}</span>
                          <span>{h.name}</span>
                          {h.message && <span className="text-[var(--color-text-muted)]">— {h.message}</span>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[var(--color-text-muted)]">
                      No health checks configured yet — this tunnel is monitored by connection state only.
                    </p>
                  )}
                </section>

                <section>
                  <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    Recent events
                  </h2>
                  {tunnelEvents.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-muted)]">No events yet.</p>
                  ) : (
                    <ul className="space-y-1 font-[var(--font-mono)] text-[11px]">
                      {tunnelEvents.map((e, i) => (
                        <li key={i} className="text-[var(--color-text-muted)]">
                          <span>{formatRelativeTime(e.timestamp)}</span> {e.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <div className="flex items-center gap-2 border-t border-[var(--color-border)] p-3">
                {tunnel.desiredOn ? (
                  <Button size="sm" variant="secondary" disabled={!!pending} onClick={() => void stop(tunnel.id)}>
                    Stop
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" disabled={!!pending} onClick={() => void start(tunnel.id)}>
                    Start
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!!pending || !tunnel.desiredOn}
                  onClick={() => void reconnect(tunnel.id)}
                >
                  Reconnect
                </Button>
                <Button size="sm" variant="ghost" className="ml-auto" onClick={copyDiagnosticInfo}>
                  Copy diagnostic info
                </Button>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
