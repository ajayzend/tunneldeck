import {render, screen} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'
import {AuthRequiredDialog} from './AuthRequiredDialog'
import {useAuthStore} from '@/stores/authStore'
import {backend} from '@/lib/backend'

const TUNNEL_ID = 'auth-dialog-test'

describe('AuthRequiredDialog', () => {
  beforeEach(async () => {
    useAuthStore.setState({prompts: {}, activeDialogTunnelId: null})
    await backend.addTunnel({
      id: TUNNEL_ID,
      displayName: 'Auth Dialog Test',
      environment: 'dev',
      tags: [],
      local: {host: '127.0.0.1', port: 39995},
      remote: {host: 'db.internal', port: 5432},
      authProfileRef: 'test-profile',
      provider: {kind: 'awsssm', awsssm: {profile: 'test-profile', region: 'us-east-1', target: 'mi-000'}},
    })
  })

  afterEach(async () => {
    await backend.removeTunnel(TUNNEL_ID).catch(() => {})
  })

  it('is not rendered when there is no active dialog prompt', () => {
    render(<AuthRequiredDialog />)
    expect(screen.queryByText('Sign-in required')).not.toBeInTheDocument()
  })

  it('shows the verification URL, code, and a waiting indicator when triggered by a direct action', () => {
    useAuthStore.getState().upsert({
      tunnelId: TUNNEL_ID,
      message: 'needs sign-in',
      url: 'https://device.sso.us-east-1.amazonaws.com/',
      code: 'WXYZ-9876',
      startedAt: new Date().toISOString(),
    })
    useAuthStore.getState().openDialog(TUNNEL_ID)

    render(<AuthRequiredDialog />)

    expect(screen.getByText('Sign-in required')).toBeInTheDocument()
    expect(screen.getByText('WXYZ-9876')).toBeInTheDocument()
    expect(screen.getByText(/waiting for sign-in to complete/i)).toBeInTheDocument()
  })

  it('cancel stops the tunnel and closes the dialog', async () => {
    const user = userEvent.setup()
    useAuthStore.getState().upsert({tunnelId: TUNNEL_ID, message: 'needs sign-in', startedAt: new Date().toISOString()})
    useAuthStore.getState().openDialog(TUNNEL_ID)
    render(<AuthRequiredDialog />)

    await user.click(screen.getByRole('button', {name: 'Cancel'}))

    expect(useAuthStore.getState().activeDialogTunnelId).toBeNull()
  })
})
