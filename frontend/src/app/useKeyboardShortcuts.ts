import {useEffect} from 'react'

export interface ShortcutHandlers {
  focusSearch?: () => void
  openSelected?: () => void
  startSelected?: () => void
  stopSelected?: () => void
  reconnectSelected?: () => void
  createTunnel?: () => void
  openDiagnostics?: () => void
  openHelp?: () => void
  escape?: () => void
}

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

/**
 * Wires the app's global, discoverable keyboard shortcuts (see the
 * in-app "?" help dialog for the full list). Shortcuts are suppressed
 * while focus is in a text-entry control, except Escape, which always
 * closes the current overlay.
 */
export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        handlers.escape?.()
        return
      }
      if (isTypingTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) return

      switch (event.key) {
        case '/':
          event.preventDefault()
          handlers.focusSearch?.()
          break
        case 'Enter':
          handlers.openSelected?.()
          break
        case 's':
        case 'S':
          handlers.startSelected?.()
          break
        case 'x':
        case 'X':
          handlers.stopSelected?.()
          break
        case 'r':
        case 'R':
          handlers.reconnectSelected?.()
          break
        case 'n':
        case 'N':
          handlers.createTunnel?.()
          break
        case 'd':
        case 'D':
          handlers.openDiagnostics?.()
          break
        case '?':
          handlers.openHelp?.()
          break
        default:
          break
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handlers])
}

export const SHORTCUT_HELP: {keys: string; description: string}[] = [
  {keys: '/', description: 'Focus search'},
  {keys: 'Enter', description: 'Open the selected tunnel'},
  {keys: 'S', description: 'Start the selected tunnel'},
  {keys: 'X', description: 'Stop the selected tunnel'},
  {keys: 'R', description: 'Reconnect the selected tunnel'},
  {keys: 'N', description: 'Create a tunnel'},
  {keys: 'D', description: 'Open diagnostics'},
  {keys: '?', description: 'Show this help'},
  {keys: 'Esc', description: 'Close the current dialog'},
]
