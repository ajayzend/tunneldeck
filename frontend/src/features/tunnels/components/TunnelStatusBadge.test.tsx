import {render, screen} from '@testing-library/react'
import {describe, expect, it} from 'vitest'
import {TunnelStatusBadge} from './TunnelStatusBadge'

describe('TunnelStatusBadge', () => {
  it.each([
    ['connected', 'Connected'],
    ['reconnecting', 'Reconnecting'],
    ['failed', 'Failed'],
    ['degraded', 'Degraded'],
    ['stopped', 'Stopped'],
  ] as const)('renders a text label for %s state (never color alone)', (state, label) => {
    render(<TunnelStatusBadge state={state} />)
    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('pairs the label with a visible icon element', () => {
    const {container} = render(<TunnelStatusBadge state="connected" />)
    // The icon is an svg/span sibling of the text — not just a color swatch.
    expect(container.querySelector('svg, span[aria-hidden="true"]')).toBeInTheDocument()
  })
})
