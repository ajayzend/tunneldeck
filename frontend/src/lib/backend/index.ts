import type {BackendAdapter} from './adapter'
import {mockAdapter} from './mockAdapter'
import {wailsAdapter} from './wailsAdapter'

export type {BackendAdapter} from './adapter'
export * from './types'

function isWailsRuntimePresent(): boolean {
  // Wails v2 injects `window.go` (the bound-methods namespace) into every
  // real desktop window. It's absent in a plain browser (Vite dev/preview,
  // Vitest/jsdom, Playwright) — which is exactly when we want the mock.
  return typeof window !== 'undefined' && 'go' in window
}

/** Resolved once at module load. Every feature imports this single
 * instance rather than choosing an adapter itself. */
export const backend: BackendAdapter = isWailsRuntimePresent() ? wailsAdapter : mockAdapter
