import {
  ListTunnels,
  StartTunnel,
  StopTunnel,
  AddTunnel,
  UpdateTunnel,
  RemoveTunnel,
  GetDiagnostics,
  GetConfigPath,
} from '../../../wailsjs/go/main/App'
import {EventsOn} from '../../../wailsjs/runtime/runtime'
import {main} from '../../../wailsjs/go/models'
import type {BackendAdapter} from './adapter'
import {loadSettings, patchSettings} from './localSettings'
import type {
  DiagnosticsReport,
  ProviderDescriptor,
  Settings,
  TunnelEvent,
  TunnelInput,
  TunnelSnapshot,
  TunnelState,
} from './types'
import {BackendError} from './types'

const NOT_YET_IMPLEMENTED = (feature: string, nextAction: string) => () =>
  Promise.reject(
    new BackendError({
      summary: `${feature} isn't implemented in the backend yet.`,
      technical: `No Go/Wails method exists for ${feature.toLowerCase()} — see docs/BACKEND_CONTRACTS.md.`,
      retryable: false,
      nextAction,
    }),
  )

function mapSnapshot(dto: main.TunnelDTO): TunnelSnapshot {
  return {
    id: dto.id,
    displayName: dto.displayName,
    environment: dto.environment,
    tags: dto.tags ?? [],
    state: dto.state as TunnelState,
    desiredOn: dto.desiredOn,
    restarts: dto.restarts,
    upSince: dto.upSince,
    lastError: dto.lastError || undefined,
    local: {host: dto.localHost, port: dto.localPort},
    remote: {host: dto.remoteHost, port: dto.remotePort},
    authProfileRef: dto.authProfileRef,
    provider: {
      kind: 'awsssm',
      awsssm: {
        profile: dto.awsssm?.profile ?? '',
        region: dto.awsssm?.region ?? '',
        target: dto.awsssm?.target ?? '',
        documentName: dto.awsssm?.documentName,
      },
    },
    reconnect: dto.reconnect
      ? {
          baseDelayMs: dto.reconnect.baseDelayMs,
          maxDelayMs: dto.reconnect.maxDelayMs,
          stableResetMs: dto.reconnect.stableResetMs,
          readyGraceMs: dto.reconnect.readyGraceMs,
        }
      : undefined,
    health: undefined, // not modeled by the backend yet
  }
}

function toInput(input: TunnelInput): main.TunnelInput {
  if (input.provider.kind !== 'awsssm') {
    throw new BackendError({
      summary: `${input.provider.kind.toUpperCase()} tunnels aren't supported by the backend yet.`,
      technical: 'internal/application/service.go only registers the "awsssm" provider today.',
      providerKind: input.provider.kind,
      retryable: false,
      nextAction: 'Use an AWS SSM tunnel for now — see docs/BACKEND_CONTRACTS.md for the provider work needed.',
    })
  }
  return new main.TunnelInput({
    id: input.id,
    displayName: input.displayName,
    environment: input.environment,
    tags: input.tags,
    localHost: input.local.host,
    localPort: input.local.port,
    remoteHost: input.remote.host,
    remotePort: input.remote.port,
    authProfileRef: input.authProfileRef,
    awsssm: input.provider.awsssm,
    reconnect: input.reconnect,
  })
}

// Go's domain.Error.Error() formats as "op: class: message", and a
// rejected Wails promise carries just that string (not a structured
// object). This is a best-effort classification, not authoritative —
// docs/BACKEND_CONTRACTS.md proposes returning a structured error instead.
const CLASS_HINTS: {token: string; retryable: boolean; nextAction: string}[] = [
  {token: 'authentication', retryable: true, nextAction: 'Sign in again when prompted.'},
  {token: 'configuration', retryable: false, nextAction: 'Check the tunnel’s configuration and try again.'},
  {token: 'dependency', retryable: false, nextAction: 'Install the missing dependency, then retry (see Diagnostics).'},
  {token: 'conflict', retryable: false, nextAction: 'Resolve the conflicting local port and try again.'},
  {token: 'permission', retryable: false, nextAction: 'Check file/process permissions and try again.'},
  {token: 'transient', retryable: true, nextAction: 'This usually resolves on its own; retry if it persists.'},
]

function toBackendError(err: unknown, tunnelId?: string): BackendError {
  if (err instanceof BackendError) return err
  const technical = err instanceof Error ? err.message : String(err)
  const hint = CLASS_HINTS.find((h) => technical.includes(h.token))
  return new BackendError({
    summary: hint ? humanizeSummary(technical) : 'Something went wrong talking to the backend.',
    technical,
    tunnelId,
    retryable: hint?.retryable ?? false,
    nextAction: hint?.nextAction ?? 'View diagnostic details for more information.',
  })
}

function humanizeSummary(technical: string): string {
  // "add-tunnel: configuration: tunnel \"t1\" already exists" -> the part
  // after the second ": " is the safe, already-redacted message Go built.
  const parts = technical.split(': ')
  return parts.length > 2 ? parts.slice(2).join(': ') : technical
}

async function call<T>(op: () => Promise<T>, tunnelId?: string): Promise<T> {
  try {
    return await op()
  } catch (err) {
    throw toBackendError(err, tunnelId)
  }
}

export const wailsAdapter: BackendAdapter = {
  async listTunnels() {
    const dtos = await call(() => ListTunnels())
    return dtos.map(mapSnapshot)
  },
  startTunnel: (id) => call(() => StartTunnel(id), id),
  stopTunnel: (id) => call(() => StopTunnel(id), id),
  async reconnectTunnel(id) {
    // Composed from existing methods — no atomic backend RPC exists yet.
    await call(() => StopTunnel(id), id)
    await call(() => StartTunnel(id), id)
  },
  addTunnel: (input) => call(() => AddTunnel(toInput(input)), input.id),
  updateTunnel: (input) => call(() => UpdateTunnel(toInput(input)), input.id),
  removeTunnel: (id) => call(() => RemoveTunnel(id), id),

  async getDiagnostics() {
    const report = await call(() => GetDiagnostics())
    const platform = {os: navigator.platform || 'unknown', arch: 'unknown'}
    const configPath = await call(() => GetConfigPath())
    const result: DiagnosticsReport = {
      checks: report.Checks.map((c) => ({
        name: c.Name,
        found: c.Found,
        path: c.Path || undefined,
        error: c.Error || undefined,
      })),
      portConflicts: [], // mock-only — see docs/BACKEND_CONTRACTS.md
      platform,
      configPath,
      configValid: true, // GetConfigPath/App startup already validated it, or the app wouldn't be running
    }
    return result
  },
  getConfigPath: () => call(() => GetConfigPath()),

  subscribeToEvents(handler) {
    return EventsOn('tunnel:event', (event: TunnelEvent) => handler(event))
  },

  listProviders: () =>
    Promise.resolve([
      {kind: 'awsssm', label: 'AWS SSM', supported: true},
      {kind: 'ssh', label: 'SSH', supported: false},
      {kind: 'k8s', label: 'Kubernetes', supported: false},
    ] satisfies ProviderDescriptor[]),

  discoverAwsProfiles: NOT_YET_IMPLEMENTED('AWS profile discovery', 'Type the profile name manually.'),
  discoverAwsRegions: NOT_YET_IMPLEMENTED('AWS region discovery', 'Type the region manually.'),
  discoverSsmTargets: NOT_YET_IMPLEMENTED('SSM target discovery', 'Type the instance ID manually.'),
  discoverSshHosts: NOT_YET_IMPLEMENTED('SSH host discovery', 'Type the host manually.'),
  checkPortAvailability: NOT_YET_IMPLEMENTED('Local port availability checks', 'Pick a port you know is free.'),

  getSettings: () => Promise.resolve(loadSettings()),
  updateSettings: (patch: Partial<Settings>) => Promise.resolve(patchSettings(patch)),
}
