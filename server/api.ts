import { Controller, Get, Post, Body, Param, Req, Query, Inject } from '@nestjs/common'
import type { Request } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { change, hold, mine, preview } from './booking'
import { search, quote, Problem } from './offers'
export type Visitor = Request & { actor: string }
export const key = (req: Visitor) => z.string().min(8).max(128).parse(req.headers['idempotency-key'])
export const uuid = (s: unknown) => z.uuid().parse(s)
const range = z.object({ arrival: z.iso.date(), departure: z.iso.date() })
@Controller('api')
export class Guest {
  constructor(@Inject('PG') readonly db: Pool) {}
  @Get('init') async start() {
    return {
      hotels: (
        await this.db.query(
          'select id,name,city,country,photos,rating,amenities,description,tz from hotel where id<>7 order by id',
        )
      ).rows,
    }
  }
  @Get('offers') offers(@Query() q: unknown) {
    return search(this.db, q)
  }
  @Post('quotes') quote(@Req() req: Visitor, @Body() body: unknown) {
    return quote(this.db, req.actor, body)
  }
  @Post('holds') save(@Req() req: Visitor, @Body('id') id: string) {
    return hold(this.db, req.actor, key(req), uuid(id))
  }
  @Get('reservations') list(@Req() req: Visitor) {
    return mine(this.db, req.actor)
  }
  @Post('reservations/:id/:op') update(
    @Req() r: Visitor,
    @Param('id') id: string,
    @Param('op') op: string,
    @Body() b: unknown,
  ) {
    if (op === 'preview') return preview(this.db, r.actor, uuid(id), range.parse(b))
    if (op === 'modify')
      return change(
        this.db,
        r.actor,
        key(r),
        uuid(id),
        op,
        range.extend({ total: z.number().int().positive() }).parse(b),
      )
    if (op === 'cancel' || op === 'confirm') return change(this.db, r.actor, key(r), uuid(id), op)
    throw new Problem(404, 'NOT_FOUND')
  }
}
