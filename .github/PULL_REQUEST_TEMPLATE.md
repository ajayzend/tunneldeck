## What changed and why

<!--
Focus on why, not just what — the diff already shows what changed.
-->

## How was this tested?

<!--
`make check` / `make ui-check` output, plus anything specific to this
change (e.g. "added a supervisor test for X", "manually verified against
a real SSM tunnel").
-->

## Checklist

- [ ] `make check` passes (Go: fmt-check, vet, test-race, build)
- [ ] `make ui-check` passes (frontend: typecheck, lint, format-check, test) —
      if this PR touches `frontend/`
- [ ] Tests added/updated for the specific behavior this changes
- [ ] No secrets (tokens, passwords, real hostnames/instance IDs) in code,
      tests, fixtures, or commit messages
- [ ] README updated, if user-facing behavior changed
- [ ] `docs/BACKEND_CONTRACTS.md` updated, if this changes what the frontend
      can/can't do against the real backend
- [ ] This PR does not target the real, populated `config.yaml` in any test
      or dev command (see [CONTRIBUTING.md](../CONTRIBUTING.md#testing-requirements))

## Anything deliberately left out of scope?

<!--
Call out follow-up work you're intentionally not doing here, so reviewers
don't have to guess whether it was missed or deferred.
-->
