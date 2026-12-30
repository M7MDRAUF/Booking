'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import { Flag, RotateCcw, UserRound, Check } from 'lucide-react'
import { type DemoState } from '../shared'
import { api, ApiError, Timer, errorText, date } from './ui'
const actions: Record<string, string> = {
  HELD: 'Room held for 30 seconds',
  EXPIRED: 'Hold expired · room released',
  SOLD_OUT: 'Request rejected · no vacancy',
  CONFIRMED: 'Booking confirmed',
  RESET: 'Demo reset',
}
export function Demo() {
  const [state, set] = useState<DemoState>()
  const [err, fail] = useState('')
  const [actionError, report] = useState('')
  const [busy, wait] = useState(false)
  const sequence = useRef(0)
  const refresh = useCallback(async () => {
    const n = ++sequence.current
    try {
      const v = await api<DemoState>('demo')
      if (n === sequence.current) {
        set(v)
        fail('')
      }
    } catch (e) {
      if (n === sequence.current) fail(errorText(e))
    }
  }, [])
  useEffect(() => {
    if (busy) return
    void refresh()
    const id = setInterval(() => {
      if (!document.hidden) void refresh()
    }, 1200)
    return () => clearInterval(id)
  }, [refresh, busy])
  const run = async (op?: string) => {
    wait(true)
    report('')
    sequence.current++
    try {
      if (op) await api('demo/finish/' + op, { id: state?.active?.id })
      else {
        const result = await Promise.allSettled(['A', 'B'].map((v) => api('demo/attempt/' + v, {})))
        for (const r of result)
          if (
            r.status === 'rejected' &&
            !(r.reason instanceof ApiError && r.reason.code === 'SOLD_OUT')
          )
            throw r.reason
      }
    } catch (e) {
      report(errorText(e))
    } finally {
      wait(false)
    }
  }
  const b = state?.active
  return (
    <section className="inner sub demo">
      <h1>Race lab</h1>
      <p className="muted">
        Two guests, one room. Both stays include the same night. This private demo uses real requests
        and resets when a hold expires.
      </p>
      {(err || actionError) && <p role="alert">{err || actionError}</p>}
      {state && (
        <>
          <div className="week labDays">
            {state.dates.slice(0, 5).map((v, i) => {
              const taken = b && v >= b.arrival && v < b.departure
              return (
                <div key={v} className={'panel ' + (taken ? 'taken' : '')}>
                  <strong>{date(v)}</strong>
                  <small>{i === 2 ? 'Shared night' : i < 2 ? 'Guest A' : 'Guest B'}</small>
                  <span>{taken ? (b.state === 'CONFIRMED' ? 'Booked' : 'On hold') : 'Available'}</span>
                </div>
              )
            })}
          </div>
          <div className="pair" aria-live="polite">
            {['A', 'B'].map((side, i) => (
              <article key={side} className="panel">
                <h2>
                  <UserRound /> Guest {side}
                </h2>
                <p>
                  {date(state.dates[2 * i])} – {date(state.dates[2 * i + 3])} · 3 nights ·{' '}
                  {i ? 'Saver' : 'Flexible'}
                </p>
                <span className="badge">
                  {b
                    ? b.owner === side
                      ? b.state === 'CONFIRMED'
                        ? 'Confirmed'
                        : 'Won the room'
                      : b.rejected === side
                        ? 'Sold out'
                        : 'No result'
                    : 'Ready to book'}
                </span>
              </article>
            ))}
          </div>
          <div className="tools">
            {b?.state === 'CONFIRMED' ? (
              <button className="outline" disabled={busy} onClick={() => run('reset')}>
                <RotateCcw />
                Reset demo
              </button>
            ) : (
              <>
                <button className="primary" disabled={busy || !!b} onClick={() => run()}>
                  <Flag />
                  Race for the last room
                </button>
                {b && (
                  <>
                    <button className="outline" disabled={busy} onClick={() => run('confirm')}>
                      <Check />
                      Confirm for guest {b.owner}
                    </button>
                    <Timer expiry={b.expiry} end={refresh} />
                  </>
                )}
              </>
            )}
          </div>
          <h2>Attempt history</h2>
          {state.events.length === 0 ? (
            <p className="muted">No attempts yet</p>
          ) : (
            <ol className="events">
              {state.events.map((e) => (
                <li key={e.id}>
                  <time>{new Date(e.occurred).toLocaleTimeString('en-US')}</time>
                  <strong>Guest {e.actor}</strong>
                  <span>{actions[e.action]}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  )
}
