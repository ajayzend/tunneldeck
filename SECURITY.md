# Security Policy

## Reporting a vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Instead, email **ajay.kumar.iimt@gmail.com** with:

- A description of the vulnerability and its potential impact
- Steps to reproduce it (a minimal `config.yaml` fragment and command
  sequence, if applicable — with any real hostnames/profiles/instance IDs
  replaced by placeholders)
- The version/commit you tested against

You should get an initial response within a few days. Once a fix is ready,
we'll coordinate on disclosure timing with you before any public write-up.

## What counts as a security issue here

TunnelDeck spawns local child processes and forwards network traffic to
infrastructure you control, so the things we care most about are:

- **Secret exposure** — AWS session tokens, SSO codes, database credentials,
  or anything else sensitive appearing in logs, events, the UI, the event
  timeline's copy-to-clipboard output, or a diagnostics report. See
  `frontend/src/lib/formatting/redact.ts` for the redaction boundary this
  project already relies on — a bypass of it is a security bug.
- **Unintended network exposure** — a tunnel binding to something other than
  `127.0.0.1`/`::1` without an explicit, deliberate opt-in.
- **Command/argument injection** — anywhere user- or config-supplied input
  (hostnames, profile names, instance IDs, ports) reaches a spawned process.
  TunnelDeck always executes as an argument array, never through a shell —
  a code path that breaks this invariant is a security bug.
- **Config file handling** — path traversal, symlink issues, or unsafe
  permissions when reading/writing `config.yaml` or its `.bak` backup.
- **Supply chain** — a malicious or compromised dependency in `go.mod`/
  `go.sum` or `frontend/package.json`/`package-lock.json`.

## What's out of scope

- Vulnerabilities in the AWS CLI, `session-manager-plugin`, or AWS's own
  services — report those to AWS directly.
- Issues that require the attacker to already have arbitrary code execution
  on the machine running TunnelDeck (at that point your local AWS
  credentials are already compromised regardless of this project).
- Denial-of-service via extremely large or malformed local config files you
  wrote yourself.

## Supported versions

TunnelDeck doesn't yet have tagged releases — until it does, only the `main`
branch is supported. Once versioned releases exist, this section will be
updated with a support-window table.
