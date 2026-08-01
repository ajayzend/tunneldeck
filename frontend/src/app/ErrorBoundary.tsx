import {Component, type ErrorInfo, type ReactNode} from 'react'
import {Button} from '@/components/ui/Button'

interface Props {
  children: ReactNode
  /** Label for what boundary this is, shown in the fallback and used to
   * scope where in the app the failure happened (e.g. "Tunnel dashboard"). */
  boundary: string
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {error: null}

  static getDerivedStateFromError(error: Error): State {
    return {error}
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.boundary}] render error`, error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm font-medium">{this.props.boundary} hit an unexpected error.</p>
          <p className="max-w-md text-xs text-[var(--color-text-muted)]">{this.state.error.message}</p>
          <Button variant="secondary" size="sm" onClick={() => this.setState({error: null})}>
            Try again
          </Button>
        </div>
      )
    }
    return this.props.children
  }
}
