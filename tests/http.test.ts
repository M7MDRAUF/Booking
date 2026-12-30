import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { start } from '../server/http'
import { fixture, stay } from './fixture'
const testCode = randomUUID()
test('access boundaries, validation, retries and manager edits through HTTP', async (t) => {
  const db = await fixture(t)
  const app = await start(db, 0, testCode)
  t.after(async () => {
    await app.close()
  })
  const url = (await app.getUrl()) + '/api/'
  const send = (
    route: string,
    cookie = '',
    body?: unknown,
    method = body ? 'POST' : 'GET',
    key = randomUUID(),
  ) =>
    fetch(url + route, {
      method,
      headers: {
        'X-Rihal': 'suite',
        cookie,
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  assert.equal((await fetch(url + 'init')).status, 403)
  const cat = await send('init')
  const cookie = cat.headers.get('set-cookie')!.split(';')[0]
  assert.match(cat.headers.get('set-cookie')!, /HttpOnly/i)
  assert.equal((await send('offers?arrival=invalid')).status, 400)
  assert.equal((await send('quotes', cookie, { ...stay, hotel: 7 })).status, 400)
  const q = await (await send('quotes', cookie, stay)).json()
  assert.equal((await send('holds', cookie + 'bad', { id: q.id })).status, 404)
  const key = randomUUID()
  const a = await (await send('holds', cookie, { id: q.id }, 'POST', key)).json()
  assert.equal((await (await send('holds', cookie, { id: q.id }, 'POST', key)).json()).id, a.id)
  const path = 'reservations/' + a.id
  assert.equal((await send(path + '/confirm', '', {})).status, 404)
  const confirm = await (await send(path + '/confirm', cookie, {})).json()
  assert.match(confirm.ref, /^RH-/)
  assert.equal((await (await send(path + '/confirm', cookie, {})).json()).ref, confirm.ref)
  assert.equal((await send('admin/1/calendar', cookie)).status, 403)
  assert.equal((await send('admin/login', cookie, { code: testCode })).status, 201)
  assert.equal((await send('admin/2/calendar', cookie)).status, 403)
  const cal = await (await send('admin/1/calendar?kind=1&day=' + stay.arrival, cookie)).json()
  assert.equal(cal.days[0].occupied, 1)
  const edit = { ...cal.days[0], capacity: 0 }
  assert.equal((await send('admin/1/calendar', cookie, edit, 'PATCH')).status, 409)
  assert.equal((await send('admin/1/calendar', cookie, { ...edit, capacity: 1 }, 'PATCH')).status, 200)
  assert.equal((await send('admin/logout', cookie, {})).status, 201)
  assert.equal((await send('admin/1/calendar', cookie)).status, 403)
  assert.equal((await send('demo/attempt/X', cookie, {})).status, 400)
  assert.equal((await send('demo/attempt/A', cookie, {})).status, 201)
  assert.equal((await send('demo/attempt/B', cookie, {})).status, 409)
  const demoId = (await (await send('demo', cookie)).json()).active.id
  assert.equal((await send('demo/finish/confirm', cookie, {})).status, 400)
  assert.equal((await send('demo/finish/confirm', cookie, { id: demoId })).status, 201)
  assert.equal((await (await send('demo', cookie)).json()).active.state, 'CONFIRMED')
  assert.equal((await send('demo/finish/reset', cookie, { id: demoId })).status, 201)
  assert.equal((await (await send('demo', cookie)).json()).active, null)
})
test('staff audit entries distinguish two authorized sessions', async (t) => {
  const db = await fixture(t)
  const app = await start(db, 0, testCode)
  t.after(async () => {
    await app.close()
  })
  const url = (await app.getUrl()) + '/api/'
  const request = async (route: string, cookie = '', data?: object, method = data ? 'POST' : 'GET') =>
    fetch(url + route, {
      method,
      headers: { 'X-Rihal': 'test', cookie, 'Content-Type': 'application/json' },
      body: data ? JSON.stringify(data) : undefined,
    })
  for (const i of [1, 2]) {
    const login = await request('admin/login', '', { code: testCode })
    const cookie = login.headers.get('set-cookie')!.split(';')[0]
    const info = await (await request('admin/1/calendar?kind=1&day=' + stay.arrival, cookie)).json()
    assert.equal(info.days[0].version, i)
    assert.equal(
      (await request('admin/1/calendar', cookie, { ...info.days[0], capacity: 4 + i }, 'PATCH')).status,
      200,
    )
  }
  const history = await db.query("select distinct actor from booking_event where action='EDIT'")
  assert.equal(history.rowCount, 2)
})
test('guest authorization expires on the server even when the client resends the cookie', async (t) => {
  const db = await fixture(t)
  const app = await start(db, 0, testCode)
  t.after(async () => {
    await app.close()
  })
  const url = (await app.getUrl()) + '/api/'
  const headers = { 'X-Rihal': 'test', 'Content-Type': 'application/json' }
  const resp = await fetch(url + 'quotes', { method: 'POST', headers, body: JSON.stringify(stay) })
  const cookie = resp.headers.get('set-cookie')!.split(';')[0]
  const quote = await resp.json()
  const expired = Date.now() + 31 * 86400000
  t.mock.method(Date, 'now', () => expired)
  const late = await fetch(url + 'holds', {
    method: 'POST',
    headers: { ...headers, cookie, 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({ id: quote.id }),
  })
  assert.equal(late.status, 404)
})
test('an expired race action cannot confirm a different hold', async (t) => {
  const db = await fixture(t)
  const app = await start(db, 0, testCode)
  t.after(async () => {
    await app.close()
  })
  const url = (await app.getUrl()) + '/api/demo/'
  const headers = { 'X-Rihal': 'test', 'Content-Type': 'application/json' }
  const first = await fetch(url + 'attempt/A', { method: 'POST', headers, body: '{}' })
  const cookie = first.headers.get('set-cookie')!.split(';')[0]
  const old = await first.json()
  await db.query('update reservation set expiry=clock_timestamp() where id=$1', [old.id])
  const second = await fetch(url + 'attempt/B', {
    method: 'POST',
    headers: { ...headers, cookie },
    body: '{}',
  })
  const next = await second.json()
  const stale = await fetch(url + 'finish/confirm', {
    method: 'POST',
    headers: { ...headers, cookie },
    body: JSON.stringify({ id: old.id }),
  })
  assert.equal(stale.status, 409)
  const {
    rows: [held],
  } = await db.query('select state from reservation where id=$1', [next.id])
  assert.equal(held.state, 'HELD')
})
