import { z } from 'zod'
import { nights, type Offer, type Quote, type Choice } from '../shared'
import type { Db } from './db'
export class Problem extends Error {
  constructor(
    public status: number,
    code: string,
  ) {
    super(code)
  }
}
export const dates = z
  .object({
    arrival: z.iso.date(),
    departure: z.iso.date(),
    guests: z.coerce.number().int().min(1).max(10),
  })
  .refine((d) => nights(d.arrival, d.departure) > 0 && nights(d.arrival, d.departure) <= 30)
const choice = dates.safeExtend({
  hotel: z.number().int().min(1).max(6),
  kind: z.number().int().min(1).max(2),
  plan: z.enum(['flex', 'saver']),
})
export async function search(
  db: Db,
  input: unknown,
  scope = 'public',
  target?: Choice,
  time?: Date,
  exclude?: string,
) {
  const d = dates.parse(input)
  const result = await db.query<Offer>(
    `
 WITH days AS (
  SELECT i.hotel,i.kind,i.night,t.label,i.capacity-(
   SELECT count(*) FROM reservation b WHERE b.scope=$4 AND b.hotel=i.hotel AND b.kind=i.kind
    AND b.arrival<=i.night AND i.night<b.departure AND b.id IS DISTINCT FROM $8::uuid
    AND (b.state='CONFIRMED' OR (b.state='HELD' AND b.expiry>coalesce($7::timestamptz,statement_timestamp())))
  ) AS free,h.tz
  FROM inventory_day i JOIN room_type t USING(hotel,kind) JOIN hotel h ON h.id=i.hotel
  JOIN inventory_day checkout ON checkout.hotel=i.hotel AND checkout.kind=i.kind AND checkout.night=$2
  WHERE i.night >=$1 AND i.night<$2 AND NOT i.closed AND NOT checkout.no_departure
    AND t.guests>=$3 AND ($1::date >= (statement_timestamp() AT TIME ZONE h.tz)::date)
    AND ((i.hotel=7)=($4<>'public'))
    AND ($5::int IS NULL OR i.hotel=$5) AND ($6::int IS NULL OR i.kind=$6)
 )
 SELECT d.hotel,d.kind,d.label,r.plan,min(d.free)::int free,sum(r.price)::int total,
 $1::date arrival,$2::date departure,$3::int guests,'USD' currency,0 fees,
 CASE WHEN r.plan='flex' THEN $1::date::timestamp AT TIME ZONE d.tz END AS "cancelUntil",
 json_agg(json_build_object('night',d.night,'price',r.price) ORDER BY d.night) nights
 FROM days d JOIN rate_day r USING(hotel,kind,night) WHERE NOT r.closed
 GROUP BY d.hotel,d.kind,d.label,d.tz,r.plan
 HAVING count(*)=$2::date-$1::date AND min(d.free)>0 ORDER BY total,d.hotel`,
    [d.arrival, d.departure, d.guests, scope, target?.hotel, target?.kind, time, exclude],
  )
  return JSON.parse(JSON.stringify(result.rows)) as Offer[]
}
export async function current(db: Db, item: Choice, scope = 'public', time?: Date, exclude?: string) {
  const o = (await search(db, item, scope, item, time, exclude)).find((r) => r.plan === item.plan)
  if (!o) throw new Problem(409, 'SOLD_OUT')
  return o
}
export async function quote(db: Db, owner: string, input: unknown) {
  const o = await current(db, choice.parse(input))
  return (
    await db.query<Quote>('insert into quote(owner,offer) values($1,$2) returning id,offer,expiry', [
      owner,
      o,
    ])
  ).rows[0]
}
