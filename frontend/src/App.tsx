import {ErrorBoundary} from './app/ErrorBoundary'
import {AppShell} from './app/AppShell'

export default function App() {
  return (
    <ErrorBoundary boundary="TunnelDeck">
      <AppShell />
    </ErrorBoundary>
  )
}
