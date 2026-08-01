import type {Settings} from './types'

// Settings persistence is a genuinely frontend-only concern for the fields
// that don't need Wails/OS support (theme, defaults shown in the UI before
// the backend can act on them). Both wailsAdapter and mockAdapter delegate
// to this single implementation rather than duplicating it.

const STORAGE_KEY = 'tunneldeck.settings.v1'

const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  notificationsEnabled: true,
  minimizeToTray: false,
  startAtLogin: false,
  defaultReconnect: {baseDelayMs: 1000, maxDelayMs: 30_000, stableResetMs: 30_000, readyGraceMs: 3000},
  defaultBindAddress: '127.0.0.1',
  logVerbosity: 'info',
}

function isBrowserStorageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage
  } catch {
    return false
  }
}

export function loadSettings(): Settings {
  if (!isBrowserStorageAvailable()) return DEFAULT_SETTINGS
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<Settings>
    return {...DEFAULT_SETTINGS, ...parsed}
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: Settings): void {
  if (!isBrowserStorageAvailable()) return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Storage can legitimately fail (quota, private mode) — settings just
    // won't persist across launches; not worth surfacing as an app error.
  }
}

export function patchSettings(patch: Partial<Settings>): Settings {
  const next = {...loadSettings(), ...patch}
  saveSettings(next)
  return next
}
