import {Fragment} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import {VisuallyHidden} from '@radix-ui/react-visually-hidden'
import {SHORTCUT_HELP} from './useKeyboardShortcuts'

export function KeyboardHelpDialog({open, onClose}: {open: boolean; onClose: () => void}) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[var(--z-overlay)] bg-black/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[var(--z-dialog)] w-[90vw] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-5 shadow-[var(--shadow-md)]">
          <Dialog.Title className="text-sm font-semibold">Keyboard shortcuts</Dialog.Title>
          <VisuallyHidden asChild>
            <Dialog.Description>List of available keyboard shortcuts</Dialog.Description>
          </VisuallyHidden>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
            {SHORTCUT_HELP.map((s) => (
              <Fragment key={s.keys}>
                <dt>
                  <kbd className="rounded border border-[var(--color-border)] px-1.5 py-0.5 font-[var(--font-mono)]">
                    {s.keys}
                  </kbd>
                </dt>
                <dd className="text-[var(--color-text-muted)]">{s.description}</dd>
              </Fragment>
            ))}
          </dl>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
