import {render, screen} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {beforeEach, describe, expect, it} from 'vitest'
import {AuthBanner} from './AuthBanner'
import {useAuthStore} from '@/stores/authStore'

describe('AuthBanner', () => {
  beforeEach(() => {
    useAuthStore.setState({prompts: {}, activeDialogTunnelId: null})
  })

  it('shows the verification URL and device code for a background prompt (WSL device-code flow)', () => {
    useAuthStore.getState().upsert({
      tunnelId: 'nebulous-db-dev',
      message: 'demo-prod: session expired — signing in',
      url: 'https://device.sso.us-east-1.amazonaws.com/',
      code: 'ABCD-1234',
      startedAt: new Date().toISOString(),
    })
    render(<AuthBanner />)

    expect(screen.getByText('nebulous-db-dev')).toBeInTheDocument()
    expect(screen.getByRole('button', {name: /open browser/i})).toBeInTheDocument()
    expect(screen.getByText('ABCD-1234')).toBeInTheDocument()
    expect(screen.getByRole('button', {name: /copy code/i})).toBeInTheDocument()
  })

  it('hides a prompt that is currently shown as the modal dialog instead', () => {
    useAuthStore.setState({
      prompts: {
        t1: {tunnelId: 't1', message: 'needs sign-in', startedAt: new Date().toISOString()},
      },
      activeDialogTunnelId: 't1',
    })
    render(<AuthBanner />)
    expect(screen.queryByText('t1')).not.toBeInTheDocument()
  })

  it('dismiss hides the entry locally without deleting it from the store', async () => {
    const user = userEvent.setup()
    useAuthStore.getState().upsert({tunnelId: 't2', message: 'needs sign-in', startedAt: new Date().toISOString()})
    render(<AuthBanner />)

    await user.click(screen.getByRole('button', {name: /dismiss/i}))

    expect(screen.queryByText('t2')).not.toBeInTheDocument()
    // Still tracked in the store — a real re-prompt from the backend can
    // still reach the user later.
    expect(useAuthStore.getState().prompts['t2']).toBeDefined()
  })
})
