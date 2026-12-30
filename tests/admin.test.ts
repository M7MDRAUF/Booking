import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, day, stay } from './fixture'
import { quote } from '../server/offers'
import { hold, change, mine } from '../server/booking'
import { editDay } from '../server/admin'
test('property, version, immutable price, capacity and two writers', async (t) => {
  const db = await fixture(t)
  const q = await quote(db, 'a', stay)
  const b = await hold(db, 'a', 'key', q.id)
  await change(db, 'a', 'c', b.id, 'confirm')
  const patch = {
    kind: 1,
    night: day(),
    version: 1,
    capacity: 2,
    flex: 11000,
    saver: 9900,
    closed: false,
    no_departure: false,
  }
  await assert.rejects(editDay(db, 2, patch, 'staff-a'), /FORBIDDEN/)
  await assert.rejects(editDay(db, 1, { ...patch, capacity: 0 }, 'staff-a'), /CAPACITY/)
  await editDay(db, 1, patch, 'staff-a')
  await assert.rejects(editDay(db, 1, patch, 'staff-a'), /STALE/)
  assert.equal((await mine(db, 'a'))[0].offer.total, q.offer.total)
  assert.equal((await db.query("select * from booking_event where action='EDIT'")).rowCount, 1)
  const q2 = await quote(db, 'a', { ...stay, kind: 2 })
  const result = await Promise.allSettled([
    hold(db, 'a', 'hold-2', q2.id),
    editDay(db, 1, { ...patch, kind: 2, capacity: 0 }, 'staff-a'),
  ])
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1)
})
