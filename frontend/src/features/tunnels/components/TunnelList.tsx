import {forwardRef, useMemo, useState} from 'react'
import type {TunnelSnapshot} from '@/lib/backend'
import {Button} from '@/components/ui/Button'
import {Input} from '@/components/ui/Input'
import {FilterChips} from '@/components/ui/FilterChips'
import {EmptyState} from '@/components/ui/EmptyState'
import {useTunnelActions} from '../hooks/useTunnels'
import {TunnelRow} from './TunnelRow'

function matchesSearch(tunnel: TunnelSnapshot, query: string): boolean {
  if (!query) return true
  const haystack = [tunnel.displayName, tunnel.id, tunnel.remote.host, tunnel.authProfileRef, ...tunnel.tags]
    .join(' ')
    .toLowerCase()
  return haystack.includes(query.toLowerCase())
}

export const TunnelList = forwardRef<
  HTMLInputElement,
  {
    tunnels: TunnelSnapshot[]
    loading: boolean
    error: string | null
    onOpen: (id: string) => void
    onEdit: (tunnel: TunnelSnapshot) => void
    onDelete: (tunnel: TunnelSnapshot) => void
    onCreate: () => void
  }
>(function TunnelList({tunnels, loading, error, onOpen, onEdit, onDelete, onCreate}, searchRef) {
  const [search, setSearch] = useState('')
  const [envFilter, setEnvFilter] = useState<Set<string>>(new Set())
  const [providerFilter, setProviderFilter] = useState<Set<string>>(new Set())
  const [tagFilter, setTagFilter] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const {start, stop} = useTunnelActions()

  const environments = useMemo(() => [...new Set(tunnels.map((t) => t.environment))].sort(), [tunnels])
  const providers = useMemo(() => [...new Set(tunnels.map((t) => t.provider.kind))].sort(), [tunnels])
  const tags = useMemo(() => [...new Set(tunnels.flatMap((t) => t.tags))].sort(), [tunnels])

  const filtered = useMemo(() => {
    return tunnels
      .filter((t) => matchesSearch(t, search))
      .filter((t) => envFilter.size === 0 || envFilter.has(t.environment))
      .filter((t) => providerFilter.size === 0 || providerFilter.has(t.provider.kind))
      .filter((t) => tagFilter.size === 0 || t.tags.some((tag) => tagFilter.has(tag)))
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
  }, [tunnels, search, envFilter, providerFilter, tagFilter])

  function toggle(set: Set<string>, setter: (s: Set<string>) => void, value: string) {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    setter(next)
  }

  function toggleSelected(id: string, isSelected: boolean) {
    const next = new Set(selected)
    if (isSelected) next.add(id)
    else next.delete(id)
    setSelected(next)
  }

  const selectedTunnels = filtered.filter((t) => selected.has(t.id))
  const allSelected = filtered.length > 0 && selectedTunnels.length === filtered.length

  async function bulk(action: 'start' | 'stop') {
    await Promise.all(selectedTunnels.map((t) => (action === 'start' ? start(t.id) : stop(t.id))))
  }

  if (loading) {
    return <EmptyState title="Loading tunnels…" />
  }
  if (error) {
    return <EmptyState title="Couldn't load tunnels" description={error} />
  }

  return (
    <div className="flex h-full w-full min-w-0 flex-col">
      <div className="flex flex-col gap-2 border-b border-[var(--color-border)] p-3">
        <div className="flex items-center gap-2">
          <Input
            ref={searchRef}
            type="search"
            placeholder="Search tunnels… (/)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search tunnels"
            className="max-w-xs"
          />
          <Button variant="primary" size="sm" className="ml-auto" onClick={onCreate}>
            + Add tunnel (N)
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <FilterChips
            label="Environment"
            options={environments}
            selected={envFilter}
            onToggle={(v) => toggle(envFilter, setEnvFilter, v)}
          />
          <FilterChips
            label="Provider"
            options={providers}
            selected={providerFilter}
            onToggle={(v) => toggle(providerFilter, setProviderFilter, v)}
          />
          <FilterChips
            label="Tags"
            options={tags}
            selected={tagFilter}
            onToggle={(v) => toggle(tagFilter, setTagFilter, v)}
          />
        </div>
        {selectedTunnels.length > 0 && (
          <div className="flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-accent-soft)] px-2 py-1.5 text-xs">
            <span>{selectedTunnels.length} selected</span>
            <Button size="sm" variant="secondary" onClick={() => void bulk('start')}>
              Start selected
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void bulk('stop')}>
              Stop selected
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto" role="table" aria-label="Tunnels">
        {filtered.length === 0 ? (
          <EmptyState
            title={tunnels.length === 0 ? 'No tunnels configured yet' : 'No tunnels match your filters'}
            description={tunnels.length === 0 ? 'Create your first tunnel to get started.' : undefined}
            action={
              tunnels.length === 0 ? (
                <Button variant="primary" size="sm" onClick={onCreate}>
                  + Add tunnel
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div
              className="flex items-center gap-2 border-b border-[var(--color-border)] px-3 py-1.5 text-xs text-[var(--color-text-muted)]"
              role="row"
            >
              <div role="cell" className="contents">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) => setSelected(e.target.checked ? new Set(filtered.map((t) => t.id)) : new Set())}
                  aria-label="Select all tunnels"
                  className="h-3.5 w-3.5"
                />
              </div>
              <div role="cell" className="contents">
                <span>
                  {filtered.length} tunnel{filtered.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>
            {filtered.map((tunnel) => (
              <TunnelRow
                key={tunnel.id}
                tunnel={tunnel}
                selected={selected.has(tunnel.id)}
                onSelectChange={(isSelected) => toggleSelected(tunnel.id, isSelected)}
                onOpen={() => onOpen(tunnel.id)}
                onEdit={() => onEdit(tunnel)}
                onDelete={() => onDelete(tunnel)}
              />
            ))}
          </>
        )}
      </div>
    </div>
  )
})
