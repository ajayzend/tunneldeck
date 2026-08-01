# Contributing to TunnelDeck

Thanks for considering a contribution. This document covers how to get set
up, what's expected of a change, and how the review process works.

By participating, you're expected to follow the
[Code of Conduct](CODE_OF_CONDUCT.md). Found a security issue instead of a
regular bug? See [SECURITY.md](SECURITY.md) — please don't file it as a
public issue.

## Table of contents

- [Ways to contribute](#ways-to-contribute)
- [Development setup](#development-setup)
- [Project structure](#project-structure)
- [Coding standards](#coding-standards)
- [Testing requirements](#testing-requirements)
- [Commit and branch conventions](#commit-and-branch-conventions)
- [Submitting a pull request](#submitting-a-pull-request)
- [Review checklist](#review-checklist)

## Ways to contribute

- **Bug reports** — open an issue with the bug report template. A copyable
  Diagnostics report from the app (press `D`) plus the exact error text is
  the single most useful thing you can attach.
- **Feature requests** — open an issue with the feature request template.
  Check [ROADMAP.md](ROADMAP.md) first; if it's already planned, a 👍 or a
  comment with your use case is more useful than a duplicate issue.
- **Documentation** — README/CONTRIBUTING/docs fixes are very welcome and
  don't need an issue first; just open a PR.
- **Code** — see everything below. For anything larger than a small fix,
  please open an issue first to agree on the approach before you invest
  time in an implementation — this project has some deliberate architectural
  boundaries (see [Coding standards](#coding-standards)) that are easy to
  accidentally violate with an otherwise-reasonable-looking change.

## Development setup

Follow the [README's Prerequisites and Get Started sections](README.md) —
they're the canonical setup instructions and are kept up to date; this
document won't duplicate them.

Once you're set up, these two commands are what CI runs on every PR
(`.github/workflows/ci.yml`) — run both locally first so you're not waiting
on CI to find something you could've caught in seconds:

```bash
make check      # Go: fmt-check + vet + test-race + build
make ui-check    # Frontend: typecheck + lint + format-check + test
```

CI also runs the Playwright critical-flow test (`make ui-e2e`) as a
separate job.

## Project structure

See the [README's Architecture section](README.md#architecture) for the
full breakdown. The short version: `internal/domain` and
`internal/supervisor` are provider-agnostic and know nothing about Wails,
React, or AWS specifically; `providers/awsssm` is where AWS-specific code
lives; `frontend/` never talks to the backend except through
`frontend/src/lib/backend/adapter.ts`'s typed interface.

If you're proposing a new provider (SSH, Kubernetes, etc.) or a
backend capability the frontend currently only mocks, read
[docs/BACKEND_CONTRACTS.md](docs/BACKEND_CONTRACTS.md) first — it documents
exactly what's real today and the proposed shape for each gap.

## Coding standards

### Go

- Prefer small interfaces defined by the consumer, not the implementer.
- Return typed or wrapped errors that preserve `errors.Is`/`errors.As`
  behavior — see `internal/domain`'s `Error` type and `classifyErr` in
  `internal/supervisor/tunnel.go` for the existing pattern.
- Every long-lived goroutine needs an explicit cancellation path and a
  termination point. No goroutine should be able to leak past a `Stop()`.
- Avoid global mutable state and hidden background work.
- Inject clocks, randomness, process runners, and probes so tests are
  deterministic — see `internal/platform/clock/clocktest` and
  `internal/platform/process/processtest`. Don't reach for real sleeps or a
  real `aws` binary in a unit test.
- Run `gofmt`, `go vet`, and `go test ./...` (or `make check`) before
  pushing.

### React / TypeScript

- TypeScript strict mode is on; keep it on (`no-explicit-any` is an ESLint
  error outside test files for a reason).
- The Go backend is the source of truth for tunnel state — never duplicate
  the lifecycle state machine in the frontend. If you need a new frontend
  capability that requires new backend logic, add it to
  `lib/backend/types.ts`'s `BackendAdapter` interface, implement it in
  `mockAdapter.ts`, and document the real-backend gap in
  `docs/BACKEND_CONTRACTS.md` — don't fabricate a Wails binding that doesn't
  exist.
- Zustand is for genuinely shared state only (tunnels, events, auth
  prompts, settings). Form/local UI state stays component state — don't add
  a new store for something only one component reads.
- Every status indicator pairs color with text and an icon — never color
  alone. See `TunnelStatusBadge.tsx` for the existing pattern.
- Cover loading, empty, error, and (where applicable) degraded and
  authentication-required states for any new UI, not just the happy path.
- Run `make ui-typecheck`, `make ui-lint`, `make ui-format-check`, and
  `make ui-test` (or `make ui-check` for all four) before pushing.

### Both

- **Never TCP-probe the locally forwarded port.** A half-open probe forwards
  through to the remote service as an aborted connection handshake — enough
  of them can trip a database's `max_connect_errors` and lock out the whole
  host. Readiness/health must come from the provider's own signal (process
  stdout, exit code) plus a grace-period fallback only. This is a hard rule,
  not a style preference — see `providers/awsssm/session.go`.
- **Never format a shell command string and hand it to a shell.** Spawn
  processes as an executable + argument array. This applies to any new
  provider (SSH, Kubernetes, etc.) just as much as it does to the existing
  AWS SSM provider.
- **Never let secrets reach a log, event, UI component, or clipboard copy
  unredacted.** Route anything derived from provider/process output through
  the existing redaction boundary (`frontend/src/lib/formatting/redact.ts`
  on the frontend; the Go side never forwards raw provider stdout as an
  event message).
- Default network binds are `127.0.0.1`/`::1`. Exposing a tunnel beyond
  loopback needs to be an explicit, visible opt-in, never a silent default.
- Don't add comments that restate what the code does. A comment earns its
  place by explaining a non-obvious _why_ — a hidden constraint, a subtle
  invariant, or a workaround for a specific bug (see the existing codebase
  for the tone/density this project uses).

## Testing requirements

For anything touching the supervisor/reconnect logic, the existing test
matrix in `internal/supervisor` is the bar to match: successful connection,
immediate exit, transient disconnect, retry backoff, cancellation during
backoff, stable-period reset, authentication expiry, failed reauthentication,
port conflict, hung process, duplicate start, idempotent stop, and secret
redaction. A change that touches this logic without adding/updating a test
for the specific scenario it changes will likely be asked to add one.

For UI changes, test meaningful behavior (what a user does and sees) rather
than implementation details — prefer accessible roles/names over ad hoc test
IDs. New interactive components should pass the existing `vitest-axe` a11y
check (see `frontend/src/test/a11y.test.tsx` for the pattern).

**Never point a dev/test/build run at a real, populated `config.yaml`.**
Use `TUNNELDECK_CONFIG=/path/to/scratch.yaml` for any manual smoke test of a
built binary; unit/component tests already use the mock backend and never
touch a real config file.

## Commit and branch conventions

- Branch names: `<type>/<short-description>`, e.g. `fix/reconnect-backoff-reset`,
  `feat/ssh-provider`, `docs/contributing-guide`.
- Commit messages: a short imperative summary line (`Fix backoff reset
losing stale timers across reconnects`), optionally followed by a blank
  line and more detail on the _why_ if it's not obvious from the diff.
- Keep commits focused — a bug fix and an unrelated refactor belong in
  separate commits (and ideally separate PRs).

## Submitting a pull request

1. Fork the repo and create a branch from `main`.
2. Make your change, following the standards above.
3. Run `make check` and `make ui-check` (whichever applies) — both should
   be clean.
4. If you touched the backend contract the frontend depends on, update
   `docs/BACKEND_CONTRACTS.md` accordingly.
5. If you touched user-facing behavior, update the README.
6. Open the PR against `main`. Describe _what_ changed and _why_, and call
   out anything you deliberately left out of scope (per the review
   checklist below) as follow-up work.
7. Address review feedback with new commits rather than force-pushing over
   history mid-review, so reviewers can see what changed since their last
   pass.

## Review checklist

Reviewers (and you, before requesting review) will be checking:

1. Is the behavior generic, or is something accidentally AWS-specific that
   should live behind a provider interface instead?
2. Can cancellation leak a child process, goroutine, listener, or file
   descriptor?
3. Can a retry loop amplify a persistent failure instead of backing off?
4. Can a sensitive value (token, password, session cookie, SSO code) reach
   an error message, event, log line, or UI component?
5. Is the local bind address safe (loopback by default)?
6. Are external inputs (hostnames, ports, profile names, config values)
   validated before being used to spawn a process?
7. Does the UI communicate an actionable recovery step for every failure
   state it introduces, not just "something went wrong"?
8. Are platform differences (macOS/Linux/WSL) isolated and tested rather
   than assumed?
