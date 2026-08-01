import {render, screen} from '@testing-library/react'
import {describe, expect, it} from 'vitest'
import {DiagnosticsScreen} from './DiagnosticsScreen'

describe('DiagnosticsScreen', () => {
  it('shows loading, then dependency check results with remediation for missing ones', async () => {
    render(<DiagnosticsScreen />)
    expect(screen.getByText(/running diagnostics/i)).toBeInTheDocument()

    expect(await screen.findByText('aws')).toBeInTheDocument()
    expect(screen.getByText('found')).toBeInTheDocument()

    expect(screen.getByText('session-manager-plugin')).toBeInTheDocument()
    expect(screen.getByText('missing')).toBeInTheDocument()
    expect(screen.getByText(/install the session manager plugin/i)).toBeInTheDocument()
  })

  it('shows configuration validity', async () => {
    render(<DiagnosticsScreen />)
    expect(await screen.findByText('Yes')).toBeInTheDocument()
  })
})
