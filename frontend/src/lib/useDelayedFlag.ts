import {useEffect, useState} from 'react'

/** True only once `active` has been true continuously for `delayMs` — so
 * fast operations (<300ms) don't flash a spinner. */
export function useDelayedFlag(active: boolean, delayMs = 300): boolean {
  const [shown, setShown] = useState(false)

  useEffect(() => {
    if (!active) {
      setShown(false)
      return
    }
    const timer = setTimeout(() => setShown(true), delayMs)
    return () => clearTimeout(timer)
  }, [active, delayMs])

  return shown
}
