import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, day, stay } from './fixture'
import { search, quote } from '../server/offers'
test('price snapshot, filters, calendar completeness and departure', async (t) => {
  const db = await fixture(t)
  await db.query(
    "update rate_day set price=(array[7000,9000,8000])[night-$1::date+1] where night>=$1 and night<$2 and hotel=1 and kind=1 and plan='flex'",
    [day(), day(13)],
  )
  const searchOne = async () =>
    (await search(db, stay)).find((o) => o.hotel === 1 && o.kind === 1 && o.plan === 'flex')
  assert.equal((await searchOne())?.total, 24000)
  const q = await quote(db, 'a', { ...stay, total: 1 })
  assert.equal(q.offer.total, 24000)
  assert.equal(q.offer.nights.length, 3)
  assert.equal((await search(db, { ...stay, guests: 5 })).length, 0)
  await assert.rejects(quote(db, 'a', { ...stay, arrival: day(13) }))
  await db.query('update inventory_day set no_departure=true where hotel=1 and kind=1 and night=$1', [
    day(13),
  ])
  assert.equal(await searchOne(), undefined)
  await db.query(
    'update inventory_day set no_departure=false,closed=(night=$1) where hotel=1 and kind=1',
    [day(11)],
  )
  assert.equal(await searchOne(), undefined)
  await db.query('update inventory_day set closed=false')
  await db.query('delete from rate_day where hotel=1 and kind=1 and night=$1', [day(11)])
  await db.query('delete from inventory_day where hotel=1 and kind=1 and night=$1', [day(11)])
  assert.equal(await searchOne(), undefined)
})
