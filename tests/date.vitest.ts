import { test, expect } from 'vitest'
import { plus, nights, today } from '../shared'
test('inclusive arrival and exclusive departure across month, DST and leap day', () => {
  expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(nights('2028-02-28', '2028-03-01')).toBe(2)
  expect(plus('2028-02-28', 1)).toBe('2028-02-29')
  expect(plus('2028-12-31', 1)).toBe('2029-01-01')
  expect(nights('2027-03-13', '2027-03-16')).toBe(3)
})

test('English-only catalog, application UI and errors', async () => {
  const fs = await import('node:fs')
  const files = [
    'server/schema.sql',
    'shared.ts',
    ...['app', 'server'].flatMap((d) =>
      fs
        .readdirSync(d)
        .filter((f) => /\.tsx?$/.test(f))
        .map((f) => d + '/' + f),
    ),
  ]
  for (const file of files) expect(fs.readFileSync(file, 'utf8'), file).not.toMatch(/[\u0600-\u06ff]/)
})
