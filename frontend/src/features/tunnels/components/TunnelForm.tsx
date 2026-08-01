import {Fragment, useEffect, useState, type ReactNode} from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import {VisuallyHidden} from '@radix-ui/react-visually-hidden'
import type {ProviderKind, TunnelInput, TunnelSnapshot} from '@/lib/backend'
import {backend} from '@/lib/backend'
import {Button} from '@/components/ui/Button'
import {Input} from '@/components/ui/Input'
import {basicsSchema, firstErrorPerField, type BasicsValues} from '@/lib/validation/tunnelSchema'
import {PROVIDER_KINDS, providerRegistry} from '@/features/providers/registry'

const STEPS = ['Basics', 'Provider', 'Reconnect', 'Review'] as const

function emptyBasics(): BasicsValues {
  return {
    id: '',
    displayName: '',
    environment: 'dev',
    tags: [],
    local: {host: '127.0.0.1', port: 0},
    remote: {host: '', port: 0},
    authProfileRef: '',
  }
}

function fromTunnel(tunnel: TunnelSnapshot): BasicsValues {
  return {
    id: tunnel.id,
    displayName: tunnel.displayName,
    environment: tunnel.environment as BasicsValues['environment'],
    tags: tunnel.tags,
    local: tunnel.local,
    remote: tunnel.remote,
    authProfileRef: tunnel.authProfileRef,
  }
}

export function TunnelForm({
  open,
  editing,
  onSubmit,
  onCancel,
}: {
  open: boolean
  editing: TunnelSnapshot | null
  onSubmit: (input: TunnelInput) => Promise<void>
  onCancel: () => void
}) {
  const [step, setStep] = useState(0)
  const [basics, setBasics] = useState<BasicsValues>(emptyBasics())
  const [tagsInput, setTagsInput] = useState('')
  const [providerKind, setProviderKind] = useState<ProviderKind>('awsssm')
  const [providerValues, setProviderValues] = useState<Record<string, string>>({})
  const [reconnect, setReconnect] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [portNote, setPortNote] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setStep(0)
    setErrors({})
    setSubmitError(null)
    setPortNote(null)
    if (editing) {
      setBasics(fromTunnel(editing))
      setTagsInput(editing.tags.join(', '))
      setProviderKind(editing.provider.kind)
      setProviderValues(providerRegistry[editing.provider.kind].values(editing.provider))
      setReconnect({
        baseDelayMs: editing.reconnect?.baseDelayMs?.toString() ?? '',
        maxDelayMs: editing.reconnect?.maxDelayMs?.toString() ?? '',
        stableResetMs: editing.reconnect?.stableResetMs?.toString() ?? '',
        readyGraceMs: editing.reconnect?.readyGraceMs?.toString() ?? '',
      })
    } else {
      setBasics(emptyBasics())
      setTagsInput('')
      setProviderKind('awsssm')
      setProviderValues({})
      setReconnect({})
    }
  }, [open, editing])

  function setBasicsField<K extends keyof BasicsValues>(key: K, value: BasicsValues[K]) {
    setBasics((b) => ({...b, [key]: value}))
  }

  async function checkPort(port: number) {
    if (!port) return
    try {
      const result = await backend.checkPortAvailability(port)
      setPortNote(result.available ? null : (result.reason ?? `Port ${port} is already in use.`))
    } catch {
      setPortNote(null) // real backend doesn't support this yet — fail open, don't block the form
    }
  }

  function validateBasics(): boolean {
    const candidate = {
      ...basics,
      tags: tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    }
    const result = basicsSchema.safeParse(candidate)
    setErrors(firstErrorPerField(result))
    return result.success
  }

  function validateProvider(): boolean {
    const descriptor = providerRegistry[providerKind]
    const nextErrors: Record<string, string> = {}
    for (const field of descriptor.fields) {
      if (field.required && !providerValues[field.name]?.trim()) {
        nextErrors[field.name] = `${field.label} is required`
      }
    }
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  function goNext() {
    if (step === 0 && !validateBasics()) return
    if (step === 1 && !validateProvider()) return
    setErrors({})
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  function goBack() {
    setErrors({})
    setStep((s) => Math.max(s - 1, 0))
  }

  function buildInput(): TunnelInput {
    return {
      id: basics.id,
      displayName: basics.displayName,
      environment: basics.environment,
      tags: tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      local: basics.local,
      remote: basics.remote,
      authProfileRef: basics.authProfileRef,
      provider: providerRegistry[providerKind].buildConfig(providerValues),
      reconnect: {
        baseDelayMs: reconnect.baseDelayMs ? Number(reconnect.baseDelayMs) : undefined,
        maxDelayMs: reconnect.maxDelayMs ? Number(reconnect.maxDelayMs) : undefined,
        stableResetMs: reconnect.stableResetMs ? Number(reconnect.stableResetMs) : undefined,
        readyGraceMs: reconnect.readyGraceMs ? Number(reconnect.readyGraceMs) : undefined,
      },
    }
  }

  async function handleSave() {
    setSubmitting(true)
    setSubmitError(null)
    try {
      await onSubmit(buildInput())
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const descriptor = providerRegistry[providerKind]

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onCancel()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[var(--z-overlay)] bg-black/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[var(--z-dialog)] max-h-[85vh] w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-bg-elevated)] p-5 shadow-[var(--shadow-md)]">
          <Dialog.Title className="text-sm font-semibold">
            {editing ? `Edit ${editing.displayName}` : 'Add tunnel'}
          </Dialog.Title>
          <VisuallyHidden asChild>
            <Dialog.Description>Multi-step form to configure a tunnel</Dialog.Description>
          </VisuallyHidden>

          <ol className="mt-3 flex items-center gap-2 text-xs text-[var(--color-text-muted)]" aria-label="Form steps">
            {STEPS.map((label, i) => (
              <li key={label} className="flex items-center gap-2">
                <span
                  aria-current={i === step ? 'step' : undefined}
                  className={`rounded-[var(--radius-full)] px-2 py-0.5 ${
                    i === step ? 'bg-[var(--color-accent)] text-white' : i < step ? 'text-[var(--color-accent)]' : ''
                  }`}
                >
                  {i + 1}. {label}
                </span>
                {i < STEPS.length - 1 && <span aria-hidden="true">›</span>}
              </li>
            ))}
          </ol>

          <div className="mt-4 flex flex-col gap-3">
            {step === 0 && (
              <>
                <Field label="ID" required error={errors.id}>
                  <Input
                    value={basics.id}
                    disabled={!!editing}
                    onChange={(e) => setBasicsField('id', e.target.value)}
                    placeholder="e.g. nebulous-db-dev"
                    invalid={!!errors.id}
                  />
                </Field>
                <Field label="Display name" required error={errors.displayName}>
                  <Input
                    value={basics.displayName}
                    onChange={(e) => setBasicsField('displayName', e.target.value)}
                    invalid={!!errors.displayName}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Environment" required>
                    <select
                      value={basics.environment}
                      onChange={(e) => setBasicsField('environment', e.target.value as BasicsValues['environment'])}
                      className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-transparent px-2.5 py-1.5 text-sm"
                    >
                      <option value="dev">dev</option>
                      <option value="stage">stage</option>
                      <option value="prod">prod</option>
                    </select>
                  </Field>
                  <Field label="Tags (comma-separated)">
                    <Input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Local host">
                    <Input
                      mono
                      value={basics.local.host}
                      onChange={(e) => setBasicsField('local', {...basics.local, host: e.target.value})}
                    />
                  </Field>
                  <Field label="Local port" required error={errors['local.port'] ?? portNote ?? undefined}>
                    <Input
                      mono
                      type="number"
                      value={basics.local.port || ''}
                      invalid={!!errors['local.port']}
                      onChange={(e) => setBasicsField('local', {...basics.local, port: Number(e.target.value)})}
                      onBlur={() => void checkPort(basics.local.port)}
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Remote host" required error={errors['remote.host']}>
                    <Input
                      mono
                      value={basics.remote.host}
                      invalid={!!errors['remote.host']}
                      onChange={(e) => setBasicsField('remote', {...basics.remote, host: e.target.value})}
                    />
                  </Field>
                  <Field label="Remote port" required error={errors['remote.port']}>
                    <Input
                      mono
                      type="number"
                      value={basics.remote.port || ''}
                      invalid={!!errors['remote.port']}
                      onChange={(e) => setBasicsField('remote', {...basics.remote, port: Number(e.target.value)})}
                    />
                  </Field>
                </div>
                <Field label="Auth profile" required error={errors.authProfileRef}>
                  <Input
                    value={basics.authProfileRef}
                    invalid={!!errors.authProfileRef}
                    onChange={(e) => setBasicsField('authProfileRef', e.target.value)}
                  />
                </Field>
              </>
            )}

            {step === 1 && (
              <>
                <Field label="Provider" required>
                  <select
                    value={providerKind}
                    onChange={(e) => {
                      setProviderKind(e.target.value as ProviderKind)
                      setProviderValues({})
                    }}
                    disabled={!!editing}
                    className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-transparent px-2.5 py-1.5 text-sm"
                  >
                    {PROVIDER_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {providerRegistry[kind].label}
                        {!providerRegistry[kind].backedByRealServer ? ' (preview only)' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
                {!descriptor.backedByRealServer && (
                  <p className="rounded-[var(--radius-md)] bg-[var(--color-accent-soft)] p-2 text-xs">
                    {descriptor.label} isn't wired to the real backend yet — this works against the preview/mock
                    experience so the UI is ready when it lands. See docs/BACKEND_CONTRACTS.md.
                  </p>
                )}
                {descriptor.fields.map((field) => (
                  <Field
                    key={field.name}
                    label={field.label}
                    required={field.required}
                    error={errors[field.name]}
                    help={field.helpText}
                  >
                    <Input
                      type={field.type}
                      placeholder={field.placeholder}
                      value={providerValues[field.name] ?? ''}
                      invalid={!!errors[field.name]}
                      onChange={(e) => setProviderValues((v) => ({...v, [field.name]: e.target.value}))}
                    />
                  </Field>
                ))}
              </>
            )}

            {step === 2 && (
              <>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Leave blank to use the supervisor's defaults (1s base delay, 30s max, resets after 30s stable).
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Base delay (ms)">
                    <Input
                      type="number"
                      value={reconnect.baseDelayMs ?? ''}
                      onChange={(e) => setReconnect((r) => ({...r, baseDelayMs: e.target.value}))}
                    />
                  </Field>
                  <Field label="Max delay (ms)">
                    <Input
                      type="number"
                      value={reconnect.maxDelayMs ?? ''}
                      onChange={(e) => setReconnect((r) => ({...r, maxDelayMs: e.target.value}))}
                    />
                  </Field>
                  <Field label="Stable reset (ms)">
                    <Input
                      type="number"
                      value={reconnect.stableResetMs ?? ''}
                      onChange={(e) => setReconnect((r) => ({...r, stableResetMs: e.target.value}))}
                    />
                  </Field>
                  <Field label="Ready grace (ms)">
                    <Input
                      type="number"
                      value={reconnect.readyGraceMs ?? ''}
                      onChange={(e) => setReconnect((r) => ({...r, readyGraceMs: e.target.value}))}
                    />
                  </Field>
                </div>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Health checks beyond connection state aren't configurable yet — see docs/BACKEND_CONTRACTS.md.
                </p>
              </>
            )}

            {step === 3 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-[var(--color-text-muted)]">ID</dt>
                <dd className="font-[var(--font-mono)]">{basics.id}</dd>
                <dt className="text-[var(--color-text-muted)]">Name</dt>
                <dd>{basics.displayName}</dd>
                <dt className="text-[var(--color-text-muted)]">Environment</dt>
                <dd>{basics.environment}</dd>
                <dt className="text-[var(--color-text-muted)]">Local</dt>
                <dd className="font-[var(--font-mono)]">
                  {basics.local.host}:{basics.local.port}
                </dd>
                <dt className="text-[var(--color-text-muted)]">Remote</dt>
                <dd className="font-[var(--font-mono)]">
                  {basics.remote.host}:{basics.remote.port}
                </dd>
                <dt className="text-[var(--color-text-muted)]">Provider</dt>
                <dd>{descriptor.label}</dd>
                {descriptor.fields.map((f) => (
                  <Fragment key={f.name}>
                    <dt className="text-[var(--color-text-muted)]">{f.label}</dt>
                    <dd className="font-[var(--font-mono)]">{providerValues[f.name] || '—'}</dd>
                  </Fragment>
                ))}
              </dl>
            )}

            {submitError && <p className="text-xs text-[var(--color-status-danger)]">{submitError}</p>}

            <div className="mt-2 flex justify-between gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
                Cancel
              </Button>
              <div className="flex gap-2">
                {step > 0 && (
                  <Button type="button" variant="secondary" size="sm" onClick={goBack}>
                    Back
                  </Button>
                )}
                {step < STEPS.length - 1 ? (
                  <Button type="button" variant="primary" size="sm" onClick={goNext}>
                    Next
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleSave()}
                  >
                    {submitting ? 'Saving…' : editing ? 'Save changes' : 'Add tunnel'}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Field({
  label,
  required,
  error,
  help,
  children,
}: {
  label: string
  required?: boolean
  error?: string
  help?: string
  children: ReactNode
}) {
  return (
    <label className="block text-xs">
      <span className="mb-1 block font-medium text-[var(--color-text-muted)]">
        {label}
        {required && <span style={{color: 'var(--color-status-danger)'}}> *</span>}
      </span>
      {children}
      {error && <span className="mt-1 block text-[var(--color-status-danger)]">{error}</span>}
      {!error && help && <span className="mt-1 block text-[var(--color-text-muted)]">{help}</span>}
    </label>
  )
}
