import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {useTunnelsStore} from './tunnelsStore'
import {backend} from '@/lib/backend'
import type {TunnelInput} from '@/lib/backend'

const TUNNEL_ID = 'store-test-tunnel'

function testInput(): TunnelInput {
  return {
    id: TUNNEL_ID,
    displayName: 'Store Test Tunnel',
    environment: 'dev',
    tags: [],
    local: {host: '127.0.0.1', port: 39999},
    remote: {host: 'db.internal', port: 5432},
    authProfileRef: 'test-profile',
    provider: {kind: 'awsssm', awsssm: {profile: 'test-profile', region: 'us-east-1', target: 'mi-000'}},
  }
}

describe('tunnelsStore', () => {
  beforeEach(async () => {
    useTunnelsStore.setState({tunnels: [], selectedId: null, loading: true, error: null, pending: {}})
    await backend.addTunnel(testInput())
    await useTunnelsStore.getState().refresh()
  })

  afterEach(async () => {
    await backend.removeTunnel(TUNNEL_ID).catch(() => {})
  })

  it('refresh() loads tunnels from the backend adapter', () => {
    const {tunnels, loading} = useTunnelsStore.getState()
    expect(loading).toBe(false)
    expect(tunnels.some((t) => t.id === TUNNEL_ID)).toBe(true)
  })

  it('start() marks the tunnel desired-on immediately', async () => {
    await useTunnelsStore.getState().start(TUNNEL_ID)
    await useTunnelsStore.getState().refresh()
    const tunnel = useTunnelsStore.getState().tunnels.find((t) => t.id === TUNNEL_ID)
    expect(tunnel?.desiredOn).toBe(true)
  })

  it('eventually reaches connected after starting', async () => {
    await useTunnelsStore.getState().start(TUNNEL_ID)
    await new Promise((resolve) => setTimeout(resolve, 700))
    await useTunnelsStore.getState().refresh()
    const tunnel = useTunnelsStore.getState().tunnels.find((t) => t.id === TUNNEL_ID)
    expect(tunnel?.state).toBe('connected')
  }, 2000)

  it('prevents a duplicate start request while one is already in flight', async () => {
    const spy = vi.spyOn(backend, 'startTunnel')
    const first = useTunnelsStore.getState().start(TUNNEL_ID)
    const second = useTunnelsStore.getState().start(TUNNEL_ID)
    await Promise.all([first, second])
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('clears the pending flag once the action settles', async () => {
    const promise = useTunnelsStore.getState().start(TUNNEL_ID)
    expect(useTunnelsStore.getState().pending[TUNNEL_ID]).toBe('start')
    await promise
    expect(useTunnelsStore.getState().pending[TUNNEL_ID]).toBeUndefined()
  })

  it('surfaces a failed action instead of swallowing it', async () => {
    await expect(useTunnelsStore.getState().start('does-not-exist')).rejects.toThrow()
  })
})
