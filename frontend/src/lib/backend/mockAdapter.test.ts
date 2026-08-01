import {describe, expect, it} from 'vitest'
import {mockAdapter} from './mockAdapter'

describe('mockAdapter event subscriptions', () => {
  it('stops delivering events after unsubscribe (no leak on unmount)', async () => {
    const received: string[] = []
    const unsubscribe = mockAdapter.subscribeToEvents((e) => received.push(e.message))

    await mockAdapter.addTunnel({
      id: 'unsub-test',
      displayName: 'Unsub Test',
      environment: 'dev',
      tags: [],
      local: {host: '127.0.0.1', port: 39998},
      remote: {host: 'db.internal', port: 5432},
      authProfileRef: 'test-profile',
      provider: {kind: 'awsssm', awsssm: {profile: 'test-profile', region: 'us-east-1', target: 'mi-000'}},
    })
    await mockAdapter.startTunnel('unsub-test')
    const countBeforeUnsubscribe = received.length
    expect(countBeforeUnsubscribe).toBeGreaterThan(0)

    unsubscribe()

    await mockAdapter.stopTunnel('unsub-test')
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(received.length).toBe(countBeforeUnsubscribe)
  })

  it('rejects adding a tunnel with a duplicate id', async () => {
    const input = {
      id: 'dup-test',
      displayName: 'Dup Test',
      environment: 'dev' as const,
      tags: [],
      local: {host: '127.0.0.1', port: 39997},
      remote: {host: 'db.internal', port: 5432},
      authProfileRef: 'test-profile',
      provider: {kind: 'awsssm' as const, awsssm: {profile: 'test-profile', region: 'us-east-1', target: 'mi-000'}},
    }
    await mockAdapter.addTunnel(input)
    await expect(mockAdapter.addTunnel(input)).rejects.toThrow()
  })

  it('rejects a duplicate local port across tunnels', async () => {
    const base = {
      environment: 'dev' as const,
      tags: [],
      remote: {host: 'db.internal', port: 5432},
      authProfileRef: 'test-profile',
      provider: {kind: 'awsssm' as const, awsssm: {profile: 'test-profile', region: 'us-east-1', target: 'mi-000'}},
    }
    await mockAdapter.addTunnel({...base, id: 'port-a', displayName: 'Port A', local: {host: '127.0.0.1', port: 39996}})
    await expect(
      mockAdapter.addTunnel({...base, id: 'port-b', displayName: 'Port B', local: {host: '127.0.0.1', port: 39996}}),
    ).rejects.toThrow()
  })
})
