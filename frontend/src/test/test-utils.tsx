import type {ReactElement} from 'react'
import {render, type RenderOptions} from '@testing-library/react'
import {TooltipProvider} from '@/components/ui/Tooltip'

/** Wraps every render in the providers real app components assume exist
 * (currently just TooltipProvider, since IconButton/Tooltip require a
 * Radix Tooltip.Provider ancestor). Use this instead of RTL's raw
 * `render` for any component that (transitively) renders an IconButton. */
export function renderWithProviders(ui: ReactElement, options?: RenderOptions) {
  return render(<TooltipProvider>{ui}</TooltipProvider>, options)
}

export * from '@testing-library/react'
