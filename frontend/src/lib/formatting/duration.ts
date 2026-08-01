/** Formats an ISO timestamp as a compact "up since" duration (e.g. "2h 14m"). */
export function formatUptime(sinceIso: string | undefined, now: () => number = Date.now): string | null {
  if (!sinceIso) return null
  const since = new Date(sinceIso).getTime()
  if (Number.isNaN(since)) return null
  const seconds = Math.max(0, Math.floor((now() - since) / 1000))

  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remMinutes = minutes % 60
  if (hours < 24) return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`
  const days = Math.floor(hours / 24)
  const remHours = hours % 24
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`
}

export function formatRelativeTime(iso: string, now: () => number = Date.now): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return iso
  const diffSeconds = Math.round((now() - then) / 1000)
  if (diffSeconds < 5) return 'just now'
  if (diffSeconds < 60) return `${diffSeconds}s ago`
  const minutes = Math.round(diffSeconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  return `${days}d ago`
}
