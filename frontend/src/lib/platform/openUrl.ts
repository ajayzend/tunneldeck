/**
 * Opens a URL in the user's actual OS browser. Inside the real Wails
 * webview, `window.open` would try to spawn another in-app webview
 * window rather than the OS default browser — which defeats the point of
 * the device-code/Idaptive flow, so we must use Wails' BrowserOpenURL
 * runtime call there. Falls back to window.open for the mock/browser
 * preview context (Vite dev, Vitest, Playwright), where there's no Wails
 * runtime and no such concern.
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (typeof window !== 'undefined' && 'go' in window) {
    const {BrowserOpenURL} = await import('../../../wailsjs/runtime/runtime')
    BrowserOpenURL(url)
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}
