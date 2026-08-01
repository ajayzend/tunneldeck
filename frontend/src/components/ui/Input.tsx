import {forwardRef, type InputHTMLAttributes} from 'react'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  mono?: boolean
  invalid?: boolean
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {mono = false, invalid = false, className = '', ...props},
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={`w-full rounded-[var(--radius-md)] border bg-transparent px-2.5 py-1.5 text-sm outline-none transition-colors focus:ring-2 focus:ring-[var(--color-accent)] ${
        invalid ? 'border-[var(--color-status-danger)]' : 'border-[var(--color-border)]'
      } ${mono ? 'font-[var(--font-mono)]' : ''} ${className}`}
      {...props}
    />
  )
})
