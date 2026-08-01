import {create} from 'zustand'
import {backend} from '@/lib/backend'
import type {TunnelSnapshot} from '@/lib/backend'

export type PendingAction = 'start' | 'stop' | 'reconnect'

interface TunnelsState {
  tunnels: TunnelSnapshot[]
  selectedId: string | null
  loading: boolean
  error: string | null
  /** Tunnel id -> in-flight action, so a component can both disable the
   * control and prevent a duplicate start/stop/reconnect request. */
  pending: Record<string, PendingAction | undefined>
  refresh: () => Promise<void>
  select: (id: string | null) => void
  start: (id: string) => Promise<void>
  stop: (id: string) => Promise<void>
  reconnect: (id: string) => Promise<void>
}

export const useTunnelsStore = create<TunnelsState>((set, get) => {
  async function runExclusive(id: string, action: PendingAction, fn: () => Promise<void>) {
    if (get().pending[id]) return // duplicate-prevention: an action is already in flight
    set((s) => ({pending: {...s.pending, [id]: action}}))
    try {
      await fn()
    } finally {
      set((s) => {
        const next = {...s.pending}
        delete next[id]
        return {pending: next}
      })
    }
  }

  return {
    tunnels: [],
    selectedId: null,
    loading: true,
    error: null,
    pending: {},

    async refresh() {
      try {
        const list = await backend.listTunnels()
        set({tunnels: list, error: null, loading: false})
      } catch (err) {
        set({error: err instanceof Error ? err.message : String(err), loading: false})
      }
    },

    select(id) {
      set({selectedId: id})
    },

    start: (id) => runExclusive(id, 'start', () => backend.startTunnel(id)),
    stop: (id) => runExclusive(id, 'stop', () => backend.stopTunnel(id)),
    reconnect: (id) => runExclusive(id, 'reconnect', () => backend.reconnectTunnel(id)),
  }
})
