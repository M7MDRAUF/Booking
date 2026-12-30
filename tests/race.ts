import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { start } from '../server/http'
import { sandbox, day, stay } from './fixture'
import { plus } from '../shared'

const size = 100
const maxPool = 108
const headers = { 'X-Rihal': 'benchmark', 'Content-Type': 'application/json' }
async function round(split: boolean) {
  const { db, name, clean } = await sandbox(maxPool)
  const app = await start(db, 0)
  const url = await app.getUrl()
  try {
    const version = (await db.query('show server_version')).rows[0].server_version
    const guests = await Promise.all(
      Array.from({ length: size }, async (_, i) => {
        const later = split && i % 2 === 1
        const data = {
          ...stay,
          kind: 2,
          plan: i % 2 ? 'saver' : 'flex',
          arrival: later ? day(12) : stay.arrival,
          departure: later ? day(15) : stay.departure,
        }
        const q = await fetch(url + '/api/quotes', {
          method: 'POST',
          headers,
          body: JSON.stringify(data),
        })
        assert.equal(q.status, 201)
        const cookie = q.headers.get('set-cookie')!.split(';')[0]
        const quote = await q.json()
        assert.equal(quote.offer.free, 1)
        return { id: quote.id, cookie, range: [data.arrival, data.departure] }
      }),
    )
    assert.equal(new Set(guests.map((g) => g.cookie)).size, size)
    const gate = await db.connect()
    await gate.query('begin')
    await gate.query(
      'select night from inventory_day where hotel=1 and kind=2 and night=$1 for update',
      [day(12)],
    )
    const begin = performance.now()
    const request = async (g: (typeof guests)[number], i: number) => {
      const r = await fetch(url + '/api/holds', {
        method: 'POST',
        headers: { ...headers, cookie: g.cookie, 'Idempotency-Key': randomUUID() },
        body: JSON.stringify({ id: g.id }),
        signal: AbortSignal.timeout(24000),
      })
      const body = await r.json()
      return {
        index: i,
        status: r.status,
        outcome: r.status === 201 ? body.state : body.error,
        ms: Math.round(performance.now() - begin),
        id: body.id,
      }
    }
    const all = Promise.allSettled(guests.map(request))
    let waiting = 0
    try {
      while (performance.now() - begin < 15500) {
        waiting = (
          await db.query(
            `select count(*)::int n from pg_stat_activity where application_name=$1 and state='active' and wait_event_type='Lock' and query like '%inventory_day%' and query ilike '%for update%'`,
            [name],
          )
        ).rows[0].n
        if (waiting === size) break
        await delay(10)
      }
    } finally {
      await gate.query('rollback')
      gate.release()
    }
    const elapsedToGate = Math.round(performance.now() - begin)
    const outcomes = await all
    const ms = Math.round(performance.now() - begin)
    const rows = outcomes.map((o) => {
      if (o.status === 'rejected') throw o.reason
      return o.value
    })
    const wins = rows.filter((r) => r.status === 201 && r.outcome === 'HELD')
    const conflicts = rows.filter((r) => r.status === 409 && r.outcome === 'SOLD_OUT')
    assert.equal(waiting, size, 'could not prove simultaneous lock waits')
    assert.equal(wins.length, 1)
    assert.equal(conflicts.length, size - 1)
    assert(ms < 30000)
    const records = (
      await db.query(
        'select id,state,arrival,departure,expiry>clock_timestamp() active from reservation',
      )
    ).rows
    assert.equal(records.length, 1)
    const winner = records[0]
    assert.equal(winner.id, wins[0].id)
    assert.equal(winner.active, true)
    assert.equal(winner.state, 'HELD')
    assert.deepEqual([winner.arrival, winner.departure], guests[wins[0].index].range)
    const nights = (await db.query('select night,booking from reservation_night order by night')).rows
    assert.deepEqual(
      nights,
      [0, 1, 2].map((i) => ({ booking: winner.id, night: plus(winner.arrival, i) })),
    )
    const foreign = await fetch(url + '/api/reservations/' + winner.id + '/confirm', {
      method: 'POST',
      headers: {
        ...headers,
        cookie: guests[(wins[0].index + 1) % size].cookie,
        'Idempotency-Key': randomUUID(),
      },
      body: '{}',
    })
    assert.equal(foreign.status, 404)
    return {
      scenario: split ? 'overlap-one-night' : 'same-stay',
      postgres: version,
      requests: size,
      evenRange: guests[0].range,
      oddRange: guests[1].range,
      concurrentWaiters: waiting,
      elapsedToGate,
      elapsedMs: ms,
      holds: wins.length,
      soldOut: conflicts.length,
      technicalErrors: size - wins.length - conflicts.length,
      stored: records.length,
      nights,
      otherGuestConfirmStatus: foreign.status,
      rows,
    }
  } finally {
    await app.close()
    await clean()
  }
}
async function main() {
  const report = {
    startedAt: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    maxPool,
    endpoint: 'POST /api/holds',
    note: 'Loopback. Total time includes deliberate synchronization on a shared night row. Independent empty booking schemas. Not throughput.',
    rounds: [await round(false), await round(true)],
  }
  await writeFile('docs/http-result.json', JSON.stringify(report, null, 2) + '\n')
  console.table(
    report.rounds.map(
      ({ scenario, concurrentWaiters, elapsedMs, holds, soldOut, technicalErrors, stored }) => ({
        scenario,
        concurrentWaiters,
        elapsedMs,
        holds,
        soldOut,
        technicalErrors,
        stored,
      }),
    ),
  )
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
