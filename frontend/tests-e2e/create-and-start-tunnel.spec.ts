import {test, expect} from '@playwright/test'

// Critical flow 1/6: create a tunnel through the multi-step form, save it,
// then start it and watch it reach "Connected". Runs against the mock
// adapter (see playwright.config.ts) since no Wails runtime is available
// under Playwright.
test('create a tunnel, save it, then start it', async ({page}) => {
  await page.goto('/')

  await page.getByRole('button', {name: '+ Add tunnel (N)'}).click()

  const dialog = page.getByRole('dialog', {name: 'Add tunnel'})
  await expect(dialog).toBeVisible()

  // Step 1: Basics
  await dialog.getByLabel('ID').fill('e2e-smoke-tunnel')
  await dialog.getByLabel('Display name').fill('E2E Smoke Tunnel')
  await dialog.getByLabel('Local port').fill('39876')
  await dialog.getByLabel('Remote host').fill('db.internal')
  await dialog.getByLabel('Remote port').fill('5432')
  await dialog.getByLabel('Auth profile').fill('e2e-test-profile')
  await dialog.getByRole('button', {name: 'Next'}).click()

  // Step 2: Provider (AWS SSM is the default selection)
  await dialog.getByLabel('AWS profile').fill('e2e-profile')
  await dialog.getByLabel('Region').fill('us-east-1')
  await dialog.getByLabel('Target (instance ID)').fill('mi-0e2e00000000000')
  await dialog.getByRole('button', {name: 'Next'}).click()

  // Step 3: Reconnect (leave defaults)
  await dialog.getByRole('button', {name: 'Next'}).click()

  // Step 4: Review — confirm the summary reflects what we entered, then save
  await expect(dialog.getByText('e2e-smoke-tunnel')).toBeVisible()
  await expect(dialog.getByText('E2E Smoke Tunnel')).toBeVisible()
  await dialog.getByRole('button', {name: 'Add tunnel'}).click()

  await expect(dialog).not.toBeVisible()

  const row = page.getByRole('row').filter({hasText: 'E2E Smoke Tunnel'})
  await expect(row).toBeVisible()
  await expect(row.getByText('Stopped')).toBeVisible()

  await row.getByRole('switch', {name: 'Start E2E Smoke Tunnel'}).click()

  await expect(row.getByText('Starting')).toBeVisible()
  await expect(row.getByText('Connected')).toBeVisible({timeout: 5000})
})
