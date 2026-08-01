// Provider-neutral, typed contracts for the backend boundary. Nothing
// outside lib/backend/wailsAdapter.ts may import generated Wails bindings
// directly — every feature imports only from here and ./adapter.

export type TunnelState =
  'stopped' | 'starting' | 'authenticating' | 'connected' | 'degraded' | 'reconnecting' | 'failed' | 'stopping'

export type FailureClass =
  | 'transient'
  | 'authentication'
  | 'configuration'
  | 'dependency'
  | 'conflict'
  | 'permission'
  | 'cancellation'
  | 'unknown'

/** The only provider the Go backend implements today is "awsssm". `ssh`
 * and `k8s` exist here so the UI never needs a redesign when they land. */
export type ProviderKind = 'awsssm' | 'ssh' | 'k8s'

export interface Endpoint {
  host: string
  port: number
}

export interface ReconnectPolicy {
  baseDelayMs?: number
  maxDelayMs?: number
  stableResetMs?: number
  readyGraceMs?: number
}

export interface HealthCheckResult {
  name: string
  healthy: boolean
  message?: string
  checkedAt?: string // ISO 8601
}

export interface AwsSsmConfig {
  profile: string
  region: string
  target: string
  documentName?: string
}

export interface SshConfig {
  host: string
  port?: number
  user?: string
  identityFile?: string
}

export interface K8sConfig {
  context: string
  namespace: string
  resource: string // e.g. "service/my-svc"
}

export type ProviderConfig =
  {kind: 'awsssm'; awsssm: AwsSsmConfig} | {kind: 'ssh'; ssh: SshConfig} | {kind: 'k8s'; k8s: K8sConfig}

export interface TunnelSnapshot {
  id: string
  displayName: string
  environment: string
  tags: string[]
  state: TunnelState
  desiredOn: boolean
  restarts: number
  upSince?: string // ISO 8601
  lastError?: string
  local: Endpoint
  remote: Endpoint
  authProfileRef: string
  provider: ProviderConfig
  reconnect?: ReconnectPolicy
  /** Not modeled by the Go backend yet — always undefined from the real
   * adapter until health checks exist server-side. */
  health?: HealthCheckResult[]
}

export type EventKind = 'state-changed' | 'log' | 'auth-prompt' | 'auth-result'
export type Severity = 'info' | 'warn' | 'error'

export interface TunnelEvent {
  tunnelId: string
  timestamp: string // ISO 8601
  kind: EventKind
  severity: Severity
  message: string
  retryAttempt?: number
  nextDelayMs?: number
  details?: Record<string, string>
}

export interface AuthPrompt {
  tunnelId: string
  profile: string
  message: string
  url?: string
  code?: string
  startedAt: string // ISO 8601
}

export interface DiagnosticsCheck {
  name: string
  found: boolean
  path?: string
  error?: string
}

export interface PortConflict {
  port: number
  tunnelId?: string
  processDescription?: string
}

export interface DiagnosticsReport {
  checks: DiagnosticsCheck[]
  /** Mock-only until the backend exposes a port-conflict check. */
  portConflicts: PortConflict[]
  platform: {os: string; arch: string}
  configPath: string
  configValid: boolean
  configError?: string
}

export interface Settings {
  theme: 'system' | 'light' | 'dark'
  /** Everything below is mock-backed until Wails runtime / config-schema
   * support exists — see docs/BACKEND_CONTRACTS.md. */
  notificationsEnabled: boolean
  minimizeToTray: boolean
  startAtLogin: boolean
  defaultReconnect: ReconnectPolicy
  defaultBindAddress: string
  logVerbosity: 'error' | 'warn' | 'info' | 'debug'
}

export const UNAVAILABLE_SETTINGS: ReadonlySet<keyof Settings> = new Set([
  'notificationsEnabled',
  'minimizeToTray',
  'startAtLogin',
  'defaultReconnect',
  'defaultBindAddress',
  'logVerbosity',
])

export interface TunnelInput {
  id: string
  displayName: string
  environment: string
  tags: string[]
  local: Endpoint
  remote: Endpoint
  authProfileRef: string
  provider: ProviderConfig
  reconnect?: ReconnectPolicy
}

export interface AwsProfileOption {
  name: string
  region?: string
}

export interface AwsRegionOption {
  code: string
  label: string
}

export interface SsmTargetOption {
  instanceId: string
  name?: string
  platform?: string
}

export interface SshHostOption {
  host: string
  alias?: string
  user?: string
}

export interface PortAvailability {
  port: number
  available: boolean
  reason?: string
}

export interface ProviderDescriptor {
  kind: ProviderKind
  label: string
  supported: boolean
}

/** A typed, actionable error every adapter call can reject with. Never
 * carries secrets — only safe summaries/technical detail. */
export class BackendError extends Error {
  readonly summary: string
  readonly technical: string
  readonly tunnelId?: string
  readonly providerKind?: ProviderKind
  readonly retryable: boolean
  readonly nextAction?: string

  constructor(init: {
    summary: string
    technical: string
    tunnelId?: string
    providerKind?: ProviderKind
    retryable?: boolean
    nextAction?: string
  }) {
    super(init.summary)
    this.name = 'BackendError'
    this.summary = init.summary
    this.technical = init.technical
    this.tunnelId = init.tunnelId
    this.providerKind = init.providerKind
    this.retryable = init.retryable ?? false
    this.nextAction = init.nextAction
  }
}
