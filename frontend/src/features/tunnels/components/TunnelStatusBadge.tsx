import type {TunnelState} from '@/lib/backend'
import {Spinner} from '@/components/ui/Spinner'

interface StateMeta {
  label: string
  color: string
  icon: 'dot' | 'spinner' | 'check' | 'warning' | 'error'
}

const STATE_META: Record<TunnelState, StateMeta> = {
  stopped: {label: 'Stopped', color: 'var(--color-status-neutral)', icon: 'dot'},
  starting: {label: 'Starting', color: 'var(--color-status-progress)', icon: 'spinner'},
  authenticating: {label: 'Authenticating', color: 'var(--color-status-progress)', icon: 'spinner'},
  connected: {label: 'Connected', color: 'var(--color-status-connected)', icon: 'check'},
  degraded: {label: 'Degraded', color: 'var(--color-status-attention)', icon: 'warning'},
  reconnecting: {label: 'Reconnecting', color: 'var(--color-status-attention)', icon: 'spinner'},
  failed: {label: 'Failed', color: 'var(--color-status-danger)', icon: 'error'},
  stopping: {label: 'Stopping', color: 'var(--color-status-neutral)', icon: 'spinner'},
}

function Icon({icon, color}: {icon: StateMeta['icon']; color: string}) {
  if (icon === 'spinner') return <Spinner size={12} label="" />
  if (icon === 'check') {
    return (
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M3 8.5l3.2 3.2L13 4.5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (icon === 'warning') {
    return (
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 2 1 14h14L8 2Z" stroke={color} strokeWidth="1.5" strokeLinejoin="round" fill="none" />
        <path d="M8 6.5v3.2M8 11.8v.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (icon === 'error') {
    return (
      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M4 4l8 8M12 4l-8 8" stroke={color} strokeWidth="2" strokeLinecap="round" />
      </svg>
    )
  }
  return <span className="h-1.5 w-1.5 rounded-full" style={{background: color}} aria-hidden="true" />
}

/** Always pairs color with text + an icon — never communicates state by
 * color alone. */
export function TunnelStatusBadge({state}: {state: TunnelState}) {
  const meta = STATE_META[state]
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{color: meta.color}}>
      <Icon icon={meta.icon} color={meta.color} />
      {meta.label}
    </span>
  )
}

export {STATE_META}
