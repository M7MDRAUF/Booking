import { test, expect, type Page } from '@playwright/test'
import { day } from './fixture'

async function staff(p: Page) {
  await p.goto('/#admin')
  await p.getByLabel('Staff access code').fill(process.env.RIHAL_TEST_CODE!)
  await p.getByRole('button', { name: 'Sign in' }).click()
  await expect(p.getByRole('heading', { name: 'Room inventory' })).toBeVisible()
}
function barrier() {
  let done!: () => void
  const ready = new Promise<void>((resolve) => {
    done = resolve
  })
  return { ready, done }
}
test('a delayed calendar cannot change the selected room or restore a logged-out dashboard', async ({
  page: p,
}) => {
  await staff(p)
  await expect(p.getByLabel('Rooms for sale')).toHaveValue('3')
  const captured = barrier(),
    release = barrier()
  await p.route(
    '**/calendar?*',
    async (r) => {
      const response = await r.fetch()
      captured.done()
      await release.ready
      await r.fulfill({ response })
    },
    { times: 1 },
  )
  await p.getByRole('button', { name: 'Refresh' }).click()
  await captured.ready
  await p.getByLabel('Room type').selectOption('2')
  await expect(p.getByLabel('Rooms for sale')).toHaveValue('1')
  const returned = p.waitForResponse((r) => r.url().includes('calendar?kind=1'))
  release.done()
  await (await returned).finished()
  const selected = p.locator('.week button').nth(2)
  await selected.click()
  await expect(p.getByLabel('Rooms for sale')).toHaveValue('1', { timeout: 2000 })
  await p.getByRole('button', { name: 'Save changes' }).click()
  await expect(p.getByText('Calendar updated')).toBeVisible()
  await expect(selected).toHaveAttribute('aria-pressed', 'true')
  const pending = barrier(),
    complete = barrier()
  await p.route(
    '**/calendar?*',
    async (r) => {
      const response = await r.fetch()
      pending.done()
      await complete.ready
      await r.fulfill({ response })
    },
    { times: 1 },
  )
  await p.getByRole('button', { name: 'Refresh' }).click()
  await pending.ready
  await p.getByRole('button', { name: 'Sign out' }).click()
  await expect(p.getByLabel('Staff access code')).toBeVisible()
  const completed = p.waitForResponse((r) => r.url().includes('calendar?kind=2'))
  complete.done()
  await (await completed).finished()
  await p.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await expect(p.getByLabel('Staff access code')).toBeVisible()
})
async function startChange(p: Page) {
  await p.goto('/')
  await p.getByRole('button', { name: 'View Ubud Garden Villas' }).click()
  await p.getByRole('button', { name: 'Choose Flexible rate' }).first().click()
  await p.getByRole('button', { name: 'Hold room' }).click()
  await p.getByRole('button', { name: 'Confirm booking' }).click()
  await p.getByRole('button', { name: 'Change dates' }).click()
  await p.getByLabel('New check-in').fill(day(43))
  await p.getByLabel('New check-out').fill(day(46))
}
test('do not approve stale dates after a late price preview', async ({ page: p }) => {
  await startChange(p)
  const captured = barrier(),
    release = barrier()
  await p.route(
    '**/preview',
    async (r) => {
      const response = await r.fetch()
      captured.done()
      await release.ready
      await r.fulfill({ response })
    },
    { times: 1 },
  )
  await p.getByText('Review new price').click()
  await captured.ready
  await p.getByLabel('New check-in').fill(day(50))
  await p.getByLabel('New check-out').fill(day(53))
  const response = p.waitForResponse('**/preview')
  release.done()
  await (await response).finished()
  await expect(p.getByText('Review new price')).toBeEnabled({ timeout: 2000 })
  await p.getByText('Review new price').click()
  await expect(p.getByText('Confirm changes')).toBeVisible()
})
test('a lost change response reuses the same intent and only changes the booking once', async ({
  page: p,
}) => {
  await startChange(p)
  await p.getByText('Review new price').click()
  const keys: string[] = []
  p.on('request', (r) => {
    if (r.url().endsWith('/modify')) keys.push(r.headers()['idempotency-key'])
  })
  await p.route(
    '**/modify',
    async (r) => {
      await r.fetch()
      await r.abort()
    },
    { times: 1 },
  )
  await p.getByText('Confirm changes').click()
  await expect(p.getByText(/Connection lost/)).toBeVisible()
  await p.getByText('Confirm changes').click()
  await expect(p.getByText('Stay updated')).toBeVisible()
  expect(keys).toHaveLength(2)
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
})
test('a price conflict forces a fresh review before a second date change', async ({ page: p }) => {
  await startChange(p)
  await p.getByText('Review new price').click()
  await p.route('**/modify', (r) => r.fulfill({ status: 409, json: { error: 'PRICE_CHANGED' } }), {
    times: 1,
  })
  await p.getByText('Confirm changes').click()
  await expect(p.getByText(/price has changed/)).toBeVisible()
  await expect(p.getByText('Review new price')).toBeVisible({ timeout: 2000 })
})
test('one missing race request does not appear as a sold-out response', async ({ page: p }) => {
  await p.goto('/#lab')
  await p.route('**/demo/attempt/B', (r) => r.abort())
  await p.getByText('Race for the last room').click()
  await expect(p.getByText('Won the room')).toBeVisible()
  await expect(p.getByText('Sold out', { exact: true })).toHaveCount(0, { timeout: 2000 })
  await p.reload()
  await expect(p.getByText('No result', { exact: true })).toBeVisible()
  await expect(p.locator('.events li')).toHaveCount(1)
})
test('saved items and search recover from obsolete browser storage', async ({ page: p }) => {
  await p.addInitScript(() => {
    sessionStorage.setItem('filters', '{"arrival":"invalid"}')
    localStorage.setItem('favorites', '{bad')
  })
  await p.goto('/')
  await expect(p.locator('article.hotel')).toHaveCount(6, { timeout: 2600 })
})
