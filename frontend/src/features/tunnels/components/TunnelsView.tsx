import {forwardRef, useImperativeHandle, useRef, useState} from 'react'
import type {TunnelInput, TunnelSnapshot} from '@/lib/backend'
import {backend} from '@/lib/backend'
import {ConfirmDialog} from '@/components/feedback/ConfirmDialog'
import {useTunnelActions, useTunnelListState} from '../hooks/useTunnels'
import {useTunnelsStore} from '@/stores/tunnelsStore'
import {TunnelList} from './TunnelList'
import {TunnelDetailPanel} from './TunnelDetailPanel'
import {TunnelForm} from './TunnelForm'

export interface TunnelsViewHandle {
  focusSearch: () => void
  createTunnel: () => void
  openSelected: () => void
  startSelected: () => void
  stopSelected: () => void
  reconnectSelected: () => void
}

export const TunnelsView = forwardRef<TunnelsViewHandle>(function TunnelsView(_props, ref) {
  const {tunnels, loading, error} = useTunnelListState()
  const {start, stop, reconnect} = useTunnelActions()
  const selectedId = useTunnelsStore((s) => s.selectedId)
  const select = useTunnelsStore((s) => s.select)
  const refresh = useTunnelsStore((s) => s.refresh)

  const searchRef = useRef<HTMLInputElement>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<TunnelSnapshot | null>(null)
  const [deleting, setDeleting] = useState<TunnelSnapshot | null>(null)

  const detailTunnel = tunnels.find((t) => t.id === selectedId) ?? null

  useImperativeHandle(ref, () => ({
    focusSearch: () => searchRef.current?.focus(),
    createTunnel: () => {
      setEditing(null)
      setFormOpen(true)
    },
    openSelected: () => {
      if (selectedId) select(selectedId)
    },
    startSelected: () => {
      if (selectedId) void start(selectedId)
    },
    stopSelected: () => {
      if (selectedId) void stop(selectedId)
    },
    reconnectSelected: () => {
      if (selectedId) void reconnect(selectedId)
    },
  }))

  function openEdit(tunnel: TunnelSnapshot) {
    setEditing(tunnel)
    setFormOpen(true)
  }

  async function handleFormSubmit(input: TunnelInput) {
    if (editing) {
      await backend.updateTunnel(input)
    } else {
      await backend.addTunnel(input)
    }
    await refresh()
    setFormOpen(false)
  }

  async function handleConfirmDelete() {
    if (!deleting) return
    await backend.removeTunnel(deleting.id)
    await refresh()
    if (selectedId === deleting.id) select(null)
    setDeleting(null)
  }

  return (
    <div className="flex h-full">
      <TunnelList
        ref={searchRef}
        tunnels={tunnels}
        loading={loading}
        error={error}
        onOpen={select}
        onEdit={openEdit}
        onDelete={setDeleting}
        onCreate={() => {
          setEditing(null)
          setFormOpen(true)
        }}
      />

      <TunnelDetailPanel tunnel={detailTunnel} onClose={() => select(null)} />

      <TunnelForm open={formOpen} editing={editing} onSubmit={handleFormSubmit} onCancel={() => setFormOpen(false)} />

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.displayName ?? ''}?`}
        description="This removes the tunnel from your configuration. If it's running, it will be stopped first."
        confirmLabel="Delete"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
})
