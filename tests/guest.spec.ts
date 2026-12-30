import { test, expect, type Page } from '@playwright/test'
import { day } from './fixture'
import AxeBuilder from '@axe-core/playwright'
async function openHotel(p: Page) {
  await p.goto('/')
  await expect(p.getByRole('heading', { name: 'Featured stays' })).toBeVisible()
  await p.getByRole('button', { name: 'View Pearl Beach Resort' }).click()
  await p.getByRole('button', { name: 'Choose Flexible rate' }).first().click()
  await p.getByRole('button', { name: 'Hold room' }).click()
  await expect(p.getByRole('button', { name: 'Confirm booking' })).toBeVisible()
}
test('dates, filters, favorite, keyboard, accessibility and mobile layout', async ({ page: p }) => {
  await p.goto('/')
  await expect(p.locator('article.hotel')).toHaveCount(6)
  expect(await p.locator('html').getAttribute('lang')).toBe('en')
  expect(await p.locator('body').innerText()).not.toMatch(/[\u0600-\u06ff]/)
  const catalog = await p.request.get('/api/init', { headers: { 'X-Rihal': 'check' } })
  expect(await catalog.text()).not.toMatch(/[\u0600-\u06ff]/)
  await p.getByRole('button', { name: 'Next photo' }).focus()
  await p.keyboard.press('Enter')
  await expect(p.locator('.slider')).toContainText('Dubai')
  const issues = (
    await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  ).violations
  expect(issues.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
  await p.getByRole('button', { name: /Save Pearl/ }).click()
  await p.getByRole('button', { name: 'Saved' }).click()
  await expect(p.locator('article.hotel')).toHaveCount(1)
  await p.reload()
  await expect(p.locator('article.hotel')).toHaveCount(1)
  await p.getByRole('button', { name: 'Explore' }).click()
  await p.getByLabel('Destination').fill('Dubai')
  await p.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(p.locator('article.hotel')).toHaveCount(2)
  await p.getByRole('button', { name: 'Filters' }).click()
  await p.getByRole('checkbox', { name: 'Beach' }).check()
  await p.getByRole('button', { name: 'Show results' }).click()
  await expect(p.locator('article.hotel')).toHaveCount(1)
  await p.getByLabel('Destination').fill('Bali')
  await p.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(p.getByText('No matching stays')).toBeVisible()
  await p.getByRole('button', { name: 'Clear filters' }).click()
  for (const width of [360, 768, 1440]) {
    await p.setViewportSize({ width, height: 860 })
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  }
})
test('lost confirmation response, reload, isolation, modification and cancellation', async ({
  page: p,
  browser,
}) => {
  await openHotel(p)
  await p.route(
    '**/confirm',
    async (route) => {
      await route.fetch()
      await route.abort()
    },
    { times: 1 },
  )
  await p.getByRole('button', { name: 'Confirm booking' }).click()
  await p.getByRole('button', { name: 'Retry confirmation' }).click()
  const ref = await p.locator('bdi.ref').first().innerText()
  expect(ref).toMatch(/^RH-/)
  await p.reload()
  await expect(p.getByText(ref)).toBeVisible()
  const other = await browser.newPage({ baseURL: 'http://127.0.0.1:3419' })
  await other.goto('/#trips')
  await expect(other.getByText('No bookings yet')).toBeVisible()
  await other.close()
  await p.getByRole('button', { name: 'Change dates' }).click()
  await p.getByLabel('New check-in').fill(day(28))
  await p.getByLabel('New check-out').fill(day(31))
  await p.getByText('Review new price').click()
  await p.getByText('Confirm changes').click()
  await expect(p.getByText('Stay updated')).toBeVisible()
  await p.getByRole('button', { name: 'Cancel booking' }).click()
  await p.getByRole('button', { name: 'Yes, cancel booking' }).click()
  await expect(p.getByText('Cancelled', { exact: true })).toBeVisible()
})
test('mobile checkout + exit hold', async ({ page: p }) => {
  await p.setViewportSize({ width: 375, height: 812 })
  await openHotel(p)
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await p.getByText('Release room').click()
  await expect(p.getByText('Cancelled', { exact: true }).first()).toBeVisible()
})

test('guest handles repricing and inventory errors before paying', async ({ page: p }) => {
  await p.goto('/')
  await p.getByRole('button', { name: 'View Pearl Beach Resort' }).click()
  for (const code of ['PRICE_CHANGED', 'SOLD_OUT']) {
    await p.getByRole('button', { name: 'Choose Flexible rate' }).first().click()
    await p.route('**/api/holds', (r) => r.fulfill({ status: 409, json: { error: code } }), {
      times: 1,
    })
    await p.getByRole('button', { name: 'Hold room' }).click()
    await expect(p.locator('main').getByRole('alert')).toContainText(
      code === 'PRICE_CHANGED' ? 'price has changed' : 'No rooms left',
    )
    await expect(p.getByRole('dialog')).not.toBeVisible()
  }
  await p.getByRole('button', { name: 'Browse alternatives' }).click()
  await expect(p.locator('article.hotel')).toHaveCount(6)
})
