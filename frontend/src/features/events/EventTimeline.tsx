import {useMemo, useState} from 'react'
import type {EventKind, Severity} from '@/lib/backend'
import {useEventsStore} from '@/stores/eventsStore'
import {Input} from '@/components/ui/Input'
import {FilterChips} from '@/components/ui/FilterChips'
import {Button} from '@/components/ui/Button'
import {EmptyState} from '@/components/ui/EmptyState'
import {formatRelativeTime} from '@/lib/formatting/duration'
import {redactSecrets} from '@/lib/formatting/redact'

const SEVERITIES: Severity[] = ['info', 'warn', 'error']
const KINDS: EventKind[] = ['state-changed', 'log', 'auth-prompt', 'auth-result']

const SEVERITY_COLOR: Record<Severity, string> = {
  info: 'var(--color-text-muted)',
  warn: 'var(--color-status-attention)',
  error: 'var(--color-status-danger)',
}

export function EventTimeline() {
  const events = useEventsStore((s) => s.events)
  const clear = useEventsStore((s) => s.clear)
  const [search, setSearch] = useState('')
  const [severityFilter, setSeverityFilter] = useState<Set<string>>(new Set())
  const [kindFilter, setKindFilter] = useState<Set<string>>(new Set())
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)

  const filtered = useMemo(() => {
    return events
      .filter((e) => severityFilter.size === 0 || severityFilter.has(e.severity))
      .filter((e) => kindFilter.size === 0 || kindFilter.has(e.kind))
      .filter((e) => !search || `${e.tunnelId} ${e.message}`.toLowerCase().includes(search.toLowerCase()))
      .slice()
      .reverse()
  }, [events, severityFilter, kindFilter, search])

  function toggle(set: Set<string>, setter: (s: Set<string>) => void, value: string) {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    setter(next)
  }

  function copyEntry(index: number) {
    const event = filtered[index]
    if (!event) return
    const line = `[${event.timestamp}] ${event.tunnelId} ${event.severity} ${event.message}`
    void navigator.clipboard.writeText(redactSecrets(line))
    setCopiedIndex(index)
    setTimeout(() => setCopiedIndex(null), 1200)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-2 border-b border-[var(--color-border)] p-3">
        <div className="flex items-center gap-2">
          <Input
            type="search"
            placeholder="Search events…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search events"
            className="max-w-xs"
          />
          <Button size="sm" variant="ghost" className="ml-auto" onClick={clear}>
            Clear
          </Button>
        </div>
        <FilterChips
          label="Severity"
          options={SEVERITIES}
          selected={severityFilter}
          onToggle={(v) => toggle(severityFilter, setSeverityFilter, v)}
        />
        <FilterChips
          label="Type"
          options={KINDS}
          selected={kindFilter}
          onToggle={(v) => toggle(kindFilter, setKindFilter, v)}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto font-[var(--font-mono)] text-[11px]">
        {filtered.length === 0 ? (
          <EmptyState title="No events yet" description="Tunnel lifecycle events will appear here as they happen." />
        ) : (
          filtered.map((event, i) => (
            <div
              key={i}
              className="group flex items-start gap-2 border-b border-[var(--color-border)] px-3 py-1.5 hover:bg-[var(--color-bg-sunken)]"
            >
              <span className="shrink-0 text-[var(--color-text-muted)]">{formatRelativeTime(event.timestamp)}</span>
              <span className="shrink-0 font-semibold">{event.tunnelId}</span>
              <span className="flex-1" style={{color: SEVERITY_COLOR[event.severity]}}>
                {event.message}
                {event.nextDelayMs ? ` (retry in ${(event.nextDelayMs / 1000).toFixed(1)}s)` : ''}
              </span>
              <button
                onClick={() => copyEntry(i)}
                className="shrink-0 rounded px-1 text-[10px] text-[var(--color-text-muted)] opacity-0 group-hover:opacity-100"
                aria-label={`Copy event: ${event.message}`}
              >
                {copiedIndex === i ? 'Copied' : 'Copy'}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
