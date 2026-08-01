import {renderHook} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {describe, expect, it, vi} from 'vitest'
import {useKeyboardShortcuts} from './useKeyboardShortcuts'

describe('useKeyboardShortcuts', () => {
  it('fires the matching handler for a shortcut key', async () => {
    const user = userEvent.setup()
    const createTunnel = vi.fn()
    renderHook(() => useKeyboardShortcuts({createTunnel}))

    await user.keyboard('n')
    expect(createTunnel).toHaveBeenCalledOnce()
  })

  it('suppresses shortcuts while focus is in a text input', async () => {
    const user = userEvent.setup()
    const createTunnel = vi.fn()
    renderHook(() => useKeyboardShortcuts({createTunnel}))

    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()

    await user.keyboard('n')
    expect(createTunnel).not.toHaveBeenCalled()

    document.body.removeChild(input)
  })

  it('Escape always closes the current overlay, even while typing', async () => {
    const user = userEvent.setup()
    const escape = vi.fn()
    renderHook(() => useKeyboardShortcuts({escape}))

    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()

    await user.keyboard('{Escape}')
    expect(escape).toHaveBeenCalledOnce()

    document.body.removeChild(input)
  })

  it('does not fire shortcuts when a modifier key is held (e.g. Cmd+N)', async () => {
    const user = userEvent.setup()
    const createTunnel = vi.fn()
    renderHook(() => useKeyboardShortcuts({createTunnel}))

    await user.keyboard('{Meta>}n{/Meta}')
    expect(createTunnel).not.toHaveBeenCalled()
  })
})
