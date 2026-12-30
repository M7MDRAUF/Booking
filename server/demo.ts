import { Controller, Get, Post, Body, Req, Inject, Param } from '@nestjs/common'
import type { Pool, PoolClient } from 'pg'
import { uuid, type Visitor } from './api'
import { tx } from './db'
import { event, saveHold } from './booking'
import { Problem } from './offers'
import { plus, today, type DemoState } from '../shared'

// A round belongs to one guest session. Serialize only that session's transitions.
async function round(c: PoolClient, scope: string) {
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))', [scope])
  const expired = await c.query(
    "update reservation set state='EXPIRED' where scope=$1 and state='HELD' and expiry<=clock_timestamp() returning owner,id",
    [scope],
  )
  for (const b of expired.rows) await event(c, scope, b.owner, 'EXPIRED', { id: b.id })
  return (
    (
      await c.query<NonNullable<DemoState['active']>>(
        `
 select owner,id,expiry,state,arrival,departure,
 (select actor from booking_event e where e.scope=r.scope and action='SOLD_OUT'
    and actor<>r.owner and detail->>'id'=r.id::text order by e.id desc limit 1) rejected
 from reservation r where scope=$1 and state in ('HELD','CONFIRMED')
 order by created desc limit 1`,
        [scope],
      )
    ).rows[0] ?? null
  )
}
const dates = (first = plus(today(), 7)) => Array.from({ length: 6 }, (_, i) => plus(first, i))
@Controller('api/demo')
export class Demo {
  constructor(@Inject('PG') private db: Pool) {}
  @Get() async state(@Req() r: Visitor) {
    const scope = 'lab:' + r.actor
    return tx(this.db, async (c) => {
      const active = await round(c, scope)
      const events = (
        await c.query(
          'select id,actor,action,occurred from booking_event where scope=$1 order by id desc limit 20',
          [scope],
        )
      ).rows
      const anchor = active ? plus(active.arrival, active.owner === 'A' ? 0 : -2) : undefined
      return { active, events, dates: dates(anchor) }
    })
  }
  @Post('attempt/:side') async attempt(@Req() r: Visitor, @Param('side') side: string) {
    if (!['A', 'B'].includes(side)) throw new Problem(400, 'INVALID')
    const scope = 'lab:' + r.actor
    const range = dates()
    const i = side === 'A' ? 0 : 2
    const item = {
      hotel: 7,
      kind: 1,
      plan: i ? 'saver' : 'flex',
      arrival: range[i],
      departure: range[i + 3],
      guests: 2,
    }
    const result = await tx(this.db, async (c) => {
      const active = await round(c, scope)
      if (active) {
        await event(c, scope, side, 'SOLD_OUT', { id: active.id })
        return null
      }
      return saveHold(c, side, scope, item)
    })
    if (!result) throw new Problem(409, 'SOLD_OUT')
    return result
  }
  @Post('finish/:op') async finish(
    @Req() r: Visitor,
    @Param('op') op: string,
    @Body('id') requested: string,
  ) {
    const id = uuid(requested)
    const scope = 'lab:' + r.actor
    if (!['confirm', 'reset'].includes(op)) throw new Problem(400, 'INVALID')
    const confirmed = op === 'confirm'
    return tx(this.db, async (c) => {
      const active = await round(c, scope)
      if (active?.id !== id) throw new Problem(409, 'STALE')
      const {
        rows: [b],
      } = await c.query(
        `update reservation set state=$1 where scope=$2 and state=$3 and id=$4
 and (state='CONFIRMED' or expiry>clock_timestamp()) returning id,owner`,
        [confirmed ? 'CONFIRMED' : 'CANCELLED', scope, confirmed ? 'HELD' : 'CONFIRMED', id],
      )
      if (!b) throw new Problem(409, 'STALE')
      await event(c, scope, b.owner, confirmed ? 'CONFIRMED' : 'RESET', { id: b.id })
      return { ok: true }
    })
  }
}
