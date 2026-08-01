import {useRef, useState} from 'react'
import {useShallow} from 'zustand/react/shallow'
import {Sidebar} from '@/components/layout/Sidebar'
import {StatusBar} from '@/components/layout/StatusBar'
import {useTunnelsStore} from '@/stores/tunnelsStore'
import {useAuthStore} from '@/stores/authStore'
import {useSettingsStore} from '@/stores/settingsStore'
import {AuthBanner} from '@/features/authentication/AuthBanner'
import {AuthRequiredDialog} from '@/features/authentication/AuthRequiredDialog'
import {TunnelsView, type TunnelsViewHandle} from '@/features/tunnels/components/TunnelsView'
import {DiagnosticsScreen} from '@/features/diagnostics/DiagnosticsScreen'
import {SettingsScreen} from '@/features/settings/SettingsScreen'
import {EventTimeline} from '@/features/events/EventTimeline'
import {ErrorBoundary} from './ErrorBoundary'
import {StateAnnouncer} from './StateAnnouncer'
import {KeyboardHelpDialog} from './KeyboardHelpDialog'
import {useKeyboardShortcuts} from './useKeyboardShortcuts'
import {useRealtimeSync} from './useRealtimeSync'
import type {View} from './routes'
import {Tooltip, TooltipProvider} from '@/components/ui/Tooltip'

export function AppShell() {
  useRealtimeSync()

  const [view, setView] = useState<View>('tunnels')
  const [helpOpen, setHelpOpen] = useState(false)
  const [eventsOpen, setEventsOpen] = useState(true)
  const tunnelsViewRef = useRef<TunnelsViewHandle>(null)

  const tunnels = useTunnelsStore((s) => s.tunnels)
  const pendingAuthCount = useAuthStore((s) => Object.keys(s.prompts).length)
  const {settings, update} = useSettingsStore(useShallow((s) => ({settings: s.settings, update: s.update})))

  useKeyboardShortcuts({
    focusSearch: () => {
      setView('tunnels')
      tunnelsViewRef.current?.focusSearch()
    },
    createTunnel: () => {
      setView('tunnels')
      tunnelsViewRef.current?.createTunnel()
    },
    startSelected: () => tunnelsViewRef.current?.startSelected(),
    stopSelected: () => tunnelsViewRef.current?.stopSelected(),
    reconnectSelected: () => tunnelsViewRef.current?.reconnectSelected(),
    openSelected: () => tunnelsViewRef.current?.openSelected(),
    openDiagnostics: () => setView('diagnostics'),
    openHelp: () => setHelpOpen(true),
    escape: () => setHelpOpen(false),
  })

  return (
    <TooltipProvider>
      <div className="flex h-screen">
        <Sidebar active={view} onNavigate={setView} />

        <div className="flex min-h-0 flex-1 flex-col">
          <StatusBar
            tunnels={tunnels}
            pendingAuthCount={pendingAuthCount}
            theme={settings?.theme ?? 'system'}
            onThemeChange={(theme) => void update({theme})}
          />
          <AuthBanner />

          <div className="flex min-h-0 flex-1">
            <main className="min-h-0 flex-1 overflow-hidden">
              <ErrorBoundary boundary="Tunnels">
                {view === 'tunnels' && <TunnelsView ref={tunnelsViewRef} />}
                {view === 'diagnostics' && <DiagnosticsScreen />}
                {view === 'settings' && <SettingsScreen />}
              </ErrorBoundary>
            </main>

            {eventsOpen && (
              <aside className="w-80 shrink-0 border-l border-[var(--color-border)]">
                <ErrorBoundary boundary="Event log">
                  <EventTimeline />
                </ErrorBoundary>
              </aside>
            )}
          </div>
        </div>

        <div className="fixed bottom-3 right-3 flex gap-2">
          <Tooltip content="Toggle event log">
            <button
              onClick={() => setEventsOpen((v) => !v)}
              aria-pressed={eventsOpen}
              aria-label="Toggle event log"
              className="rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-bg-elevated)] px-3 py-1.5 text-xs shadow-[var(--shadow-sm)]"
            >
              Events
            </button>
          </Tooltip>
          <Tooltip content="Keyboard shortcuts (?)">
            <button
              onClick={() => setHelpOpen(true)}
              aria-label="Keyboard shortcuts"
              className="rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-bg-elevated)] px-3 py-1.5 text-xs shadow-[var(--shadow-sm)]"
            >
              ?
            </button>
          </Tooltip>
        </div>

        <AuthRequiredDialog />
        <KeyboardHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
        <StateAnnouncer />
      </div>
    </TooltipProvider>
  )
}
