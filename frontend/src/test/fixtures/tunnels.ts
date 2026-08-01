import type {TunnelSnapshot} from '@/lib/backend'

export function makeTunnel(overrides: Partial<TunnelSnapshot> = {}): TunnelSnapshot {
  return {
    id: 'test-tunnel',
    displayName: 'Test Tunnel',
    environment: 'dev',
    tags: ['Databases'],
    state: 'stopped',
    desiredOn: false,
    restarts: 0,
    local: {host: '127.0.0.1', port: 5432},
    remote: {host: 'db.internal', port: 5432},
    authProfileRef: 'test-profile',
    provider: {kind: 'awsssm', awsssm: {profile: 'test-profile', region: 'us-east-1', target: 'mi-000'}},
    ...overrides,
  }
}
