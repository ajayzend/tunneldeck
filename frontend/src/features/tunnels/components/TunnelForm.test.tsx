import {render, screen} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {describe, expect, it, vi} from 'vitest'
import {TunnelForm} from './TunnelForm'

describe('TunnelForm', () => {
  it('blocks advancing past Basics until required fields are filled', async () => {
    const user = userEvent.setup()
    render(<TunnelForm open editing={null} onSubmit={vi.fn()} onCancel={vi.fn()} />)

    await user.click(screen.getByRole('button', {name: 'Next'}))

    expect(screen.getByText('ID is required')).toBeInTheDocument()
    // Still on step 1 — the Provider step's field isn't rendered yet.
    expect(screen.queryByText('AWS profile')).not.toBeInTheDocument()
  })

  it('renders provider-specific fields from the schema when the provider changes', async () => {
    const user = userEvent.setup()
    render(<TunnelForm open editing={null} onSubmit={vi.fn()} onCancel={vi.fn()} />)

    await user.type(screen.getByPlaceholderText('e.g. nebulous-db-dev'), 'my-tunnel')
    await user.type(screen.getByLabelText(/display name/i), 'My Tunnel')
    await user.type(screen.getByLabelText(/local port/i), '5432')
    await user.type(screen.getByLabelText(/remote host/i), 'db.internal')
    await user.type(screen.getByLabelText(/remote port/i), '5432')
    await user.type(screen.getByLabelText(/auth profile/i), 'my-profile')
    await user.click(screen.getByRole('button', {name: 'Next'}))

    expect(screen.getByText('AWS profile')).toBeInTheDocument()

    await user.selectOptions(screen.getByDisplayValue('AWS SSM'), 'ssh')
    expect(screen.getByText('Host')).toBeInTheDocument()
    expect(screen.queryByText('AWS profile')).not.toBeInTheDocument()
    expect(screen.getByText(/isn't wired to the real backend yet/i)).toBeInTheDocument()
  })

  it('cancel calls onCancel without submitting', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    const onSubmit = vi.fn()
    render(<TunnelForm open editing={null} onSubmit={onSubmit} onCancel={onCancel} />)

    await user.click(screen.getByRole('button', {name: 'Cancel'}))
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
