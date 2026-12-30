'use client'
import { useEffect, useState, useRef } from 'react'
import { CalendarCheck, CalendarDays, CheckCircle2, ArrowLeft } from 'lucide-react'
import type { Booking, Hotel, Offer } from '../shared'
import {
  ApiError,
  api,
  date,
  price,
  Location,
  Modal,
  Timer,
  policy,
  errorText,
  serverTime,
  Summary,
} from './ui'
const names = { HELD: 'On hold', CONFIRMED: 'Confirmed', CANCELLED: 'Cancelled', EXPIRED: 'Expired' }
export function Trips({ hotels, home }: { hotels: Hotel[]; home: () => void }) {
  const [list, set] = useState<Booking[]>()
  const [err, error] = useState('')
  const [notice, say] = useState('')
  const [busy, wait] = useState(false)
  const [retry, repeat] = useState('')
  const [modal, show] = useState<{ b: Booking; cancel: boolean }>()
  const [review, preview] = useState<{ id: string; key: string; offer: Offer }>()
  const request = useRef(0)
  const alt = review?.id === modal?.b.id ? review?.offer : undefined
  function forget() {
    request.current++
    preview(undefined)
  }
  const [a, start] = useState(''),
    [d, end] = useState('')
  const refresh = () =>
    api<Booking[]>('reservations')
      .then(set)
      .catch((e) => error(errorText(e)))
  useEffect(() => {
    void refresh()
  }, [])
  function close() {
    show(undefined)
    forget()
    error('')
  }
  async function act(b: Booking, op: string) {
    wait(true)
    say('')
    error('')
    try {
      const path = 'reservations/' + b.id + '/' + op
      if (op === 'preview') {
        const n = ++request.current
        const offer = await api<Offer>(path, { arrival: a, departure: d })
        if (n === request.current && offer.arrival === a && offer.departure === d)
          preview({ id: b.id, key: crypto.randomUUID(), offer })
        return
      }
      if (op === 'modify' && (!alt || !review || alt.arrival !== a || alt.departure !== d)) return
      const key = op === 'modify' ? review!.key : op + '-' + b.id
      const updated = await api<Booking>(
        path,
        op === 'modify' ? { arrival: alt!.arrival, departure: alt!.departure, total: alt!.total } : {},
        key,
      )
      set((last) => last?.map((r) => (r.id === b.id ? updated : r)))
      say(
        op === 'modify'
          ? 'Stay updated'
          : op === 'cancel'
            ? 'Booking cancelled'
            : 'Your stay is confirmed',
      )
      repeat('')
      close()
    } catch (e) {
      if (
        op === 'modify' &&
        e instanceof ApiError &&
        ['SOLD_OUT', 'PRICE_CHANGED', 'STALE'].includes(e.code)
      )
        forget()
      error(errorText(e))
      if (op === 'confirm') repeat(b.id)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="inner sub">
      <h1>My trips</h1>
      {notice && (
        <p className="success" role="status">
          <CheckCircle2 />
          {notice}
        </p>
      )}
      {err && !modal && (
        <div role="alert">
          {err}{' '}
          <button
            className="link"
            onClick={() => {
              error('')
              void refresh()
            }}
          >
            Refresh trips
          </button>
        </div>
      )}
      {list?.length === 0 && (
        <div className="empty">
          <CalendarCheck size={34} />
          <h2>No bookings yet</h2>
          <button className="primary" onClick={home}>
            Explore stays
            <ArrowLeft />
          </button>
        </div>
      )}
      {list?.map((b) => {
        const h = hotels.find((h) => h.id === b.offer.hotel)!
        const flex = b.offer.cancelUntil && Date.parse(b.offer.cancelUntil) > serverTime()
        return (
          <article className="trip" key={b.id}>
            <img src={'/photos/' + h.photos[0] + '.jpg'} alt={h.name} />
            <div>
              <div className="spread">
                <h2>{h.name}</h2>
                <span className={'badge ' + b.state}>{names[b.state]}</span>
              </div>
              <Location hotel={h} />
              <p>
                <CalendarDays size={17} />
                {date(b.offer.arrival)} – {date(b.offer.departure)} · {b.offer.label} ·{' '}
                {price(b.offer.total)}
              </p>
              <small>{policy(b.offer)}</small>
              {b.ref && (
                <p>
                  Booking reference <bdi className="ref">{b.ref}</bdi>
                </p>
              )}
              {b.state === 'HELD' ? (
                <>
                  <p>
                    <Timer expiry={b.expiry} end={refresh} /> Demo only · No payment required
                  </p>
                  <div className="tools">
                    <button disabled={busy} className="primary" onClick={() => act(b, 'confirm')}>
                      {retry === b.id ? 'Retry confirmation' : 'Confirm booking'}
                    </button>
                    <button disabled={busy} className="outline" onClick={() => act(b, 'cancel')}>
                      Release room
                    </button>
                  </div>
                </>
              ) : b.state === 'CONFIRMED' && flex ? (
                <div className="tools">
                  <button
                    className="outline"
                    onClick={() => {
                      start(b.offer.arrival)
                      end(b.offer.departure)
                      show({ b, cancel: false })
                    }}
                  >
                    Change dates
                  </button>
                  <button className="link danger" onClick={() => show({ b, cancel: true })}>
                    Cancel booking
                  </button>
                </div>
              ) : null}
            </div>
          </article>
        )
      })}
      {modal && (
        <Modal title={modal.cancel ? 'Cancel booking' : 'Change dates'} close={close}>
          {modal.cancel ? (
            <p>Your room will be released for all nights. There is no cancellation fee.</p>
          ) : (
            <>
              <label className="field">
                New check-in
                <input
                  type="date"
                  value={a}
                  onChange={(e) => {
                    start(e.target.value)
                    forget()
                    error('')
                  }}
                />
              </label>
              <label className="field">
                New check-out
                <input
                  type="date"
                  value={d}
                  onChange={(e) => {
                    end(e.target.value)
                    forget()
                    error('')
                  }}
                />
              </label>
              {alt && <Summary o={alt} />}
            </>
          )}
          {err && <p role="alert">{err}</p>}
          <button
            disabled={busy}
            className="primary"
            onClick={() => act(modal.b, modal.cancel ? 'cancel' : alt ? 'modify' : 'preview')}
          >
            {modal.cancel ? 'Yes, cancel booking' : alt ? 'Confirm changes' : 'Review new price'}
          </button>
        </Modal>
      )}
    </section>
  )
}
