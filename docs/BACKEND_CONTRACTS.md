# Backend contracts: real vs. mocked

The frontend talks to the backend through one interface,
`frontend/src/lib/backend/adapter.ts` (`BackendAdapter`). Two implementations
satisfy it:

- `wailsAdapter.ts` — wraps the real Wails bindings generated from `app.go`.
  Nothing in it is fabricated: every method either calls a real bound Go
  method, composes real methods (`reconnectTunnel`), or explicitly rejects
  with a `BackendError` pointing back to this document
  (`NOT_YET_IMPLEMENTED(...)`) when no backend support exists at all.
- `mockAdapter.ts` — a full in-memory simulation used automatically when no
  Wails runtime is present (browser dev, Vitest, Playwright). It implements
  every capability, including the ones the real backend doesn't have yet, so
  the UI and its tests can exercise the complete provider-neutral experience
  ahead of the backend work landing.

`frontend/src/lib/backend/index.ts` picks between them at runtime based on
whether `window.go` (the Wails bridge) is present — nothing in feature code
ever imports an adapter directly.

## What's real today

| Capability                         | Go entry point                                                                                           | Notes                                                                                                                                                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List tunnels                       | `App.ListTunnels` → `Service.List` → `Supervisor.Snapshots`                                              |                                                                                                                                                                                                               |
| Start tunnel                       | `App.StartTunnel` → `Service.Start`                                                                      |                                                                                                                                                                                                               |
| Stop tunnel                        | `App.StopTunnel` → `Service.Stop`                                                                        |                                                                                                                                                                                                               |
| Add tunnel                         | `App.AddTunnel` → `Service.AddTunnel`                                                                    | AWS SSM only — see below                                                                                                                                                                                      |
| Update tunnel                      | `App.UpdateTunnel` → `Service.UpdateTunnel`                                                              |                                                                                                                                                                                                               |
| Remove tunnel                      | `App.RemoveTunnel` → `Service.RemoveTunnel`                                                              | Stops the tunnel first if running                                                                                                                                                                             |
| Diagnostics                        | `App.GetDiagnostics` → `Service.Diagnostics` → `diag.Run()`                                              | Binary/env checks only, see gap below                                                                                                                                                                         |
| Config path                        | `App.GetConfigPath`                                                                                      |                                                                                                                                                                                                               |
| Live tunnel events                 | Wails event `tunnel:event`, emitted from `App.forwardEvents`                                             |                                                                                                                                                                                                               |
| Reconnect                          | **Composed**, not a backend method: `wailsAdapter.reconnectTunnel` calls `StopTunnel` then `StartTunnel` | Correct today because the supervisor treats a fresh `Start` after `Stop` as a normal (re)connect. An atomic "skip backoff, retry now" RPC (see below) would be a nicer UX but isn't required for correctness. |
| Theme + default filters (Settings) | Frontend-only, `localStorage` (`localSettings.ts`)                                                       | No backend involvement needed — this is genuinely client-side preference, not documented as a gap.                                                                                                            |

## Gaps: mock-only, real backend work still needed

Each row is what the mock adapter simulates today and what a real
implementation would need.

### 1. Atomic reconnect RPC

- **Current**: `stop()` + `start()` composed client-side.
- **Proposed**: `Service.Reconnect(id string) error` → new supervisor method
  that cancels the current backoff timer and immediately attempts a fresh
  connection, without flipping `desiredOn` off in between (so a UI observer
  never sees a flicker through `stopped`).
- **Why it's worth doing**: today's composed version briefly shows
  `stopping`/`stopped` before `starting` again, which is visually noisy and
  makes "reconnect" indistinguishable from "stop then start" in the event
  log.

### 2. `degraded` tunnel state

- **Current**: `domain.TunnelState` has no `degraded` value. The frontend's
  `TunnelState` type includes it (per the product spec, so the UI and its
  tests are ready), but the real adapter can never produce it — only the
  mock adapter does, for demonstration.
- **Proposed**: add `domain.StateDegraded` for "process is running and the
  port is bound, but the last health check failed or timed out" — distinct
  from `connected` (healthy) and `reconnecting` (actively retrying a dead
  connection).

### 3. Health-check results separate from lifecycle state

- **Current**: not modeled in Go at all. `TunnelSnapshot.health` is always
  `undefined` from the real adapter.
- **Proposed**: `Service.HealthCheck(id string) (HealthCheckResult, error)`
  and/or a periodic supervisor-driven health event, returning e.g.
  `{lastCheckedAt, ok, latencyMs, detail}`. Backing this with a real check
  means something beyond "is the child process alive and is the port bound"
  — e.g. an actual connect-and-read probe through the tunnel — which is real
  design work, not a trivial add.

### 4. Provider/target discovery

- **Current**: `discoverAwsProfiles`, `discoverAwsRegions`,
  `discoverSsmTargets`, `discoverSshHosts` all reject with
  `NOT_YET_IMPLEMENTED` from the real adapter. The Add-tunnel form falls back
  to plain text entry against the real backend; the mock adapter returns
  canned lists so the "typeahead/picker" UX can be built and tested now.
- **Proposed**:
  - `Service.DiscoverAwsProfiles() ([]string, error)` — parse
    `~/.aws/config`/`~/.aws/credentials` profile names.
  - `Service.DiscoverAwsRegions() ([]string, error)` — static list is
    probably fine (AWS's published region list), no API call needed.
  - `Service.DiscoverSsmTargets(profile, region string) ([]SsmTarget, error)`
    — call SSM `DescribeInstanceInformation` via the AWS SDK, filtered to
    `PingStatus: Online`.
  - `Service.DiscoverSshHosts() ([]string, error)` — parse `~/.ssh/config`
    `Host` entries.

  This is real, meaningful follow-up work — not a trivial add — since it
  means bringing in the AWS SDK's SSM client (or shelling out to `aws ssm
describe-instance-information`) and SSH config parsing.

### 5. SSH / Kubernetes providers

- **Current**: `internal/application/service.go` only registers an `awsssm`
  provider. `wailsAdapter.toInput` explicitly rejects non-`awsssm` submissions
  with a `BackendError` pointing here, rather than silently sending
  something the backend can't handle.
- **Frontend readiness**: `features/providers/registry.ts` already has full
  field schemas for `ssh` and `k8s` (`backedByRealServer: false`), so the
  Add-tunnel form lists all three providers today — SSH/K8s render with a
  "preview only" note and work end-to-end against the mock adapter, but are
  rejected by the real one. No frontend redesign will be needed when these
  land.
- **Proposed**: implement `providers/ssh` and `providers/k8s` packages behind
  the existing `domain.Provider` interface (same shape `providers/awsssm`
  already uses), then register them in `internal/bootstrap/bootstrap.go`.

### 6. Local port availability check

- **Current**: `checkPortAvailability` rejects with `NOT_YET_IMPLEMENTED`
  from the real adapter; the Add-tunnel form's local-port field fails open
  (no warning shown) rather than blocking on an unsupported check. The mock
  adapter simulates a few "already in use" ports for demonstration.
- **Proposed**: `Service.CheckPort(port int) (PortAvailability, error)` — a
  cheap `net.Listen("tcp", fmt.Sprintf(":%d", port))` probe (bind-and-close).
  This is genuinely a good first follow-up: small, self-contained, no new
  dependency.

### 7. Diagnostics: port conflicts

- **Current**: `getDiagnostics().portConflicts` is hardcoded to `[]` from the
  real adapter (`diag.Run()` doesn't check this yet); the mock adapter
  returns a sample conflict for demonstration.
- **Proposed**: extend `diag.Report`/`diag.Run()` to cross-reference each
  configured tunnel's local port against ports already bound on the host
  (reusing whatever probe #6 introduces), surfacing `{tunnelId, port,
conflictingProcess}` entries.

### 8. Structured backend errors

- **Current**: Go's `domain.Error.Error()` formats as `"op: class: message"`
  and Wails serializes a rejected Go `error` as a plain string. The frontend
  (`wailsAdapter.ts`'s `toBackendError`/`CLASS_HINTS`/`humanizeSummary`) does
  best-effort text parsing to recover `retryable`/`nextAction`/a clean
  summary — explicitly documented in-code as fragile.
- **Proposed**: have Wails-bound methods return a structured error type
  (e.g. marshal `domain.Error` to JSON with `{op, class, message}` fields, or
  use Wails' typed-error support if the version in use has it) instead of a
  formatted string, so the frontend can classify failures without string
  matching.

### 9. Settings beyond theme

- **Current**: `getSettings`/`updateSettings` are entirely frontend-side
  (`localSettings.ts`, `localStorage`) for **all** fields today, including
  theme. The Settings screen additionally renders notifications,
  minimize-to-tray, start-at-login, default reconnect policy, default bind
  address, and log verbosity — all mock-backed and visibly marked
  unavailable/preview in the UI, since they require either Wails runtime
  APIs the app doesn't call yet (tray, window state, OS autostart) or a
  config-schema change for global defaults that doesn't exist in
  `internal/config` today.
- **Proposed**, split by what each needs:
  - Notifications, minimize-to-tray, start-at-login: Wails runtime calls
    (`runtime.WindowSetAlwaysOnTop`-style APIs, a tray icon, OS autostart
    registration) — no config schema change needed, but real desktop-integration
    work.
  - Default reconnect policy, default bind address, log verbosity: a new
    top-level `defaults:` section in `config.yaml`'s schema
    (`internal/config/config.go`), plus `Service`/`App` methods to read and
    write it.

## Summary table

| Gap                                     | Effort to close                           | Mock-only today                |
| --------------------------------------- | ----------------------------------------- | ------------------------------ |
| Atomic reconnect RPC                    | Small (supervisor method)                 | Yes                            |
| `degraded` state                        | Small (new enum value + supervisor logic) | Yes                            |
| Health checks                           | Medium (real probe design)                | Yes                            |
| Provider/target discovery               | Medium (AWS SDK / SSH config parsing)     | Yes                            |
| SSH / K8s providers                     | Large (new provider packages)             | Yes                            |
| Port availability check                 | Small (`net.Listen` probe)                | Yes                            |
| Diagnostics port conflicts              | Small (reuses #6)                         | Yes                            |
| Structured errors                       | Medium (Wails error marshaling change)    | N/A — parsing workaround today |
| Settings (tray/autostart/notifications) | Medium (Wails runtime APIs)               | Yes                            |
| Settings (reconnect/bind/log defaults)  | Small (config schema + methods)           | Yes                            |
