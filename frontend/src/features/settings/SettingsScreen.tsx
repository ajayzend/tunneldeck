import type {ReactNode} from 'react'
import {PageHeader} from '@/components/layout/PageHeader'
import {EmptyState} from '@/components/ui/EmptyState'
import {useSettingsStore} from '@/stores/settingsStore'
import type {Settings} from '@/lib/backend'
import {UNAVAILABLE_SETTINGS} from '@/lib/backend'

function Row({label, help, children}: {label: string; help?: string; children: ReactNode}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[var(--color-border)] py-2.5 last:border-b-0">
      <div>
        <p className="text-sm">{label}</p>
        {help && <p className="text-xs text-[var(--color-text-muted)]">{help}</p>}
      </div>
      {children}
    </div>
  )
}

function UnavailableBadge() {
  return (
    <span
      className="rounded-[var(--radius-full)] border border-[var(--color-border)] px-2 py-0.5 text-[10px] text-[var(--color-text-muted)]"
      title="Not wired to the backend yet — see docs/BACKEND_CONTRACTS.md"
    >
      Not available yet
    </span>
  )
}

export function SettingsScreen() {
  const settings = useSettingsStore((s) => s.settings)
  const loading = useSettingsStore((s) => s.loading)
  const update = useSettingsStore((s) => s.update)

  if (loading || !settings) {
    return <EmptyState title="Loading settings…" />
  }

  function isUnavailable(key: keyof Settings) {
    return UNAVAILABLE_SETTINGS.has(key)
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Settings" />
      <div className="flex-1 overflow-y-auto p-4">
        <section className="mb-6">
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
            Appearance
          </h2>
          <Row label="Theme">
            <div className="flex gap-1">
              {(['system', 'light', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  aria-pressed={settings.theme === t}
                  onClick={() => void update({theme: t})}
                  className={`rounded-[var(--radius-md)] border px-2.5 py-1 text-xs capitalize ${
                    settings.theme === t
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                      : 'border-[var(--color-border)] text-[var(--color-text-muted)]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </Row>
        </section>

        <section className="mb-6">
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
            Notifications &amp; window behavior
          </h2>
          <Row label="Desktop notifications" help="Notify on connect/disconnect/failure.">
            <div className="flex items-center gap-2">
              {isUnavailable('notificationsEnabled') && <UnavailableBadge />}
              <input
                type="checkbox"
                checked={settings.notificationsEnabled}
                onChange={(e) => void update({notificationsEnabled: e.target.checked})}
                aria-label="Desktop notifications"
              />
            </div>
          </Row>
          <Row label="Minimize to tray" help="Keep running in the background when the window is closed.">
            <div className="flex items-center gap-2">
              {isUnavailable('minimizeToTray') && <UnavailableBadge />}
              <input
                type="checkbox"
                checked={settings.minimizeToTray}
                onChange={(e) => void update({minimizeToTray: e.target.checked})}
                aria-label="Minimize to tray"
              />
            </div>
          </Row>
          <Row label="Start at login">
            <div className="flex items-center gap-2">
              {isUnavailable('startAtLogin') && <UnavailableBadge />}
              <input
                type="checkbox"
                checked={settings.startAtLogin}
                onChange={(e) => void update({startAtLogin: e.target.checked})}
                aria-label="Start at login"
              />
            </div>
          </Row>
        </section>

        <section className="mb-6">
          <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
            Defaults for new tunnels
          </h2>
          <Row label="Default bind address" help="Used as the local host suggestion for new tunnels.">
            <div className="flex items-center gap-2">
              {isUnavailable('defaultBindAddress') && <UnavailableBadge />}
              <input
                type="text"
                value={settings.defaultBindAddress}
                onChange={(e) => void update({defaultBindAddress: e.target.value})}
                className="w-32 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-transparent px-2 py-1 text-right font-[var(--font-mono)] text-xs"
                aria-label="Default bind address"
              />
            </div>
          </Row>
          <Row label="Log verbosity">
            <div className="flex items-center gap-2">
              {isUnavailable('logVerbosity') && <UnavailableBadge />}
              <select
                value={settings.logVerbosity}
                onChange={(e) => void update({logVerbosity: e.target.value as Settings['logVerbosity']})}
                className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-transparent px-2 py-1 text-xs"
                aria-label="Log verbosity"
              >
                <option value="error">error</option>
                <option value="warn">warn</option>
                <option value="info">info</option>
                <option value="debug">debug</option>
              </select>
            </div>
          </Row>
        </section>

        <p className="text-xs text-[var(--color-text-muted)]">
          Settings marked "Not available yet" are stored locally so the UI is ready, but aren't wired to real OS/backend
          behavior yet — see <code className="font-[var(--font-mono)]">docs/BACKEND_CONTRACTS.md</code>.
        </p>
      </div>
    </div>
  )
}
