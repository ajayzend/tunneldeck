import {useEffect} from 'react'
import {backend} from '@/lib/backend'
import {useTunnelsStore} from '@/stores/tunnelsStore'
import {useEventsStore} from '@/stores/eventsStore'
import {useAuthStore} from '@/stores/authStore'
import {useSettingsStore} from '@/stores/settingsStore'

/**
 * The single place that wires the backend's event stream into every
 * store. Mounted once at the app root — features never subscribe to
 * backend events themselves, they only read store state.
 */
export function useRealtimeSync() {
  useEffect(() => {
    const {refresh} = useTunnelsStore.getState()
    const {push} = useEventsStore.getState()
    const {upsert, resolve, openDialog} = useAuthStore.getState()

    void refresh()
    void useSettingsStore.getState().load()

    const unsubscribe = backend.subscribeToEvents((event) => {
      push(event)

      if (event.kind === 'auth-prompt') {
        upsert({
          tunnelId: event.tunnelId,
          message: event.message,
          url: event.details?.url,
          code: event.details?.code,
          startedAt: event.timestamp,
        })
        // A prompt for a tunnel the user just clicked Start on is a direct
        // consequence of their action — interrupt with a modal. A prompt
        // for some other, idle tunnel is background noise — banner only.
        if (useTunnelsStore.getState().pending[event.tunnelId] === 'start') {
          openDialog(event.tunnelId)
        }
      } else if (event.kind === 'auth-result') {
        resolve(event.tunnelId)
      }

      // Backend stays authoritative: refetch the canonical snapshot list
      // on every event rather than reconstructing transitions client-side.
      void refresh()
    })

    return unsubscribe
  }, [])
}
