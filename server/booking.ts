import type { Pool, PoolClient } from 'pg'
import { tx, type Db } from './db'
import { current, Problem } from './offers'
import { nights, type Booking, type Choice, type Offer } from '../shared'

export const fields = 'id,ref,offer,created,expiry,state'
export async function event(c: Db, scope: string, actor: string, action: string, detail: object) {
  await c.query('insert into booking_event(scope,actor,action,detail) values ($1,$2,$3,$4)', [
    scope,
    actor,
    action,
    detail,
  ])
}
async function once(
  db: Pool,
  user: string,
  key: string,
  op: string,
  input: object,
  fn: (c: PoolClient) => Promise<Booking>,
) {
  return tx(db, async (c) => {
    const k = [user, op, key]
    const claimed = await c.query(
      'insert into request_result(owner,op,key,input) values($1,$2,$3,$4) on conflict do nothing',
      [...k, input],
    )
    if (!claimed.rowCount) {
      const {
        rows: [r],
      } = await c.query(
        'select result,input=$4::jsonb same from request_result where owner=$1 and op=$2 and key=$3',
        [...k, input],
      )
      if (!r.same) throw new Problem(409, 'KEY_REUSED')
      return r.result as Booking
    }
    const b = await fn(c)
    return (
      await c.query(
        'update request_result set result=$4 where owner=$1 and op=$2 and key=$3 returning result',
        [...k, b],
      )
    ).rows[0].result as Booking
  })
}
async function lockDays(c: PoolClient, o: Choice, other?: Choice) {
  // Include checkout for its departure restriction. Always acquire the union in order.
  const r = await c.query(
    `select night from inventory_day where hotel=$1 and kind=$2
 and (night between $3 and $4 or night between $5 and $6)
 order by night for update`,
    [o.hotel, o.kind, o.arrival, o.departure, other?.arrival, other?.departure],
  )
  for (const item of other ? [o, other] : [o]) {
    if (
      r.rows.filter((d) => d.night >= item.arrival && d.night <= item.departure).length !==
      nights(item.arrival, item.departure) + 1
    )
      throw new Problem(409, 'SOLD_OUT')
  }
}
async function clock(c: Db): Promise<Date> {
  return (await c.query('select clock_timestamp() t')).rows[0].t
}
async function lines(c: Db, id: string, o: Offer) {
  await c.query(
    `insert into reservation_night(booking,night,price)
 select $1,night,price from jsonb_to_recordset($2::jsonb) as n(night date,price integer)`,
    [id, JSON.stringify(o.nights)],
  )
}
function verifyPrice(old: Offer, o: Offer) {
  if (old.total !== o.total || old.nights.some((d, i) => d.price !== o.nights[i].price))
    throw new Problem(409, 'PRICE_CHANGED')
}
export async function saveHold(
  c: PoolClient,
  user: string,
  scope: string,
  item: Choice,
  quoted?: { offer: Offer; expiry: Date },
) {
  await lockDays(c, item)
  const time = await clock(c)
  if (quoted && quoted.expiry <= time) throw new Problem(410, 'QUOTE_EXPIRED')
  const offer = await current(c, item, scope, time)
  if (quoted) verifyPrice(quoted.offer, offer)
  const {
    rows: [b],
  } = await c.query<Booking>(
    `insert into reservation(owner,scope,hotel,kind,arrival,departure,state,offer,expiry)
 values($1,$2,$3,$4,$5,$6,'HELD',$7,$8::timestamptz+interval '30 seconds') returning ` + fields,
    [user, scope, item.hotel, item.kind, item.arrival, item.departure, offer, time],
  )
  await lines(c, b.id, offer)
  await event(c, scope, user, 'HELD', { id: b.id })
  return b
}
export function hold(db: Pool, user: string, key: string, id: string) {
  return once(db, user, key, 'hold', { id }, async (c) => {
    const {
      rows: [q],
    } = await c.query('select offer,expiry from quote where id=$1 and owner=$2', [id, user])
    if (!q) throw new Problem(404, 'NOT_FOUND')
    return saveHold(c, user, 'public', q.offer, q)
  })
}
