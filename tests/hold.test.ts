import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, day, stay } from './fixture'
import { quote } from '../server/offers'
import { hold } from '../server/booking'
test('last room, independent rate plans, partial overlap and replay', async (t) => {
  const db = await fixture(t)
  const a = await quote(db, 'a', { ...stay, kind: 2 })
  const b = await quote(db, 'b', {
    ...stay,
    kind: 2,
    arrival: day(12),
    departure: day(15),
    plan: 'saver',
  })
  const calls = [() => hold(db, 'a', 'key1', a.id), () => hold(db, 'b', 'key2', b.id)]
  const r = await Promise.allSettled(calls.map((f) => f()))
  const ok = r.findIndex((i) => i.status === 'fulfilled')
  assert.notEqual(ok, -1)
  const loser = r[1 - ok]
  assert(loser.status === 'rejected' && loser.reason.message === 'SOLD_OUT')
  const won = r[ok]
  assert(won.status === 'fulfilled')
  assert.deepEqual(await calls[ok](), won.value)
  assert.equal((await db.query('select * from reservation_night')).rowCount, 3)
})
test('middle night, price change, duplicate concurrent request, owner and atomic rollback', async (t) => {
  const db = await fixture(t)
  const q = await quote(db, 'a', stay)
  await assert.rejects(hold(db, 'b', 'key1', q.id), /NOT_FOUND/)
  await db.query('update inventory_day set closed=true where night=$1', [day(11)])
  await assert.rejects(hold(db, 'a', 'key2', q.id), /SOLD_OUT/)
  await db.query('update inventory_day set closed=false')
  await db.query('update rate_day set price=price+1 where hotel=1 and kind=1')
  await assert.rejects(hold(db, 'a', 'key3', q.id), /PRICE_CHANGED/)
  assert.equal((await db.query('select * from reservation')).rowCount, 0)
  const q2 = await quote(db, 'a', stay)
  const both = await Promise.all([1, 2].map(() => hold(db, 'a', 'key4', q2.id)))
  assert.equal(both[0].id, both[1].id)
  await assert.rejects(hold(db, 'a', 'key4', q.id), /KEY_REUSED/)
  assert.equal((await db.query('select * from reservation')).rowCount, 1)
})
test('expired quote and a failed last write leave no hold, lines or consumed key', async (t) => {
  const db = await fixture(t)
  const old = await quote(db, 'a', stay)
  await db.query('update quote set expiry=clock_timestamp() where id=$1', [old.id])
  await assert.rejects(hold(db, 'a', 'intent', old.id), /QUOTE_EXPIRED/)
  const fresh = await quote(db, 'a', stay)
  // Only this disposable schema rejects the final audit insert.
  await db.query("alter table booking_event add constraint test_final_write check(action<>'HELD')")
  await assert.rejects(hold(db, 'a', 'intent', fresh.id), { code: '23514' })
  const {
    rows: [counts],
  } = await db.query(`select (select count(*)::int from reservation) bookings,
 (select count(*)::int from reservation_night) lines, (select count(*)::int from request_result) keys`)
  assert.deepEqual(counts, { bookings: 0, lines: 0, keys: 0 })
  await db.query('alter table booking_event drop constraint test_final_write')
  assert.equal((await hold(db, 'a', 'intent', fresh.id)).state, 'HELD')
})
