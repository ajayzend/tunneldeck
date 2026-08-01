import {beforeEach, describe, expect, it} from 'vitest'
import {useEventsStore} from './eventsStore'
import type {TunnelEvent} from '@/lib/backend'

function fakeEvent(i: number): TunnelEvent {
  return {tunnelId: 't1', timestamp: new Date().toISOString(), kind: 'log', severity: 'info', message: `event ${i}`}
}

describe('eventsStore', () => {
  beforeEach(() => {
    useEventsStore.setState({events: []})
  })

  it('bounds event history so a busy tunnel never grows it without limit', () => {
    for (let i = 0; i < 600; i++) {
      useEventsStore.getState().push(fakeEvent(i))
    }
    const {events} = useEventsStore.getState()
    expect(events.length).toBe(500)
    // Oldest events are dropped, newest retained.
    expect(events[events.length - 1].message).toBe('event 599')
    expect(events[0].message).toBe('event 100')
  })

  it('clear() empties the event log', () => {
    useEventsStore.getState().push(fakeEvent(1))
    useEventsStore.getState().clear()
    expect(useEventsStore.getState().events).toHaveLength(0)
  })
})
