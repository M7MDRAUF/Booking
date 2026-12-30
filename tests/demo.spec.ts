import { test, expect } from '@playwright/test'
test('two real overlapping attempts, isolated visitors, reload, full expiry and retry', async ({
  page: p,
  browser,
}) => {
  const posts: string[] = []
  p.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/api/demo/')) posts.push(r.url())
  })
  await p.goto('/#lab')
  const go = p.getByRole('button', { name: 'Race for the last room' })
  await go.click()
  await expect(p.getByText('Won the room')).toHaveCount(1)
  await expect(p.getByText('Sold out', { exact: true })).toHaveCount(1)
  expect(new Set(posts).size).toBe(2)
  await p.reload()
  await expect(p.getByText('Won the room')).toBeVisible()
  const other = await browser.newPage({ baseURL: 'http://127.0.0.1:3419' })
  await other.goto('/#lab')
  await expect(other.getByText('No attempts yet')).toBeVisible()
  await expect(other.getByText('Available', { exact: true })).toHaveCount(5)
  await other.close()
  await expect(go).toBeEnabled({ timeout: 36000 })
  await expect(p.getByText('Available', { exact: true })).toHaveCount(5)
  await expect(p.locator('.events li')).toHaveCount(3)
  await go.click()
  await expect(p.locator('.events li')).toHaveCount(5)
  await expect(p.getByText('Won the room')).toHaveCount(1)
})
