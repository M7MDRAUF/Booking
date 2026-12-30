import { randomBytes } from 'node:crypto'
import type { TestContext } from 'node:test'
import { init, pool } from '../server/db'
export async function sandbox(max = 10) {
  const name = 'test_' + randomBytes(10).toString('hex')
  const db = pool(name, max)
  const clean = async () => {
    try {
      await db.query('drop schema if exists ' + name + ' cascade')
    } finally {
      await db.end()
    }
  }
  try {
    await init(db)
  } catch (e) {
    await clean()
    throw e
  }
  return { db, clean, name }
}
export async function fixture(t: TestContext) {
  const { db, clean } = await sandbox()
  t.after(clean)
  return db
}
export function day(n = 10) {
  return new Date(Date.now() + 86400000 * n).toISOString().slice(0, 10)
}
export const stay = { hotel: 1, kind: 1, plan: 'flex', arrival: day(), departure: day(13), guests: 2 }
