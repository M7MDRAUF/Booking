'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X, Clock3, MapPin, Star } from 'lucide-react'
import type { Hotel, Offer } from '../shared'

const messages: Record<string, string> = {
  CAPACITY: 'Capacity cannot be less than active bookings.',
  INVALID: 'Check dates and guest count. Maximum stay is 30 nights.',
  SOLD_OUT: 'No rooms left for these dates. Choose new dates or browse other stays.',
  POLICY: 'This booking policy does not allow this change.',
  PRICE_CHANGED: 'The price has changed. Review the updated offer before continuing.',
  HOLD_EXPIRED: 'Your hold expired. The room is available again.',
  STALE: 'The details changed. Refresh and try again.',
  QUOTE_EXPIRED: 'This quote expired. Choose a new rate.',
  FORBIDDEN: 'Access denied.',
  NOT_FOUND: 'Booking not found.',
  AUTH: 'Incorrect access code.',
  LIMIT: 'Too many requests. Please try again later.',
  SERVER: 'Something went wrong. Please try again.',
}
export class ApiError extends Error {
  constructor(readonly code: string) {
    super(messages[code] || messages.SERVER)
  }
}
export async function api<T>(
  path: string,
  data?: unknown,
  key?: string,
  method = data ? 'POST' : 'GET',
): Promise<T> {
  const r = await fetch('/api/' + path, {
    method,
    cache: 'no-store',
    headers: {
      'X-Rihal': 'web',
      'Content-Type': 'application/json',
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  const v = await r.json().catch(() => ({}))
  if (!r.ok) throw new ApiError(r.status === 429 ? 'LIMIT' : v.error || 'SERVER')
  const timestamp = Number(r.headers.get('X-Server-Time'))
  if (timestamp) offset = timestamp - Date.now()
  return v as T
}
let offset = 0
export const serverTime = () => Date.now() + offset
export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Connection lost. Retry to recover your result.'
export const price = (v: number) => (
  <bdi dir="ltr">${(v / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}</bdi>
)
export function date(d: string) {
  return new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(d),
  )
}
export const planName = (p: string) => (p === 'flex' ? 'Flexible rate' : 'Saver rate')
export const policy = (o: Offer) =>
  o.cancelUntil
    ? 'Free cancellation before your arrival date in hotel local time'
    : 'Non-refundable and cannot be changed after confirmation'
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modalBody">
        <div className="spread">
          <h2>{title}</h2>
          <button className="round" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Location({ hotel: h }: { hotel: Hotel }) {
  return (
    <span className="location">
      <MapPin size={16} />
      {h.city}, {h.country}
    </span>
  )
}
export function Rating({ hotel: h }: { hotel: Hotel }) {
  return (
    <span className="rating">
      <Star size={16} fill="currentColor" />
      {h.rating}
    </span>
  )
}
export function Timer({ expiry, end }: { expiry: string; end?: () => void }) {
  const [now, set] = useState(serverTime)
  const left = Math.max(0, Math.ceil((Date.parse(expiry) - now) / 1000))
  const callback = useRef(end)
  useEffect(() => {
    callback.current = end
  })
  useEffect(() => {
    const t = setInterval(() => {
      const n = serverTime()
      set(n)
      if (n >= Date.parse(expiry)) {
        clearInterval(t)
        callback.current?.()
      }
    }, 200)
    return () => clearInterval(t)
  }, [expiry])
  return (
    <span className="timer">
      <Clock3 size={18} />
      {left ? 'Hold expires in ' + left + ' seconds' : 'Hold expired'}
    </span>
  )
}
export function Summary({ o }: { o: Offer }) {
  return (
    <>
      <p className="muted">
        {o.label} · {o.guests}
        {o.guests === 1 ? ' guest' : ' guests'} · {planName(o.plan)}
      </p>
      <div className="bill">
        {o.nights.map((n) => (
          <div className="spread" key={n.night}>
            <span>Night of {date(n.night)}</span>
            {price(n.price)}
          </div>
        ))}
        <div className="spread">
          <span>Additional fees</span>
          {price(o.fees)}
        </div>
        <strong className="spread">Total in USD {price(o.total)}</strong>
      </div>
      <small>{policy(o)}</small>
    </>
  )
}
