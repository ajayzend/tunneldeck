import {defineConfig, devices} from '@playwright/test'

// Runs against `vite preview` serving the SAME React app used by the desktop
// build, but with no Wails runtime present — lib/backend's adapter factory
// falls back to the mock adapter in that case (see src/lib/backend/index.ts).
// This exercises real UI/state logic without needing a compiled Wails
// binary, which Playwright cannot drive directly.
export default defineConfig({
  testDir: './tests-e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
  },
  projects: [{name: 'chromium', use: {...devices['Desktop Chrome']}}],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
