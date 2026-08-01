import {useShallow} from 'zustand/react/shallow'
import {useTunnelsStore} from '@/stores/tunnelsStore'

/** Only the slice TunnelList needs — re-renders when any of these change,
 * not on every store update (e.g. not when `pending` changes). */
export function useTunnelListState() {
  return useTunnelsStore(useShallow((s) => ({tunnels: s.tunnels, loading: s.loading, error: s.error})))
}

export function useTunnel(id: string | null) {
  return useTunnelsStore((s) => (id ? (s.tunnels.find((t) => t.id === id) ?? null) : null))
}

export function usePendingAction(id: string) {
  return useTunnelsStore((s) => s.pending[id])
}

export function useTunnelActions() {
  return useTunnelsStore(useShallow((s) => ({start: s.start, stop: s.stop, reconnect: s.reconnect})))
}
