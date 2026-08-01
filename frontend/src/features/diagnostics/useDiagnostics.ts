import {useCallback, useEffect, useState} from 'react'
import {backend} from '@/lib/backend'
import type {DiagnosticsReport} from '@/lib/backend'

export function useDiagnostics() {
  const [report, setReport] = useState<DiagnosticsReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const result = await backend.getDiagnostics()
      setReport(result)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return {report, loading, error, reload}
}
