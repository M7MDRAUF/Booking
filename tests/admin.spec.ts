import { test, expect } from '@playwright/test'
test('hotel staff, version conflict, saved price, sign out', async ({ page: p }) => {
  await p.goto('/#admin')
  await p.getByLabel('Staff access code').fill('wrong-code')
  await p.getByText('Sign in').click()
  await expect(p.getByText('Incorrect access code.')).toBeVisible()
  await p.getByLabel('Staff access code').fill(process.env.RIHAL_TEST_CODE!)
  await p.getByText('Sign in').click()
  await expect(p.getByText('Room inventory')).toBeVisible()
  const second = await p.context().newPage()
  await second.goto('/#admin')
  await expect(second.getByText('Room inventory')).toBeVisible()
  await p.getByLabel('Flexible (USD)').fill('211')
  await p.getByText('Save changes').click()
  await expect(p.getByText('Calendar updated')).toBeVisible()
  await second.getByText('Save changes').click()
  await expect(second.getByText(/details changed/)).toBeVisible()
  await second.close()
  await p.reload()
  await expect(p.getByLabel('Flexible (USD)')).toHaveValue('211')
  await p.getByText('Sign out').click()
  await expect(p.getByText('Sign in')).toBeVisible()
})

test('a real manager update between quote and checkout requires renewed consent', async ({
  page,
  browser,
}) => {
  const staff = await browser.newPage({
    baseURL: 'http://127.0.0.1:3419',
    viewport: { width: 375, height: 812 },
  })
  await staff.goto('/#admin')
  await staff.getByLabel('Staff access code').fill(process.env.RIHAL_TEST_CODE!)
  await staff.getByText('Sign in').click()
  await expect(staff.getByLabel('Saver (USD)')).toBeVisible()
  expect(await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await page.goto('/')
  await page.getByRole('button', { name: 'View Pearl Beach Resort' }).click()
  await page.getByRole('button', { name: 'Choose Saver rate' }).first().click()
  await expect(page.getByText('Review your stay')).toBeVisible()
  await staff.getByLabel('Saver (USD)').fill('123')
  await staff.getByText('Save changes').click()
  await expect(staff.getByText('Calendar updated')).toBeVisible()
  await page.getByText('Hold room').click()
  await expect(page.getByText(/The price has changed/)).toBeVisible()
  await page.getByRole('button', { name: 'Choose Saver rate' }).first().click()
  await expect(page.getByText('$123', { exact: true })).toBeVisible()
  await staff.close()
})
