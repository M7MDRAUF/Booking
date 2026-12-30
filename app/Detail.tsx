'use client'
import { useState } from 'react'
import { ArrowLeft, Check, Users } from 'lucide-react'
import { type Offer, type Hotel, type Quote, type Booking } from '../shared'
import {
  Summary,
  price,
  policy,
  planName,
  Location,
  Rating,
  api,
  Modal,
  date,
  errorText,
  ApiError,
} from './ui'
export function Detail({
  h,
  offers,
  back,
  trips,
  reload,
}: {
  h: Hotel
  offers: Offer[]
  back: () => void
  trips: () => void
  reload: () => void
}) {
  const [photo, show] = useState(0)
  const [q, review] = useState<Quote>()
  const [err, error] = useState('')
  const [busy, wait] = useState(false)
  async function choose(o: Offer) {
    wait(true)
    error('')
    try {
      const fresh = await api<Quote>('quotes', o)
      review(fresh)
      if (o.total !== fresh.offer.total) error('The price changed. Review the updated total.')
    } catch (e) {
      error(errorText(e))
      reload()
    } finally {
      wait(false)
    }
  }
  async function save() {
    if (!q) return
    wait(true)
    error('')
    try {
      await api<Booking>('holds', { id: q.id }, q.id)
      trips()
    } catch (e) {
      error(errorText(e))
      if (e instanceof ApiError) {
        review(undefined)
        reload()
      }
    } finally {
      wait(false)
    }
  }
  const choices = offers.filter((o) => o.hotel === h.id)
  return (
    <section className="inner sub">
      <button className="link" onClick={back}>
        <ArrowLeft />
        Back to stays
      </button>
      <div className="spread">
        <h1>{h.name}</h1>
        <Rating hotel={h} />
      </div>
      <Location hotel={h} />
      <div className="gallery">
        <img src={'/photos/' + h.photos[photo] + '.jpg'} alt={h.name} />
        <aside>
          {h.photos.map((v, i) => (
            <button
              key={v}
              onClick={() => show(i)}
              aria-pressed={photo === i}
              aria-label={'Photo ' + (i + 1)}
            >
              <img src={'/photos/' + v + '.jpg'} alt="" />
            </button>
          ))}
        </aside>
      </div>
      <p>{h.description}</p>
      <div className="tools">
        {h.amenities.map((a) => (
          <span className="badge" key={a}>
            <Check size={15} />
            {a}
          </span>
        ))}
      </div>
      <div className="spread sectionHead">
        <h2>Choose your room</h2>
        {choices[0] && (
          <small>
            {date(choices[0].arrival)} – {date(choices[0].departure)} · {choices[0].guests}
            {choices[0].guests === 1 ? ' guest' : ' guests'}
          </small>
        )}
      </div>
      {err && !q && (
        <div role="alert">
          {err}{' '}
          <button className="link" onClick={back}>
            Browse alternatives
          </button>
        </div>
      )}
      {!choices.length && <p>No rooms available for these dates.</p>}
      {choices.map((o) => (
        <article key={o.plan + o.kind} className="choice">
          <div>
            <h3>
              {o.label} · {planName(o.plan)}
            </h3>
            <small>{policy(o)}</small>
            <p className="location">
              <Users size={15} />
              Up to {o.kind === 1 ? 2 : 4} guests · Available: {o.free}
            </p>
          </div>
          <div>
            <strong>{price(o.total)}</strong>
            <small>
              {' '}
              / {o.nights.length}
              {o.nights.length === 1 ? ' night' : ' nights'}
            </small>
          </div>
          <button className="primary" disabled={busy} onClick={() => choose(o)}>
            Choose {planName(o.plan)}
          </button>
        </article>
      ))}
      {q && (
        <Modal
          title="Review your stay"
          close={() => {
            review(undefined)
            error('')
          }}
        >
          <h3>{h.name}</h3>
          <Summary o={q.offer} />
          <small>Your room will be held for 30 seconds. No payment is required.</small>
          {err && <div role="alert">{err}</div>}
          <button className="primary" disabled={busy} onClick={save}>
            Hold room
          </button>
        </Modal>
      )}
    </section>
  )
}
