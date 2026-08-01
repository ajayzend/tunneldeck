# TunnelDeck

[![CI](https://github.com/ajayzend/tunneldeck/actions/workflows/ci.yml/badge.svg)](https://github.com/ajayzend/tunneldeck/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Contributions welcome](https://img.shields.io/badge/contributions-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Code of Conduct](https://img.shields.io/badge/Code%20of%20Conduct-Contributor%20Covenant-blueviolet)](CODE_OF_CONDUCT.md)

**A desktop app that keeps your AWS SSM port-forward tunnels alive.** Point
it at your database/service tunnels once, and it reconnects them
automatically when they drop or idle-timeout — no more re-running `aws ssm
start-session` by hand every time a connection dies.

It ships two ways to use the same engine:

- 🖥️ **`tunneldeck`** — a desktop app (this is what most people want)
- ⌨️ **`tdctl`** — a headless CLI, for servers/scripts/CI

Both are built on one provider-neutral Go core, so they never behave
differently from each other.

## Table of contents

- [What problem does this solve?](#what-problem-does-this-solve)
- [Prerequisites](#prerequisites)
- [Get started — desktop app](#get-started--desktop-app)
- [Configure your tunnels](#configure-your-tunnels)
- [Using the app](#using-the-app)
- [Troubleshooting](#troubleshooting)
- [Command-line usage (`tdctl`)](#command-line-usage-tdctl)
- [Running on Windows (via WSL)](#running-on-windows-via-wsl)
- [For contributors](#for-contributors)
- [Roadmap](#roadmap)
- [License](#license)

## What problem does this solve?

If you connect to internal databases/services through an AWS SSM
port-forwarding session (`aws ssm start-session ... --document-name
AWS-StartPortForwardingSessionToRemoteHost`), you've hit this: the session
silently dies after some idle time or a network blip, and every dead
connection means alt-tabbing to a terminal, finding the right `aws` command,
and re-running it — for every tunnel, every time.

TunnelDeck runs a supervisor for each configured tunnel that:

- **Detects** a dropped or idle-timed-out session automatically
- **Reconnects** with exponential backoff + jitter (so it doesn't hammer AWS)
- **Resets** the backoff back to fast retries once a connection has held
  stable for a while
- **Fixes** a specific SSO quirk: if your org uses Idaptive/CyberArk as an
  identity provider, `aws sso login` 404s when run from WSL, because AWS's
  access portal does an SP-initiated SAML redirect that Idaptive only
  accepts as IdP-initiated. TunnelDeck warms an IdP-initiated session first
  so the login actually completes.

On top of that, the desktop app gives you a real control panel: search and
filter your tunnels, see live status for each one, get a clear "sign in
again" prompt instead of a silent failure, and a diagnostics screen when
something's wrong.

## Prerequisites

Install these before doing anything else. Pick your OS below.

<details>
<summary><strong>macOS</strong></summary>

```bash
brew install go node awscli
```

Then install the SSM Session Manager plugin (AWS doesn't ship it via
Homebrew) — follow
[AWS's official instructions for macOS](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html),
or:

```bash
curl "https://s3.amazonaws.com/session-manager-downloads/plugin/latest/mac/sessionmanager-bundle.zip" -o "sessionmanager-bundle.zip"
unzip sessionmanager-bundle.zip
sudo ./sessionmanager-bundle/install -i /usr/local/sessionmanagerplugin -b /usr/local/bin/session-manager-plugin
```

</details>

<details>
<summary><strong>Linux / WSL (Ubuntu/Debian)</strong></summary>

```bash
sudo apt update
sudo apt install -y golang-go nodejs npm
```

(If your distro's `golang-go` package is older than 1.25, install Go
directly from [go.dev/dl](https://go.dev/dl/) instead.)

Then install the AWS CLI v2 and Session Manager plugin — follow
[AWS's official Linux instructions](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html).

If you're on WSL specifically, also see
[Running on Windows (via WSL)](#running-on-windows-via-wsl) for two extra
WSL-only steps (a Linux webview package, and enabling a display).

</details>

Once Go and Node are installed, everyone needs:

```bash
go install github.com/wailsapp/wails/v2/cmd/wails@latest
```

Then make sure Go's install directory is on your shell's `PATH` — this is
the single most common setup mistake (see
[Troubleshooting](#wails-command-not-found-or-make-ui-dev-does-nothing)):

```bash
echo 'export PATH="$(go env GOPATH)/bin:$PATH"' >> ~/.zshrc   # or ~/.bashrc
source ~/.zshrc                                                 # or open a new terminal
```

Check everything is really on `PATH` before moving on:

```bash
go version && node --version && aws --version && wails version
```

If any of those four commands fails, fix it now — everything below assumes
they all work.

Finally, you need an AWS SSO profile already configured for each thing
you'll tunnel to (`~/.aws/config`) — e.g. via `aws configure sso`. TunnelDeck
authenticates using your existing AWS CLI profiles; it doesn't manage AWS
credentials itself.

## Get started — desktop app

```bash
git clone https://github.com/ajayzend/tunneldeck.git
cd tunneldeck

make ui-deps                        # install frontend dependencies (first time only)
cp config.example.yaml config.yaml  # your real config — never commit this file
$EDITOR config.yaml                 # add your tunnels — see "Configure your tunnels" below

make ui-dev                         # opens the app, hot-reloads on code changes
```

That's it — the app window opens, loads your tunnels from `config.yaml`,
and you can start toggling them on. Leave `make ui-dev` running in a
terminal; close the terminal (or `Ctrl+C`) to stop the app.

Prefer a normal double-clickable app instead of dev mode?

```bash
make ui-build                # packages build/bin/tunneldeck.app
open build/bin/tunneldeck.app  # macOS; on Linux, run the binary directly
```

## Configure your tunnels

Everything lives in one YAML file, `config.yaml` (start from
`config.example.yaml`, which has a full worked example with comments).
**Never commit `config.yaml`** — it's already in `.gitignore` since it
holds your real profiles/hosts/instance IDs.

Here's the minimum for one tunnel:

```yaml
schemaVersion: 1

tunnels:
  - id: my-db # required, unique, no spaces
    displayName: "My Database" # optional — shown in the UI instead of id
    environment: dev # required: dev | stage | prod
    authProfileRef: my-aws-profile # required — must exist in ~/.aws/config
    local:
      port: 15432 # required — the port you'll connect to on localhost
    remote:
      host: my-db.internal # required — reachable from the target instance
      port: 5432 # required
    provider: awsssm
    awsssm:
      profile: my-aws-profile # required — same as authProfileRef, usually
      region: us-east-1 # required
      target: mi-0123456789abcdef0 # required — the EC2/managed-instance ID
```

Add as many `tunnels:` entries as you need. Once TunnelDeck is running, you
can also add/edit/delete tunnels directly from the desktop app (`N` to add)
— it validates and writes back to `config.yaml` for you, with a `.bak`
backup of the previous version.

<details>
<summary>Full schema, every field, and defaults</summary>

```yaml
schemaVersion: 1 # required, must be 1

awsAuth: # optional — only needed for the Idaptive SSO fix
  idpUrl: string # your Idaptive IdP-initiated app-click URL
  browser: string # command to open idpUrl (e.g. "open", "wslview", "xdg-open")
  warmSeconds: int # wait after opening idpUrl before `aws sso login` (default 7)

tunnels: # required (may be an empty list)
  - id: string # required, unique
    displayName: string # optional, defaults to id
    environment: dev|stage|prod # required
    tags: [string] # optional — shown as filterable chips in the UI
    authProfileRef: string # required — the AWS profile name to authenticate
    local:
      host: string # optional, defaults to 127.0.0.1
      port: int # required, 1-65535, unique across tunnels
    remote:
      host: string # required — remote host reachable from the target
      port: int # required, 1-65535
    provider: awsssm # required; awsssm is the only provider today
    awsssm:
      profile: string # required — AWS CLI profile for the SSM session
      region: string # required
      target: string # required — EC2/managed-instance ID
      documentName: string # optional, defaults to AWS-StartPortForwardingSessionToRemoteHost
    reconnect: # optional; omit to use the defaults below
      baseDelayMs: int # default 1000
      maxDelayMs: int # default 30000
      stableResetMs: int # default 30000
      readyGraceMs: int # default 3000
```

Unknown fields are rejected — a typo fails fast at load time instead of
silently doing nothing. Also validated: `environment` must be
`dev`/`stage`/`prod`, ports must be in range, no two tunnels may share an
`id` or a `local.port`.

</details>

## Using the app

A quick tour of what you'll see:

**The dashboard** — one row per tunnel, each showing its state, uptime,
restart count, and any error. Use the search box (`/`) or the
environment/provider/tag filter chips to narrow the list; select multiple
rows to bulk start/stop.

**Tunnel states** — always shown as color + text + an icon (never color
alone):

| State            | Meaning                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `stopped`        | Not running — toggle it on to connect                                                       |
| `starting`       | Launching the SSM session                                                                   |
| `authenticating` | Waiting on you to complete AWS SSO sign-in                                                  |
| `connected`      | Healthy and forwarding traffic                                                              |
| `reconnecting`   | Detected a drop, retrying automatically                                                     |
| `degraded`       | Running but something looks off (reserved for future use — see [Limitations](#limitations)) |
| `failed`         | Gave up — check the error text on the row, or open Diagnostics                              |
| `stopping`       | Shutting down cleanly                                                                       |

**Signing in** — if a tunnel's profile needs SSO sign-in, you'll get either
a small banner (if it happened in the background) or a dialog (if you just
clicked start) with a clickable link and/or a device code to enter. This is
also what you'll see on WSL, where AWS SSO uses a device-code flow instead
of an automatic browser redirect.

**Diagnostics** (`D`) — checks whether `aws` and `session-manager-plugin`
are actually on `PATH`, shows your config file's location, and gives you a
copyable (secrets-redacted) report to paste when asking for help.

**Keyboard shortcuts** — press `?` anytime for the full list:

| Key     | Action                        |
| ------- | ----------------------------- |
| `/`     | Focus search                  |
| `Enter` | Open the selected tunnel      |
| `S`     | Start the selected tunnel     |
| `X`     | Stop the selected tunnel      |
| `R`     | Reconnect the selected tunnel |
| `N`     | Create a new tunnel           |
| `D`     | Open diagnostics              |
| `Esc`   | Close the current dialog      |

(Shortcuts are disabled while you're typing in a text field, except `Esc`.)

## Troubleshooting

#### Wails command not found, or make ui-dev does nothing

`go install` put the `wails` binary in `$(go env GOPATH)/bin`, but that
folder isn't on your shell's `PATH`. Fix:

```bash
echo 'export PATH="$(go env GOPATH)/bin:$PATH"' >> ~/.zshrc   # or ~/.bashrc
source ~/.zshrc   # or just open a new terminal
```

Confirm with `which wails` — it should print a path, not "not found."

#### `env: node: No such file or directory` during a build

Same root cause as above, but for Node — usually because Node was installed
via `nvm` and your current shell (or the one `wails`/`make` spawned) hasn't
loaded it. Run `node --version` first; if that fails too, `nvm use --lts`
(or open a fresh terminal) before re-running `make ui-dev`/`make ui-build`.

#### The app opens but a tunnel immediately shows `failed`

Open **Diagnostics** (`D`) first — 9 times out of 10 this is `aws` or
`session-manager-plugin` missing from `PATH`, which it will tell you
directly. Otherwise, click the tunnel row to see the specific error text,
which almost always says exactly what's wrong (bad profile name, wrong
region, instance not found, etc.).

#### A tunnel keeps asking me to sign in and it never sticks

Your AWS SSO session most likely expired mid-use — this is expected and
not a bug; just complete the sign-in prompt when it appears. If it's
happening constantly (every minute or so), double-check `authProfileRef`
in `config.yaml` actually matches a real profile in `~/.aws/config`.

#### `aws sso login` / the sign-in page 404s

This is exactly the Idaptive SP-initiated/IdP-initiated mismatch TunnelDeck
works around — but only if you've configured the `awsAuth` block. Add it to
`config.yaml` (see [Configure your tunnels](#configure-your-tunnels)) with
your organization's Idaptive IdP-initiated app-click URL. If you don't use
Idaptive as your identity provider, this doesn't apply to you.

#### "Address already in use" / a tunnel won't bind its local port

Something else on your machine is already using that `local.port`. Either
stop that process, or edit the tunnel and pick a different local port.

#### The window doesn't render on WSL

See [Running on Windows (via WSL)](#running-on-windows-via-wsl) — you need
a display available (WSLg on Windows 11 handles this automatically), and
the `libwebkit2gtk-4.1-dev` package installed inside the WSL distro.

#### Still stuck?

Open Diagnostics (`D`), copy the report, and include it (plus the exact
error text from the tunnel row) when asking for help — the report has
secrets redacted so it's safe to share.

## Command-line usage (`tdctl`)

`tdctl` is the same engine with no window — useful on a server, in a
script, or just to sanity-check your config before touching the UI.

```bash
make build                        # builds bin/tdctl
make run CONFIG=config.yaml       # starts every tunnel in the config, runs until Ctrl+C
```

Press `Ctrl+C` to shut down; every tunnel process is torn down cleanly
before it exits.

To start only specific tunnels instead of all of them:

```bash
bin/tdctl -config config.yaml my-db some-other-tunnel
```

Full usage:

```
tdctl -config <path> [-all] [tunnel-id ...]

  -config string   path to the config YAML (required)
  -all             start every tunnel in the config
```

With no tunnel IDs and no `-all`, `tdctl` starts every tunnel (same as
`-all`). Event output is one line per event:

```
[15:04:05.000] <tunnel-id>              <severity> <message> (attempt N, retry in Xs)
```

## Running on Windows (via WSL)

TunnelDeck doesn't build on **native** Windows yet (see
[Limitations](#limitations)) — but it's fully expected to run inside
**WSL**, which is Linux underneath and the environment this project's
Idaptive SSO fix was written for in the first place. Everything below runs
_inside_ your WSL distro (e.g. `wsl.exe` → Ubuntu), not in PowerShell.

1. **Go, AWS CLI v2, `session-manager-plugin`** must all be installed
   _inside_ the WSL distro, not just on the Windows side — a Windows-side
   install of the AWS CLI is invisible to the Linux processes TunnelDeck
   spawns.
2. **Desktop app only** — install the Linux webview dependency and a URL
   opener:
   ```bash
   sudo apt update && sudo apt install -y libwebkit2gtk-4.1-dev wslu
   ```
   `wslu` provides `wslview`, which opens a URL in your Windows-side default
   browser from inside WSL — set it as `awsAuth.browser` in `config.yaml`:
   ```yaml
   awsAuth:
     browser: "wslview"
   ```
3. **A display is required for the desktop app.** On Windows 11 (or Windows
   10 21H2+ with `wsl --update`), WSLg provides this automatically — no
   extra setup. Confirm it's active with `echo $WAYLAND_DISPLAY` or
   `echo $DISPLAY` inside WSL; both empty means WSLg isn't available and
   the app window won't render (`tdctl` is unaffected — it's headless).

`tdctl` has no display dependency and is the simplest path to verify
everything works before touching the desktop app.

## For contributors

Everything below is for people modifying TunnelDeck itself, not just using
it. Contributions are welcome — see
**[CONTRIBUTING.md](CONTRIBUTING.md)** for coding standards, testing
requirements, and the PR process; see
**[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)** for community expectations;
and see **[SECURITY.md](SECURITY.md)** if you're reporting a vulnerability
(please don't file those as public issues).

### Architecture

```
main.go, app.go, dto.go       desktop app entry point (Wails-bound App struct + frontend DTOs)
frontend/                     React + TypeScript + Tailwind desktop UI (see below)
cmd/tdctl/                    headless CLI harness
internal/bootstrap/           wires supervisor + providers + Service identically for both clients
internal/domain/               lifecycle states, failure classes, events, typed errors
internal/supervisor/          reconnect state machine, backoff policy
internal/application/         thin service surface (List/Start/Stop/Add/Update/Remove/Events)
internal/config/               versioned YAML load/save + strict validation + path resolution
internal/platform/process/    process-group spawn, bounded output, graceful/forced kill
internal/platform/clock/      injectable clock (real + fake, for deterministic tests)
internal/platform/diag/       dependency diagnostics (aws CLI, session-manager-plugin on PATH)
providers/awsssm/             AWS SSM session + Idaptive SSO auth strategy
docs/BACKEND_CONTRACTS.md      what's real vs. mock-only in the frontend's backend adapter, and
                               proposed Go signatures for every gap
```

Dependencies point inward: `domain` and `supervisor` know nothing about
Wails, React, AWS SDK types, or concrete providers — providers implement
`domain.Provider`/`domain.Session`, and the supervisor is the only thing
that owns retry policy and lifecycle state. See
`.claude/skills/tunneldeck-development/references/` for the fuller
architecture, quality, and roadmap references this project follows.

**Never TCP-probe the local forwarded port.** A half-open probe forwards
through to the remote database as an aborted connection handshake; enough
of them trip the database's `max_connect_errors` and block the host
entirely. Readiness/health come only from the provider's own signal (SSM
plugin stdout) plus a grace-period fallback — preserve this in any change
to health-check logic (`providers/awsssm/session.go`).

#### Frontend structure

```
frontend/src/
  app/              shell wiring: routes, keyboard shortcuts, realtime sync, error boundary
  features/         one folder per product area — tunnels, providers, authentication,
                    diagnostics, events, settings
  lib/backend/      the ONLY thing feature code imports for backend access:
                    typed contracts (types.ts), the BackendAdapter interface, a real
                    adapter (wraps the generated Wails bindings) and a full mock adapter
                    (auto-selected when no Wails runtime is present — browser dev, Vitest,
                    Playwright all use it)
  lib/validation/   Zod schemas for form input
  lib/formatting/   duration formatting, secret redaction
  stores/           Zustand — scoped to genuinely shared state only (tunnels, events,
                    auth prompts, settings); form/local UI state stays component state
  components/       design-system primitives (ui/, layout/, feedback/)
  styles/tokens.css  design tokens (color, spacing, radius, shadow, motion), light/dark
  test/              Vitest setup, shared fixtures, render helpers, the axe a11y suite
tests-e2e/          Playwright critical-flow specs (run against the mock adapter)
```

### Development

All commands below are also available via the `Makefile` — see
[Makefile commands](#makefile-commands).

```bash
go build ./...                  # compile everything
go vet ./...                    # static analysis
gofmt -l .                      # list any unformatted files (should be empty)
gofmt -w .                      # format in place
go test ./...                   # unit tests
go test -race -count=1 ./...    # unit tests with the race detector (recommended)
```

Tests use fakes for processes (`internal/platform/process/processtest`) and
the clock (`internal/platform/clock/clocktest`) — no real `aws` binary or
real sleeps are needed to exercise reconnect/backoff/auth logic.

For frontend changes, `make ui-typecheck` gives fast TypeScript feedback
without a full Wails build (it needs `frontend/wailsjs`, generated by
`make ui-build`/`make ui-dev`, to already exist at least once).

#### Frontend development

```bash
make ui-deps          # npm install
make ui-typecheck      # tsc --noEmit
make ui-lint           # ESLint (typescript-eslint, jsx-a11y, react-hooks)
make ui-format         # Prettier, in place
make ui-format-check   # Prettier, check only
make ui-test           # Vitest + Testing Library + jsx-a11y/axe (unit + component + a11y)
make ui-test-watch     # Vitest watch mode
make ui-e2e            # Playwright critical-flow tests (see below)
make ui-check          # typecheck + lint + format-check + test — the frontend's local CI gate
```

Unit/component tests run against the **mock adapter** (`lib/backend/mockAdapter.ts`)
— no Wails runtime, no real AWS calls, no real `config.yaml` involved. The
same mock adapter is what backs `npm run dev` when opened in a plain browser
(no `window.go` present), so the UI is fully explorable without a compiled
Wails binary.

`make ui-e2e` runs Playwright against `vite preview` (also on the mock
adapter, since Playwright can't drive a compiled Wails binary directly).
Playwright's browser binaries are a one-time separate install:

```bash
cd frontend && npx playwright install chromium
```

Only one critical flow (create a tunnel → save → start it) has a Playwright
spec today; the other flows called for in the product spec (disconnect +
reconnect, auth-required, stop + delete, run diagnostics) are structured to
be mechanical to add following the same pattern in `frontend/tests-e2e/`.

**Never point a dev/build/test run at the real `config.yaml`.** The desktop
app resolves its config path via `$TUNNELDECK_CONFIG` first, then
`./config.yaml` in the cwd — so a plain `wails dev`/`wails build` run from
the repo root will pick up your real, populated config. For any manual
smoke-testing of the compiled binary outside of normal use, set
`TUNNELDECK_CONFIG` to a scratch path first:

```bash
TUNNELDECK_CONFIG=/tmp/tunneldeck-scratch.yaml ./build/bin/tunneldeck.app/Contents/MacOS/tunneldeck
```

See `docs/BACKEND_CONTRACTS.md` for exactly which frontend capabilities are
backed by real Go methods today versus simulated by the mock adapter, and
the proposed Go signatures to close each gap.

### Limitations

- **Native Windows is not supported yet** — process-group signaling
  (`internal/platform/process/process.go`) is Unix-only (`//go:build
!windows`) and the whole module fails to compile with `GOOS=windows`;
  a real port needs job objects instead of process groups. **WSL works
  today** — see [Running on Windows (via WSL)](#running-on-windows-via-wsl).
- **No system tray or OS notifications yet**, and the `awsAuth` block isn't
  editable from the UI — the Settings screen shows these but marks them
  unavailable; see `docs/BACKEND_CONTRACTS.md` for what each needs.
- **No SSO-expiry countdown UI** and no `/add-connection`-style config
  helper yet.
- Only the `awsssm` provider is backed by the real Go application; SSH and
  Kubernetes are previewed in the UI against the mock adapter only (see
  `docs/BACKEND_CONTRACTS.md`).
- No atomic "reconnect" RPC yet — the UI composes it from stop + start,
  which briefly shows `stopping`/`stopped` in between.
- No health check beyond "is the process alive and is the port bound" — the
  `degraded` state exists in the frontend's types but the real backend
  never produces it yet.
- Only 1 of the product spec's 6 Playwright critical-flow tests is written
  today (create + start); the rest are fast-follow.

### Makefile commands

| Command                               | What it does                                                                                             |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `make help`                           | List all available targets                                                                               |
| `make build`                          | Build `bin/tdctl`                                                                                        |
| `make run CONFIG=path/to/config.yaml` | Build and run `tdctl` (add `ARGS="..."` for extra flags/tunnel IDs)                                      |
| `make fmt`                            | Format all Go files in place (`gofmt -w`)                                                                |
| `make fmt-check`                      | Fail if any file is not gofmt-formatted                                                                  |
| `make vet`                            | Run `go vet ./...`                                                                                       |
| `make test`                           | Run `go test ./...`                                                                                      |
| `make test-race`                      | Run tests with the race detector (`go test -race -count=1 ./...`)                                        |
| `make tidy`                           | Run `go mod tidy`                                                                                        |
| `make check`                          | Run fmt-check + vet + test-race + build — the full local CI gate                                         |
| `make clean`                          | Remove build artifacts (`bin/`, `build/bin/`, `frontend/dist`, `frontend/wailsjs`)                       |
| `make ui-deps`                        | Install frontend dependencies                                                                            |
| `make ui-dev`                         | Run the desktop app in Wails dev mode (hot reload)                                                       |
| `make ui-build`                       | Build the desktop app bundle into `build/bin/`                                                           |
| `make ui-typecheck`                   | Type-check the frontend without a full build (needs `frontend/wailsjs` from a prior `ui-build`/`ui-dev`) |
| `make ui-lint`                        | Run ESLint over the frontend                                                                             |
| `make ui-format`                      | Format the frontend in place (Prettier)                                                                  |
| `make ui-format-check`                | Fail if any frontend file is not Prettier-formatted                                                      |
| `make ui-test`                        | Run frontend unit/component/a11y tests (Vitest)                                                          |
| `make ui-test-watch`                  | Run frontend tests in watch mode                                                                         |
| `make ui-e2e`                         | Run Playwright critical-flow tests (run `npx playwright install chromium` once first)                    |
| `make ui-check`                       | Full local frontend gate: typecheck + lint + format-check + test                                         |

## Roadmap

See **[ROADMAP.md](ROADMAP.md)** for what's done, in progress, and planned
across each development phase, plus what's deliberately deferred and why.

## License

TunnelDeck is licensed under the [MIT License](LICENSE).
