import {useState} from 'react'
import {PageHeader} from '@/components/layout/PageHeader'
import {Button} from '@/components/ui/Button'
import {EmptyState} from '@/components/ui/EmptyState'
import {redactSecrets} from '@/lib/formatting/redact'
import {useDiagnostics} from './useDiagnostics'

const REMEDIATION: Record<string, string> = {
  aws: 'Install the AWS CLI v2: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html',
  'session-manager-plugin':
    'Install the Session Manager plugin: https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html',
}

export function DiagnosticsScreen() {
  const {report, loading, error, reload} = useDiagnostics()
  const [copied, setCopied] = useState(false)

  function copyReport() {
    if (!report) return
    const lines = [
      `Platform: ${report.platform.os} (${report.platform.arch})`,
      `Config path: ${report.configPath}`,
      `Config valid: ${report.configValid ? 'yes' : 'no'}${report.configError ? ` — ${report.configError}` : ''}`,
      '',
      'Dependency checks:',
      ...report.checks.map(
        (c) => `  ${c.found ? '✓' : '✕'} ${c.name}${c.path ? ` (${c.path})` : ''}${c.error ? ` — ${c.error}` : ''}`,
      ),
      '',
      'Port conflicts:',
      ...(report.portConflicts.length
        ? report.portConflicts.map(
            (p) =>
              `  ${p.port}${p.tunnelId ? ` (used by ${p.tunnelId})` : ''}${p.processDescription ? ` — ${p.processDescription}` : ''}`,
          )
        : ['  none']),
    ]
    void navigator.clipboard.writeText(redactSecrets(lines.join('\n')))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Diagnostics"
        subtitle="Dependency checks, port conflicts, and configuration validity"
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={() => void reload()}>
              Refresh
            </Button>
            <Button size="sm" variant="primary" onClick={copyReport} disabled={!report}>
              {copied ? 'Copied' : 'Copy report'}
            </Button>
          </>
        }
      />

      <div className="flex-1 overflow-y-auto p-4">
        {loading && <EmptyState title="Running diagnostics…" />}
        {error && <EmptyState title="Couldn't run diagnostics" description={error} />}

        {report && (
          <div className="flex flex-col gap-5">
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Required binaries
              </h2>
              <ul className="space-y-2">
                {report.checks.map((check) => (
                  <li
                    key={check.name}
                    className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        style={{color: check.found ? 'var(--color-status-connected)' : 'var(--color-status-danger)'}}
                      >
                        {check.found ? '✓' : '✕'}
                      </span>
                      <span className="font-medium">{check.name}</span>
                      <span className="text-[var(--color-text-muted)]">{check.found ? 'found' : 'missing'}</span>
                    </div>
                    {check.path && (
                      <p className="mt-1 font-[var(--font-mono)] text-[var(--color-text-muted)]">{check.path}</p>
                    )}
                    {!check.found && (
                      <p className="mt-1 text-[var(--color-text-muted)]">
                        {REMEDIATION[check.name] ?? check.error ?? 'Install this dependency, then refresh diagnostics.'}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Local port conflicts
              </h2>
              {report.portConflicts.length === 0 ? (
                <p className="text-xs text-[var(--color-text-muted)]">No conflicts detected.</p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {report.portConflicts.map((conflict) => (
                    <li
                      key={conflict.port}
                      className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5"
                    >
                      Port <span className="font-[var(--font-mono)]">{conflict.port}</span>
                      {conflict.tunnelId && <> is configured for {conflict.tunnelId}</>}
                      {conflict.processDescription && <> — {conflict.processDescription}</>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Configuration
              </h2>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-[var(--color-text-muted)]">Path</dt>
                <dd className="font-[var(--font-mono)]">{report.configPath}</dd>
                <dt className="text-[var(--color-text-muted)]">Valid</dt>
                <dd
                  style={{color: report.configValid ? 'var(--color-status-connected)' : 'var(--color-status-danger)'}}
                >
                  {report.configValid ? 'Yes' : `No — ${report.configError ?? 'unknown error'}`}
                </dd>
              </dl>
            </section>

            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Platform
              </h2>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-[var(--color-text-muted)]">OS</dt>
                <dd>{report.platform.os}</dd>
                <dt className="text-[var(--color-text-muted)]">Architecture</dt>
                <dd>{report.platform.arch}</dd>
              </dl>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
