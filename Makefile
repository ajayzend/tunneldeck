MODULE     := tunneldeck
BIN_DIR    := bin
BINARY     := $(BIN_DIR)/tdctl
CONFIG     ?=
ARGS       ?=

# make runs a non-interactive shell, which skips the profile that normally puts
# `go install`-ed tools (wails) and an nvm-managed node on PATH. Resolve both
# here so targets work the same from a terminal, an editor, or CI.
ifneq ($(OS),Windows_NT)

GOPATH_BIN := $(shell command -v go >/dev/null 2>&1 && printf '%s/bin' "$$(go env GOPATH)")
ifneq ($(GOPATH_BIN),)
export PATH := $(GOPATH_BIN):$(PATH)
endif

# Only fall back to nvm when node is genuinely missing, so an explicitly
# selected node (nvm use, homebrew, asdf) always wins.
ifeq ($(shell command -v node >/dev/null 2>&1 && echo found),)
NVM_DIR ?= $(HOME)/.nvm
# Prefer the version nvm aliases as `default`; otherwise take the newest installed.
NVM_NODE_BIN := $(shell v="$$(cat "$(NVM_DIR)/alias/default" 2>/dev/null)"; \
	if [ -n "$$v" ] && [ -d "$(NVM_DIR)/versions/node/v$$v/bin" ]; then \
		printf '%s' "$(NVM_DIR)/versions/node/v$$v/bin"; \
	else \
		ls -d "$(NVM_DIR)"/versions/node/*/bin 2>/dev/null | sort -V | tail -1; \
	fi)
ifneq ($(NVM_NODE_BIN),)
export PATH := $(NVM_NODE_BIN):$(PATH)
endif
endif

endif

# make 3.81 (the macOS default) execs a single-command recipe itself instead of
# via the shell, and resolves the binary against the PATH it started with — so
# the export above is invisible to a bare `wails ...` line. Resolve it here and
# call it by absolute path. Recipes containing shell syntax (cd, &&) are run by
# the shell and do pick up the exported PATH, so npm/npx need no such handling.
WAILS := $(shell PATH="$(PATH)" command -v wails 2>/dev/null)
ifeq ($(WAILS),)
WAILS := wails
endif

.PHONY: help build run doctor fmt fmt-check vet test test-race tidy check clean \
	ui-deps ui-dev ui-build ui-typecheck ui-lint ui-format ui-format-check \
	ui-test ui-test-watch ui-e2e ui-check

help: ## Show this help
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z0-9_.-]+:.*?## /{printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

build: ## Build bin/tdctl
	go build -o $(BINARY) ./cmd/tdctl

run: build ## Run tdctl (usage: make run CONFIG=config.yaml [ARGS="-all extra-id"])
	@if [ -z "$(CONFIG)" ]; then \
		echo "usage: make run CONFIG=path/to/config.yaml [ARGS=\"-all tunnel-id ...\"]"; \
		exit 2; \
	fi
	$(BINARY) -config $(CONFIG) $(ARGS)

doctor: ## Check local development prerequisites
ifeq ($(OS),Windows_NT)
	powershell -NoProfile -ExecutionPolicy Bypass -File scripts/doctor-windows.ps1
else
	@for command in go node npm aws session-manager-plugin wails; do \
		command -v "$$command" >/dev/null 2>&1 && echo "[OK]      $$command" || echo "[MISSING] $$command"; \
	done
endif

fmt: ## Format all Go files in place
	gofmt -w .

fmt-check: ## Fail if any Go file is not gofmt-formatted
	@unformatted="$$(gofmt -l .)"; \
	if [ -n "$$unformatted" ]; then \
		echo "not gofmt-formatted:"; \
		echo "$$unformatted"; \
		exit 1; \
	fi

vet: ## Run go vet
	go vet ./...

test: ## Run unit tests
	go test ./...

test-race: ## Run unit tests with the race detector
	go test -race -count=1 ./...

tidy: ## Run go mod tidy
	go mod tidy

check: fmt-check vet test-race build ## Full local CI gate: fmt-check + vet + test-race + build

clean: ## Remove build artifacts
	rm -rf $(BIN_DIR) frontend/dist frontend/wailsjs build/bin

ui-deps: ## Install locked frontend dependencies (requires Node.js + npm on PATH)
	cd frontend && npm ci

ui-dev: ## Run the desktop app in Wails dev mode (hot reload).
ifeq ($(OS),Windows_NT)
	powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-and-run.ps1 -InstallWails
else
	$(WAILS) dev
endif

ui-build: ## Build the desktop app bundle into build/bin (requires `wails` CLI installed)
	$(WAILS) build

ui-typecheck: ## Type-check the frontend without a full build (needs frontend/wailsjs — run ui-build/ui-dev at least once first)
	cd frontend && npx tsc --noEmit

ui-lint: ## Run ESLint over the frontend
	cd frontend && npx eslint .

ui-format: ## Format the frontend in place (Prettier)
	cd frontend && npx prettier --write .

ui-format-check: ## Fail if any frontend file is not Prettier-formatted
	cd frontend && npx prettier --check .

ui-test: ## Run frontend unit/component tests (Vitest + Testing Library + axe)
	cd frontend && npm test

ui-test-watch: ## Run frontend tests in watch mode
	cd frontend && npm run test:watch

ui-e2e: ## Run Playwright critical-flow tests (builds + serves against the mock backend; run `npx playwright install chromium` once first)
	cd frontend && npm run test:e2e

ui-check: ui-typecheck ui-lint ui-format-check ui-test ## Full local frontend gate: typecheck + lint + format-check + test
