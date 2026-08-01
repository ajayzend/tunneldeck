import {useEventsStore} from '@/stores/eventsStore'

/** Screen-reader-only live region announcing the latest tunnel
 * state-changed event, so connection-state changes are heard even when
 * the tunnel list isn't focused. */
export function StateAnnouncer() {
  const latest = useEventsStore((s) => {
    for (let i = s.events.length - 1; i >= 0; i--) {
      if (s.events[i].kind === 'state-changed') return s.events[i]
    }
    return null
  })

  return (
    <div role="status" aria-live="polite" className="sr-only">
      {latest ? `${latest.tunnelId}: ${latest.message}` : ''}
    </div>
  )
}
