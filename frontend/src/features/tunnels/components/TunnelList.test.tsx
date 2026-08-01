import {screen} from '@testing-library/react'
import {renderWithProviders as render} from '@/test/test-utils'
import userEvent from '@testing-library/user-event'
import {describe, expect, it, vi} from 'vitest'
import {TunnelList} from './TunnelList'
import {makeTunnel} from '@/test/fixtures/tunnels'

const tunnels = [
  makeTunnel({id: 'a', displayName: 'Nebulous DB', environment: 'dev', tags: ['Databases']}),
  makeTunnel({id: 'b', displayName: 'Kafka UI', environment: 'prod', tags: ['Web UIs']}),
]

function noop() {}

describe('TunnelList', () => {
  it('renders every tunnel by display name', () => {
    render(
      <TunnelList
        tunnels={tunnels}
        loading={false}
        error={null}
        onOpen={noop}
        onEdit={noop}
        onDelete={noop}
        onCreate={noop}
      />,
    )
    expect(screen.getByText('Nebulous DB')).toBeInTheDocument()
    expect(screen.getByText('Kafka UI')).toBeInTheDocument()
  })

  it('filters by search query', async () => {
    const user = userEvent.setup()
    render(
      <TunnelList
        tunnels={tunnels}
        loading={false}
        error={null}
        onOpen={noop}
        onEdit={noop}
        onDelete={noop}
        onCreate={noop}
      />,
    )
    await user.type(screen.getByRole('searchbox', {name: /search tunnels/i}), 'kafka')
    expect(screen.queryByText('Nebulous DB')).not.toBeInTheDocument()
    expect(screen.getByText('Kafka UI')).toBeInTheDocument()
  })

  it('filters by environment chip', async () => {
    const user = userEvent.setup()
    render(
      <TunnelList
        tunnels={tunnels}
        loading={false}
        error={null}
        onOpen={noop}
        onEdit={noop}
        onDelete={noop}
        onCreate={noop}
      />,
    )
    await user.click(screen.getByRole('button', {name: 'prod'}))
    expect(screen.queryByText('Nebulous DB')).not.toBeInTheDocument()
    expect(screen.getByText('Kafka UI')).toBeInTheDocument()
  })

  it('shows a distinct empty state when no tunnels are configured at all', () => {
    render(
      <TunnelList
        tunnels={[]}
        loading={false}
        error={null}
        onOpen={noop}
        onEdit={noop}
        onDelete={noop}
        onCreate={noop}
      />,
    )
    expect(screen.getByText(/no tunnels configured yet/i)).toBeInTheDocument()
  })

  it('shows a distinct empty state when filters exclude every tunnel', async () => {
    const user = userEvent.setup()
    render(
      <TunnelList
        tunnels={tunnels}
        loading={false}
        error={null}
        onOpen={noop}
        onEdit={noop}
        onDelete={noop}
        onCreate={noop}
      />,
    )
    await user.type(screen.getByRole('searchbox', {name: /search tunnels/i}), 'no-such-tunnel')
    expect(screen.getByText(/no tunnels match your filters/i)).toBeInTheDocument()
  })

  it('calls onCreate when "Add tunnel" is clicked', async () => {
    const user = userEvent.setup()
    const onCreate = vi.fn()
    render(
      <TunnelList
        tunnels={tunnels}
        loading={false}
        error={null}
        onOpen={noop}
        onEdit={noop}
        onDelete={noop}
        onCreate={onCreate}
      />,
    )
    await user.click(screen.getByRole('button', {name: /add tunnel \(n\)/i}))
    expect(onCreate).toHaveBeenCalledOnce()
  })

  it('shows a loading state', () => {
    render(
      <TunnelList
        tunnels={[]}
        loading={true}
        error={null}
        onOpen={noop}
        onEdit={noop}
        onDelete={noop}
        onCreate={noop}
      />,
    )
    expect(screen.getByText(/loading tunnels/i)).toBeInTheDocument()
  })

  it('shows an error state', () => {
    render(
      <TunnelList
        tunnels={[]}
        loading={false}
        error="boom"
        onOpen={noop}
        onEdit={noop}
        onDelete={noop}
        onCreate={noop}
      />,
    )
    expect(screen.getByText(/couldn't load tunnels/i)).toBeInTheDocument()
    expect(screen.getByText('boom')).toBeInTheDocument()
  })
})
