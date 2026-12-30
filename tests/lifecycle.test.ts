import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, day, stay } from './fixture'
import { quote } from '../server/offers'
import { hold, change, mine, preview } from '../server/booking'
test('ownership, confirm, lost response after deadline, change and cancel once', async (t) => {
  const db = await fixture(t)
  const q = await quote(db, 'a', stay)
  const b = await hold(db, 'a', 'k', q.id)
  await assert.rejects(change(db, 'b', 'k', b.id, 'confirm'), /NOT_FOUND/)
  const v = await change(db, 'a', 'conf', b.id, 'confirm')
  assert(v.ref)
  await db.query("update reservation set expiry=clock_timestamp()-interval '1 second'")
  assert.deepEqual(await change(db, 'a', 'conf', b.id, 'confirm'), v)
  assert.equal((await change(db, 'a', 'conf2', b.id, 'confirm')).ref, v.ref)
  assert.equal((await mine(db, 'b')).length, 0)
  const alt = await preview(db, 'a', b.id, { arrival: day(12), departure: day(15) })
  await db.query('update inventory_day set closed=true where night=$1', [day(14)])
  await assert.rejects(change(db, 'a', 'move', b.id, 'modify', alt), /SOLD_OUT/)
  assert.equal((await mine(db, 'a'))[0].offer.arrival, stay.arrival)
  await db.query('update inventory_day set closed=false')
  assert.equal((await change(db, 'a', 'move', b.id, 'modify', alt)).offer.arrival, day(12))
  assert.equal((await change(db, 'a', 'move', b.id, 'modify', alt)).offer.arrival, day(12))
  assert.equal((await db.query("select * from booking_event where action='MODIFIED'")).rowCount, 1)
  await change(db, 'a', 'c', b.id, 'cancel')
  await change(db, 'a', 'c2', b.id, 'cancel')
  assert.equal((await db.query("select * from booking_event where action='CANCELLED'")).rowCount, 1)
})
test('expiry without worker, reject first late confirmation, saver policy', async (t) => {
  const db = await fixture(t)
  const select = () => quote(db, 'a', { ...stay, plan: 'saver', kind: 2 })
  const b = await hold(db, 'a', 'h1', (await select()).id)
  await db.query('update reservation set expiry=clock_timestamp()')
  const b2 = await hold(db, 'a', 'h2', (await select()).id)
  await assert.rejects(change(db, 'a', 'c', b.id, 'confirm'), /HOLD_EXPIRED/)
  await change(db, 'a', 'c', b2.id, 'confirm')
  await assert.rejects(change(db, 'a', 'x', b2.id, 'cancel'), /POLICY/)
  assert.equal((await mine(db, 'a')).find((x) => x.id === b.id)?.state, 'EXPIRED')
})
