import type {BackendAdapter} from './adapter'
import {loadSettings, patchSettings} from './localSettings'
import {
  BackendError,
  type AwsProfileOption,
  type AwsRegionOption,
  type DiagnosticsReport,
  type PortAvailability,
  type ProviderDescriptor,
  type Settings,
  type SshHostOption,
  type SsmTargetOption,
  type TunnelEvent,
  type TunnelInput,
  type TunnelSnapshot,
} from './types'

/**
 * A fully working, in-memory simulation of the backend so every screen is
 * buildable and testable before the real Go work (provider/target
 * discovery, health checks, degraded state, settings persistence beyond
 * theme) exists. Used automatically outside the Wails runtime — dev-in-browser,
 * Vitest, and Playwright all exercise this, not generated Wails bindings.
 */

let clock = 0
const fakeTimestamp = () => new Date(Date.now() + clock++).toISOString()

function seedTunnels(): TunnelSnapshot[] {
  return [
    {
      id: 'nebulous-db-dev',
      displayName: 'Nebulous DB DEV',
      environment: 'dev',
      tags: ['Databases'],
      state: 'connected',
      desiredOn: true,
      restarts: 0,
      upSince: fakeTimestamp(),
      local: {host: '127.0.0.1', port: 3306},
      remote: {host: 'maria-db-dev.internal', port: 3306},
      authProfileRef: 'demo-dev',
      provider: {kind: 'awsssm', awsssm: {profile: 'demo-dev', region: 'us-east-1', target: 'mi-0123456789abcdef0'}},
      reconnect: {baseDelayMs: 1000, maxDelayMs: 30_000, stableResetMs: 30_000, readyGraceMs: 3000},
      health: [{name: 'TCP listener', healthy: true, checkedAt: fakeTimestamp()}],
    },
    {
      id: 'market-demand-db-prod',
      displayName: 'Market Demand PROD',
      environment: 'prod',
      tags: ['Databases'],
      state: 'reconnecting',
      desiredOn: true,
      restarts: 3,
      local: {host: '127.0.0.1', port: 4307},
      remote: {host: 'traxx-db-primary-prod.internal', port: 3306},
      authProfileRef: 'demo-prod',
      provider: {kind: 'awsssm', awsssm: {profile: 'demo-prod', region: 'us-east-1', target: 'mi-0f80554b66e067d69'}},
      lastError: 'session exited (signal terminated)',
    },
    {
      id: 'jump-box-ssh',
      displayName: 'Jump Box (SSH)',
      environment: 'dev',
      tags: ['Infra'],
      state: 'stopped',
      desiredOn: false,
      restarts: 0,
      local: {host: '127.0.0.1', port: 2201},
      remote: {host: 'internal-app.local', port: 8080},
      authProfileRef: 'jump-box',
      provider: {kind: 'ssh', ssh: {host: 'jump.example.com', user: 'deploy', port: 22}},
    },
    {
      id: 'staging-api-k8s',
      displayName: 'Staging API (K8s)',
      environment: 'stage',
      tags: ['Web UIs'],
      state: 'authenticating',
      desiredOn: true,
      restarts: 0,
      local: {host: '127.0.0.1', port: 8443},
      remote: {host: 'staging-api', port: 443},
      authProfileRef: 'staging-cluster',
      provider: {kind: 'k8s', k8s: {context: 'staging-cluster', namespace: 'apps', resource: 'service/staging-api'}},
    },
  ]
}

class MockBackend implements BackendAdapter {
  private tunnels = new Map(seedTunnels().map((t) => [t.id, t]))
  private subscribers = new Set<(e: TunnelEvent) => void>()
  private timers = new Map<string, ReturnType<typeof setTimeout>[]>()

  private emit(event: TunnelEvent) {
    for (const fn of this.subscribers) fn(event)
  }

  private schedule(tunnelId: string, fn: () => void, delayMs: number) {
    const timer = setTimeout(fn, delayMs)
    const list = this.timers.get(tunnelId) ?? []
    list.push(timer)
    this.timers.set(tunnelId, list)
  }

  private clearTimers(tunnelId: string) {
    for (const t of this.timers.get(tunnelId) ?? []) clearTimeout(t)
    this.timers.set(tunnelId, [])
  }

  private setState(id: string, state: TunnelSnapshot['state'], patch: Partial<TunnelSnapshot> = {}) {
    const tunnel = this.tunnels.get(id)
    if (!tunnel) return
    Object.assign(tunnel, {state, ...patch})
    this.emit({
      tunnelId: id,
      timestamp: fakeTimestamp(),
      kind: 'state-changed',
      severity: severityFor(state),
      message: state,
    })
  }

  async listTunnels() {
    return [...this.tunnels.values()]
  }

  async startTunnel(id: string) {
    const tunnel = this.tunnels.get(id)
    if (!tunnel)
      throw new BackendError({summary: 'Tunnel not found.', technical: `no tunnel with id ${id}`, retryable: false})
    if (tunnel.desiredOn) return
    tunnel.desiredOn = true
    this.clearTimers(id)

    const needsAuth = tunnel.authProfileRef === 'demo-prod' && tunnel.restarts === 0
    this.setState(id, 'starting')

    if (needsAuth) {
      this.schedule(
        id,
        () => {
          this.setState(id, 'authenticating')
          this.emit({
            tunnelId: id,
            timestamp: fakeTimestamp(),
            kind: 'auth-prompt',
            severity: 'warn',
            message: `${tunnel.authProfileRef}: session expired — signing in`,
            details: {url: 'https://device.sso.us-east-1.amazonaws.com/', code: 'ABCD-1234'},
          })
        },
        400,
      )
      this.schedule(
        id,
        () => {
          this.emit({
            tunnelId: id,
            timestamp: fakeTimestamp(),
            kind: 'auth-result',
            severity: 'info',
            message: 'login succeeded',
          })
          this.setState(id, 'connected', {upSince: fakeTimestamp(), lastError: undefined})
        },
        2200,
      )
      return
    }

    this.schedule(id, () => this.setState(id, 'connected', {upSince: fakeTimestamp(), lastError: undefined}), 600)
  }

  async stopTunnel(id: string) {
    const tunnel = this.tunnels.get(id)
    if (!tunnel)
      throw new BackendError({summary: 'Tunnel not found.', technical: `no tunnel with id ${id}`, retryable: false})
    this.clearTimers(id)
    tunnel.desiredOn = false
    this.setState(id, 'stopping')
    this.schedule(id, () => this.setState(id, 'stopped', {upSince: undefined}), 200)
  }

  async reconnectTunnel(id: string) {
    const tunnel = this.tunnels.get(id)
    if (!tunnel)
      throw new BackendError({summary: 'Tunnel not found.', technical: `no tunnel with id ${id}`, retryable: false})
    this.clearTimers(id)
    tunnel.restarts += 1
    this.setState(id, 'reconnecting')
    this.schedule(id, () => this.setState(id, 'connected', {upSince: fakeTimestamp(), lastError: undefined}), 700)
  }

  async addTunnel(input: TunnelInput) {
    if (this.tunnels.has(input.id)) {
      throw new BackendError({
        summary: `A tunnel named "${input.id}" already exists.`,
        technical: `duplicate id ${input.id}`,
        retryable: false,
        nextAction: 'Choose a different ID.',
      })
    }
    for (const t of this.tunnels.values()) {
      if (t.local.port === input.local.port) {
        throw new BackendError({
          summary: `Local port ${input.local.port} is already used by "${t.displayName}".`,
          technical: `duplicate local port ${input.local.port}`,
          retryable: false,
          nextAction: 'Pick a different local port.',
        })
      }
    }
    this.tunnels.set(input.id, {
      ...input,
      state: 'stopped',
      desiredOn: false,
      restarts: 0,
    })
  }

  async updateTunnel(input: TunnelInput) {
    const existing = this.tunnels.get(input.id)
    if (!existing) {
      throw new BackendError({
        summary: 'Tunnel not found.',
        technical: `no tunnel with id ${input.id}`,
        retryable: false,
      })
    }
    this.tunnels.set(input.id, {...existing, ...input})
  }

  async removeTunnel(id: string) {
    if (!this.tunnels.has(id)) {
      throw new BackendError({summary: 'Tunnel not found.', technical: `no tunnel with id ${id}`, retryable: false})
    }
    this.clearTimers(id)
    this.tunnels.delete(id)
  }

  async getDiagnostics(): Promise<DiagnosticsReport> {
    return {
      checks: [
        {name: 'aws', found: true, path: '/usr/local/bin/aws'},
        {name: 'session-manager-plugin', found: false, error: 'executable file not found in $PATH'},
      ],
      portConflicts: [
        {port: 4307, tunnelId: 'market-demand-db-prod', processDescription: 'another process is bound to this port'},
      ],
      platform: {os: navigator.platform || 'unknown', arch: 'unknown (mock)'},
      configPath: '~/.config/tunneldeck/config.yaml (mock)',
      configValid: true,
    }
  }

  async getConfigPath() {
    return '~/.config/tunneldeck/config.yaml (mock)'
  }

  subscribeToEvents(handler: (event: TunnelEvent) => void) {
    this.subscribers.add(handler)
    return () => this.subscribers.delete(handler)
  }

  async listProviders(): Promise<ProviderDescriptor[]> {
    return [
      {kind: 'awsssm', label: 'AWS SSM', supported: true},
      {kind: 'ssh', label: 'SSH', supported: true},
      {kind: 'k8s', label: 'Kubernetes', supported: true},
    ]
  }

  async discoverAwsProfiles(): Promise<AwsProfileOption[]> {
    return [
      {name: 'demo-dev', region: 'us-east-1'},
      {name: 'demo-prod', region: 'us-east-1'},
      {name: 'demo-staging', region: 'us-west-2'},
    ]
  }

  async discoverAwsRegions(): Promise<AwsRegionOption[]> {
    return [
      {code: 'us-east-1', label: 'US East (N. Virginia)'},
      {code: 'us-west-2', label: 'US West (Oregon)'},
      {code: 'eu-west-1', label: 'Europe (Ireland)'},
    ]
  }

  async discoverSsmTargets(profile: string, region: string): Promise<SsmTargetOption[]> {
    return [
      {instanceId: 'mi-0123456789abcdef0', name: `${profile}-bastion-a`, platform: 'Linux'},
      {instanceId: 'mi-0fedcba9876543210', name: `${profile}-bastion-b (${region})`, platform: 'Linux'},
    ]
  }

  async discoverSshHosts(): Promise<SshHostOption[]> {
    return [
      {host: 'jump.example.com', alias: 'jump-box', user: 'deploy'},
      {host: 'bastion.example.com', alias: 'bastion', user: 'ops'},
    ]
  }

  async checkPortAvailability(port: number): Promise<PortAvailability> {
    const inUse = [...this.tunnels.values()].some((t) => t.local.port === port)
    return {port, available: !inUse, reason: inUse ? 'Already used by another configured tunnel.' : undefined}
  }

  async getSettings() {
    return loadSettings()
  }

  async updateSettings(patch: Partial<Settings>) {
    return patchSettings(patch)
  }
}

function severityFor(state: TunnelSnapshot['state']): TunnelEvent['severity'] {
  if (state === 'failed') return 'error'
  if (state === 'reconnecting' || state === 'authenticating' || state === 'degraded') return 'warn'
  return 'info'
}

export const mockAdapter: BackendAdapter = new MockBackend()
