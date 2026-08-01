export function FilterChips({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string
  options: string[]
  selected: Set<string>
  onToggle: (value: string) => void
}) {
  if (options.length === 0) return null
  return (
    <div role="group" aria-label={`Filter by ${label}`} className="flex flex-wrap items-center gap-1">
      <span className="text-xs font-medium text-[var(--color-text-muted)]">{label}:</span>
      {options.map((option) => {
        const active = selected.has(option)
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onToggle(option)}
            className={`rounded-[var(--radius-full)] border px-2 py-0.5 text-xs font-medium transition-colors ${
              active
                ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-white'
                : 'border-[var(--color-border)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg-sunken)]'
            }`}
          >
            {option}
          </button>
        )
      })}
    </div>
  )
}
