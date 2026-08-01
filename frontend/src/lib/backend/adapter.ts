import type {
  AwsProfileOption,
  AwsRegionOption,
  DiagnosticsReport,
  PortAvailability,
  ProviderDescriptor,
  Settings,
  SshHostOption,
  SsmTargetOption,
  TunnelEvent,
  TunnelInput,
  TunnelSnapshot,
} from './types'

/**
 * The single typed surface every feature talks to. `wailsAdapter` and
 * `mockAdapter` are the only two implementations; `index.ts` picks one
 * based on whether the Wails runtime is present. Nothing else in the app
 * may import generated Wails bindings.
 */
export interface BackendAdapter {
  listTunnels(): Promise<TunnelSnapshot[]>
  startTunnel(id: string): Promise<void>
  stopTunnel(id: string): Promise<void>
  /** Real adapter composes stop()+start(); see docs/BACKEND_CONTRACTS.md
   * for a proposed atomic "skip backoff, retry now" RPC. */
  reconnectTunnel(id: string): Promise<void>
  addTunnel(input: TunnelInput): Promise<void>
  updateTunnel(input: TunnelInput): Promise<void>
  removeTunnel(id: string): Promise<void>

  getDiagnostics(): Promise<DiagnosticsReport>
  getConfigPath(): Promise<string>

  subscribeToEvents(handler: (event: TunnelEvent) => void): () => void

  /** Real adapter answers this truthfully today (only "awsssm" is
   * `supported: true`) without needing new backend work. */
  listProviders(): Promise<ProviderDescriptor[]>

  /** Mock-only — no backend support yet. Real adapter rejects with a
   * BackendError explaining the gap. */
  discoverAwsProfiles(): Promise<AwsProfileOption[]>
  discoverAwsRegions(): Promise<AwsRegionOption[]>
  discoverSsmTargets(profile: string, region: string): Promise<SsmTargetOption[]>
  discoverSshHosts(): Promise<SshHostOption[]>
  checkPortAvailability(port: number): Promise<PortAvailability>

  /** Theme persists for real (localStorage) in both adapters; the rest of
   * Settings is explicitly mock-backed — see types.ts's
   * UNAVAILABLE_SETTINGS and docs/BACKEND_CONTRACTS.md. */
  getSettings(): Promise<Settings>
  updateSettings(patch: Partial<Settings>): Promise<Settings>
}
