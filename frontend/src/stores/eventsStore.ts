import {create} from 'zustand'
import type {EventKind, Severity, TunnelEvent} from '@/lib/backend'

/** Bounded so a busy tunnel can never grow this without limit. */
const MAX_EVENTS = 500

interface EventsState {
  events: TunnelEvent[]
  severityFilter: Set<Severity>
  kindFilter: Set<EventKind>
  search: string
  push: (event: TunnelEvent) => void
  clear: () => void
  setSeverityFilter: (severities: Set<Severity>) => void
  setKindFilter: (kinds: Set<EventKind>) => void
  setSearch: (query: string) => void
}

export const useEventsStore = create<EventsState>((set) => ({
  events: [],
  severityFilter: new Set(),
  kindFilter: new Set(),
  search: '',

  push(event) {
    set((s) => {
      const next = [...s.events, event]
      return {events: next.length > MAX_EVENTS ? next.slice(next.length - MAX_EVENTS) : next}
    })
  },
  clear: () => set({events: []}),
  setSeverityFilter: (severityFilter) => set({severityFilter}),
  setKindFilter: (kindFilter) => set({kindFilter}),
  setSearch: (search) => set({search}),
}))
