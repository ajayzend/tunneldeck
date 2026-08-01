import {axe} from 'vitest-axe'
import {describe, expect, it, vi} from 'vitest'
import {renderWithProviders} from './test-utils'
import {TunnelList} from '@/features/tunnels/components/TunnelList'
import {TunnelForm} from '@/features/tunnels/components/TunnelForm'
import {makeTunnel} from './fixtures/tunnels'

function noop() {}

describe('accessibility', () => {
  it('TunnelList has no detectable axe violations', async () => {
    const {container} = renderWithProviders(
      <TunnelList
        tunnels={[makeTunnel({id: 'a'}), makeTunnel({id: 'b', displayName: 'Second', state: 'connected'})]}
        loading={false}
        error={null}
        onOpen={noop}
        onEdit={noop}
        onDelete={noop}
        onCreate={noop}
      />,
    )
    expect(await axe(container)).toHaveNoViolations()
  })

  it('TunnelForm (add step) has no detectable axe violations', async () => {
    const {container} = renderWithProviders(<TunnelForm open editing={null} onSubmit={vi.fn()} onCancel={vi.fn()} />)
    expect(await axe(container)).toHaveNoViolations()
  })
})
