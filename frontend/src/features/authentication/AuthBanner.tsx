import {useState} from 'react'
import {useAuthStore} from '@/stores/authStore'
import {useTunnelActions} from '@/features/tunnels/hooks/useTunnels'
import {Button} from '@/components/ui/Button'
import {CopyCodeButton, OpenBrowserButton} from './AuthActions'

/** Passive, dismissible list of background auth prompts — for prompts
 * triggered by a direct user action, see AuthRequiredDialog instead. */
export function AuthBanner() {
  const prompts = useAuthStore((s) => s.prompts)
  const activeDialogTunnelId = useAuthStore((s) => s.activeDialogTunnelId)
  const {start} = useTunnelActions()
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())

  const visible = Object.values(prompts).filter(
    (p) => p.tunnelId !== activeDialogTunnelId && !dismissed.has(p.tunnelId),
  )
  if (visible.length === 0) return null

  return (
    <div
      className="flex flex-col gap-2 border-b border-[var(--color-border)] p-3"
      style={{background: 'color-mix(in srgb, var(--color-status-attention) 12%, var(--color-bg-elevated))'}}
    >
      {visible.map((p) => (
        <div key={p.tunnelId} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold" style={{color: 'var(--color-status-attention)'}}>
            {p.tunnelId}
          </span>
          <span className="text-[var(--color-text-muted)]">needs sign-in</span>
          {p.url && <OpenBrowserButton url={p.url} />}
          {p.code && <CopyCodeButton code={p.code} />}
          <Button size="sm" variant="ghost" onClick={() => void start(p.tunnelId)}>
            Retry
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={() => setDismissed((d) => new Set(d).add(p.tunnelId))}
          >
            Dismiss
          </Button>
        </div>
      ))}
    </div>
  )
}
