import {forwardRef, type ButtonHTMLAttributes, type ReactNode} from 'react'
import {Tooltip} from './Tooltip'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required — icon-only controls must always have an accessible name. */
  label: string
  icon: ReactNode
  showTooltip?: boolean
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {label, icon, showTooltip = true, className = '', ...props},
  ref,
) {
  const button = (
    <button
      ref={ref}
      aria-label={label}
      className={`inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] transition-colors duration-[var(--motion-fast)] hover:bg-[var(--color-bg-sunken)] hover:text-[var(--color-text)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...props}
    >
      {icon}
    </button>
  )
  return showTooltip ? <Tooltip content={label}>{button}</Tooltip> : button
})
