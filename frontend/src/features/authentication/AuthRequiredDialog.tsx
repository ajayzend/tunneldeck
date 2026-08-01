import * as Dialog from '@radix-ui/react-dialog'
import {VisuallyHidden} from '@radix-ui/react-visually-hidden'
import {useAuthStore} from '@/stores/authStore'
import {useTunnelActions} from '@/features/tunnels/hooks/useTunnels'
import {Button} from '@/components/ui/Button'
import {Spinner} from '@/components/ui/Spinner'
import {CopyCodeButton, OpenBrowserButton} from './AuthActions'

/** Interrupts with a modal only when an auth prompt was a direct result
 * of the user's own action (e.g. clicking Start) — see useRealtimeSync
 * for how that's decided. Background prompts stay in AuthBanner instead. */
export function AuthRequiredDialog() {
  const activeDialogTunnelId = useAuthStore((s) => s.activeDialogTunnelId)
  const prompts = useAuthStore((s) => s.prompts)
  const closeDialog = useAuthStore((s) => s.closeDialog)
  const {start, stop} = useTunnelActions()

  const prompt = activeDialogTunnelId ? prompts[activeDialogTunnelId] : null

  async function handleCancel() {
    if (activeDialogTunnelId) await stop(activeDialogTunnelId)
    closeDialog()
  }

  return (
    <Dialog.Root open={!!prompt} onOpenChange={(open) => !open && closeDialog()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[var(--z-overlay)] bg-black/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[var(--z-dialog)] w-[90vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-5 shadow-[var(--shadow-md)]">
          {prompt && (
            <>
              <Dialog.Title className="text-sm font-semibold">Sign-in required</Dialog.Title>
              <VisuallyHidden asChild>
                <Dialog.Description>Complete authentication for {prompt.tunnelId}</Dialog.Description>
              </VisuallyHidden>
              <p className="mt-2 text-xs text-[var(--color-text-muted)]">
                <span className="font-medium text-[var(--color-text)]">{prompt.tunnelId}</span> needs you to sign in
                before it can connect.
              </p>

              {prompt.url && (
                <p className="mt-3 break-all font-[var(--font-mono)] text-xs text-[var(--color-text-muted)]">
                  {prompt.url}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {prompt.url && <OpenBrowserButton url={prompt.url} />}
                {prompt.code && <CopyCodeButton code={prompt.code} />}
              </div>

              <div className="mt-4 flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
                <Spinner label="Waiting for sign-in" />
                Waiting for sign-in to complete…
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => void handleCancel()}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" onClick={() => void start(prompt.tunnelId)}>
                  Retry
                </Button>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
