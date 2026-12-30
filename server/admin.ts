import { Controller, Inject, Get, Post, Patch, Req, Body, Param, Query } from '@nestjs/common'
import { timingSafeEqual } from 'node:crypto'
import type { Pool } from 'pg'
import { z } from 'zod'
import { tx } from './db'
import { Problem } from './offers'
import { event, displayFields } from './booking'
import type { Visitor } from './api'
import type { DayEdit } from '../shared'

const amount = z.number().int().min(1).max(10000000)
const schema = z.object({
  kind: z.number().int().min(1).max(2),
  night: z.iso.date(),
  version: z.number().int().positive(),
  capacity: z.number().int().min(0).max(500),
  closed: z.boolean(),
  no_departure: z.boolean(),
  flex: amount,
  saver: amount,
})
const occupancy = `select count(*)::int from reservation r where r.hotel=i.hotel and r.kind=i.kind and r.scope='public' and r.arrival<=i.night and r.departure>i.night and (r.state='CONFIRMED' or (r.state='HELD' and r.expiry>statement_timestamp()))`
export async function editDay(db: Pool, hotel: number, data: DayEdit, actor: string) {
  if (hotel !== 1) throw new Problem(403, 'FORBIDDEN')
  const d = schema.parse(data)
  const k = [hotel, d.kind, d.night]
  return tx(db, async (c) => {
    const {
      rows: [row],
    } = await c.query(
      'select version from inventory_day where hotel=$1 and kind=$2 and night=$3 for update',
      k,
    )
    if (!row) throw new Problem(404, 'NOT_FOUND')
    if (row.version !== d.version) throw new Problem(409, 'STALE')
    const {
      rows: [current],
    } = await c.query(
      'select (' + occupancy + ') as used from inventory_day i where hotel=$1 and kind=$2 and night=$3',
      k,
    )
    if (d.capacity < current.used) throw new Problem(409, 'CAPACITY')
    await c.query(
      'update inventory_day set capacity=$4,closed=$5,no_departure=$6,version=version+1 where hotel=$1 and kind=$2 and night=$3',
      [...k, d.capacity, d.closed, d.no_departure],
    )
    await c.query(
      "update rate_day set price=case plan when 'flex' then $4::int else $5::int end where hotel=$1 and kind=$2 and night=$3",
      [...k, d.flex, d.saver],
    )
    await event(c, 'public', 'staff:' + actor, 'EDIT', { ...d, hotel, version: d.version + 1 })
    return { ok: true }
  })
}
@Controller('api/admin')
export class Admin {
  constructor(
    @Inject('PG') private db: Pool,
    @Inject('STAFF_CODE') private staffCode: string,
  ) {}
  @Post('login') async login(@Req() r: Visitor, @Body('code') input: unknown) {
    const code = z.string().max(100).parse(input)
    const secret = Buffer.from(this.staffCode)
    if (Buffer.byteLength(code) !== secret.length || !timingSafeEqual(Buffer.from(code), secret))
      throw new Problem(401, 'AUTH')
    await this.db.query(
      "insert into staff_session values($1,now()+interval '2 hours') on conflict (actor) do update set expires=excluded.expires",
      [r.actor],
    )
    return { ok: true }
  }
  @Post('logout') async logout(@Req() r: Visitor) {
    await this.db.query('delete from staff_session where actor=$1', [r.actor])
    return { ok: true }
  }
  private async allowed(r: Visitor, id: string) {
    if (
      id !== '1' ||
      !(await this.db.query('select 1 from staff_session where actor=$1 and expires>now()', [r.actor]))
        .rowCount
    )
      throw new Problem(403, 'FORBIDDEN')
  }
  @Get(':id/calendar') async calendar(
    @Req() r: Visitor,
    @Param('id') id: string,
    @Query('day') date: string,
    @Query('kind') input: string,
  ) {
    await this.allowed(r, id)
    const kind = z.coerce.number().int().min(1).max(2).parse(input)
    const days = (
      await this.db.query(
        `select i.*,(${occupancy}) as occupied,f.price flex,s.price saver from inventory_day i
 join rate_day f using(hotel,kind,night) join rate_day s using(hotel,kind,night)
 where i.hotel=1 and i.kind=$1 and i.night>=$2 and f.plan='flex' and s.plan='saver'
 order by i.night limit 7`,
        [kind, z.iso.date().parse(date)],
      )
    ).rows
    const bookings = (
      await this.db.query(
        'select ' + displayFields + ' from reservation where hotel=1 order by created desc limit 50',
      )
    ).rows
    const events = (
      await this.db.query(
        "select occurred,detail,left(split_part(actor,':',2),8) as staff from booking_event where action='EDIT' and detail->>'hotel'='1' order by id desc limit 5",
      )
    ).rows
    return { days, bookings, events }
  }
  @Patch(':id/calendar') async update(
    @Req() r: Visitor,
    @Param('id') id: string,
    @Body() body: DayEdit,
  ) {
    await this.allowed(r, id)
    return editDay(this.db, Number(id), body, r.actor)
  }
}
