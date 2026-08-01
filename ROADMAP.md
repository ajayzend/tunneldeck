# Roadmap

TunnelDeck is built core-first: a reliable, provider-agnostic reconnect
engine before UI polish, and a real headless client (`tdctl`) before the
desktop app, so no phase hides an unreliable engine behind a nice window.
Work is picked from the earliest incomplete phase unless there's a good
reason not to.

Status legend: ✅ done · 🚧 partial · ⬜ not started

## Phase 0 — Foundation

- ✅ Go, Wails, React, and TypeScript toolchains initialized
- ✅ Domain types, provider contracts, event schema, failure taxonomy,
  configuration schema v1 (`internal/domain`, `internal/config`)
- ✅ Formatting, linting, and tests wired for both Go and the frontend
  (`make check`, `make ui-check`)
- ✅ License, security policy, contribution guide, code of conduct (this
  set of documents)
- ✅ CI (GitHub Actions) running the Go and frontend gates, plus the
  Playwright critical-flow test, on every push/PR to `main`
  (`.github/workflows/ci.yml`)

## Phase 1 — Reliable core

- ✅ Process runner, supervisor, lifecycle state machine
  (`internal/platform/process`, `internal/supervisor`)
- ✅ Reconnect backoff (exponential + jitter, stable-period reset),
  cancellation, structured events, secret redaction
- ✅ Fake-provider/fake-clock tests covering the full reconnect matrix (see
  [CONTRIBUTING.md](CONTRIBUTING.md#testing-requirements))
- ✅ Minimal headless harness (`tdctl`) before the desktop UI existed
- 🚧 Port validation — config-time uniqueness is enforced; a live
  "is this port actually free right now" check exists only in the
  frontend's mock adapter (see
  [docs/BACKEND_CONTRACTS.md](docs/BACKEND_CONTRACTS.md#6-local-port-availability-check))
- **By design, not planned**: TCP health-probing the forwarded port. A
  half-open probe forwards through to the real remote service as an
  aborted handshake — readiness/health come only from the provider's own
  signal (process stdout, exit code) plus a grace-period fallback. See
  `providers/awsssm/session.go`.

## Phase 2 — First providers

- ✅ AWS SSM provider (direct + remote-host port forwarding)
- ✅ Dependency diagnostics (`aws`, `session-manager-plugin` on `PATH`)
- ✅ Authentication status, device-code login flow, WSL-aware browser
  launch, and the Idaptive SSO warm-up fix
- 🚧 SSH as a generic baseline provider — the frontend has a full
  provider-neutral schema for it (renders in the Add-tunnel form, works
  end-to-end against the mock backend) but there's no real Go
  implementation yet
- ⬜ AWS profile/region/SSM-target discovery (currently: type them in by
  hand) — see
  [docs/BACKEND_CONTRACTS.md](docs/BACKEND_CONTRACTS.md#4-providertarget-discovery)
- ⬜ PostgreSQL/MySQL/MongoDB/Redis presets (pre-filled remote port +
  health-check hints) — deliberately scoped as presets/UI sugar on top of
  existing providers, not new provider types

## Phase 3 — Desktop MVP

- ✅ Tunnel dashboard (search, filter, bulk actions), create/edit flow,
  start/stop/reconnect, tunnel detail panel
- ✅ Bounded event log (500-entry cap), diagnostics screen, authentication
  prompts (banner + modal)
- ✅ Full keyboard access (see the README's
  [Keyboard shortcuts](README.md#using-the-app) section) and accessibility
  coverage (axe-checked components)
- 🚧 Settings — theme is real and persisted; most other settings
  (notifications, tray, autostart, reconnect/bind-address defaults) are
  visibly present but backend-unsupported today — see
  [docs/BACKEND_CONTRACTS.md](docs/BACKEND_CONTRACTS.md#9-settings-beyond-theme)
- ⬜ System tray operation and OS notifications

## Phase 4 — Public beta

- 🚧 Documentation — README, CONTRIBUTING, this roadmap, and
  BACKEND_CONTRACTS.md exist; a project website/demo GIF/screenshots do
  not yet
- ⬜ Import/export of tunnel configuration (beyond hand-editing
  `config.yaml`)
- ⬜ Tunnel groups (tags exist today as a lighter-weight substitute — see
  the dashboard's tag filter)
- ⬜ Auto-port selection when a configured local port is taken
- ⬜ Platform installers (signed `.dmg`/`.msi`/`.deb`, notarization on
  macOS), checksums, and an SBOM for releases
- ⬜ Tagged releases — everything today tracks `main`

## Phase 5 — Extensibility

- ⬜ Kubernetes port-forward provider (frontend schema exists as a stub;
  no real Go implementation)
- ⬜ Safe, sandboxed custom-command providers
- ⬜ An out-of-process provider protocol, so third parties can add
  providers without forking this repo
- 🚧 Multiple clients sharing one core — `tdctl` (headless CLI) and
  `tunneldeck` (desktop) already share `internal/bootstrap` today; a
  background daemon or TUI client would follow the same pattern if ever
  justified

## Deliberately deferred until justified

These are things we've considered and decided _not_ to build yet, not
things we forgot:

- A native reimplementation of the AWS Session Manager transport (the
  `session-manager-plugin` binary dependency is a deliberate, supported
  choice — reimplementing it is a large undertaking with little upside
  today)
- A credential vault (TunnelDeck deliberately defers to your existing AWS
  CLI credential chain rather than managing secrets itself)
- A cloud-hosted control plane
- Arbitrary in-process plugins (an out-of-process protocol, if built, is
  the safer path — see Phase 5)
- Multi-user collaboration features
- A background daemon, before real ownership/locking semantics (what
  happens if two clients try to manage the same tunnel) are designed and
  proven

## How to influence this roadmap

Open an issue with the feature request template, or comment on an existing
one if the idea's already listed above. See
[CONTRIBUTING.md](CONTRIBUTING.md) for how the review process works.
