import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture'
import { init } from '../server/db'
test('seed is repeatable, inventory is shared by both plans and guarded', async (t) => {
  const db = await fixture(t)
  const total = async () => Number((await db.query('select count(*) n from inventory_day')).rows[0].n)
  const n = await total()
  assert(n > 720)
  await init(db)
  assert.equal(n, await total())
  assert.equal((await db.query('select count(*)::int n from rate_day')).rows[0].n, 2 * n)
  await assert.rejects(db.query('insert into inventory_day select * from inventory_day limit 1'), {
    code: '23505',
  })
  await assert.rejects(db.query('update inventory_day set capacity=-1'), { code: '23514' })
})
