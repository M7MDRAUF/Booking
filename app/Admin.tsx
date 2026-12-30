'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { KeyRound, LogOut } from 'lucide-react'
import { type Calendar, type DayEdit, plus, today } from '../shared'
import { api, ApiError, date, price, errorText } from './ui'

export function Admin() {
  const [staff, auth] = useState<boolean>()
  const [error, fail] = useState('')
  const [success, note] = useState('')
  const [kind, select] = useState(1)
  const [day, setDay] = useState(plus(today(), 7))
  const [data, update] = useState<Calendar>()
  const [d, edit] = useState<DayEdit>()
  const [busy, wait] = useState(false)
  const request = useRef(0)
  const read = useCallback(
    async (selected?: string) => {
      const current = ++request.current
      try {
        const v = await api<Calendar>('admin/1/calendar?kind=' + kind + '&day=' + day)
        if (current === request.current) {
          auth(true)
          update(v)
          edit(v.days.find((n) => n.night === selected) ?? v.days[0])
          return true
        }
      } catch (e) {
        if (current !== request.current) return
        if (e instanceof ApiError && e.code === 'FORBIDDEN') auth(false)
        else fail(errorText(e))
      }
    },
    [kind, day],
  )
  useEffect(() => {
    note('')
    fail('')
    edit(undefined)
    update(undefined)
    void read()
    return () => {
      request.current++
    }
  }, [read])
  const submit = async (path: string, body: object, method = 'POST') => {
    const op = ++request.current
    wait(true)
    note('')
    fail('')
    try {
      await api('admin/' + path, body, undefined, method)
      if (op !== request.current) return
      if (path === 'logout') {
        auth(false)
        edit(undefined)
        update(undefined)
      } else {
        const loaded = await read(d?.night)
        if (loaded && method === 'PATCH') note('Calendar updated')
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === 'FORBIDDEN') {
        auth(false)
        update(undefined)
        edit(undefined)
      }
      fail(errorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <section className="inner sub">
      <div className="spread">
        <h1>Hotel portal</h1>
        {staff && (
          <button className="outline" disabled={busy} onClick={() => submit('logout', {})}>
            <LogOut />
            Sign out
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {success && (
        <p role="status" className="success">
          {success}
        </p>
      )}
      {staff === false ? (
        <form
          className="panel formStack"
          onSubmit={(e) => {
            e.preventDefault()
            submit('login', { code: new FormData(e.currentTarget).get('code') })
          }}
        >
          <KeyRound />
          <h2>Staff access</h2>
          <p className="muted">Manage availability at Pearl Beach Resort.</p>
          <label className="field">
            Staff access code
            <input type="password" name="code" autoComplete="current-password" required />
          </label>
          <button className="primary" disabled={busy}>
            Sign in
          </button>
        </form>
      ) : (
        staff && (
          <>
            <p className="location">Pearl Beach Resort · Dubai, UAE</p>
            <h2>Room inventory</h2>
            <div className="tools">
              <label className="field">
                Room type
                <select disabled={busy} value={kind} onChange={(e) => select(+e.target.value)}>
                  <option value="1">Deluxe Room</option>
                  <option value="2">Family Suite</option>
                </select>
              </label>
              <label className="field">
                Week starting
                <input
                  type="date"
                  disabled={busy}
                  min={today()}
                  max={plus(today(), 364)}
                  value={day}
                  onChange={(e) => {
                    if (e.target.value && e.target.validity.valid) setDay(e.target.value)
                  }}
                />
              </label>
              <button
                className="outline"
                disabled={busy}
                onClick={() => {
                  note('')
                  fail('')
                  void read(d?.night)
                }}
              >
                Refresh
              </button>
            </div>
            <div className="week">
              {data?.days.map((n) => (
                <button
                  key={n.night}
                  disabled={busy}
                  aria-pressed={d?.night === n.night}
                  onClick={() => {
                    edit(n)
                    note('')
                    fail('')
                  }}
                >
                  <strong>{date(n.night)}</strong>
                  <small>{n.closed ? 'Closed' : n.capacity - n.occupied + ' available'}</small>
                  <span>{price(n.saver)}</span>
                </button>
              ))}
            </div>
            {d && (
              <form
                key={d.night + d.version + kind}
                className="panel editor"
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  submit(
                    '1/calendar',
                    {
                      ...d,
                      capacity: Number(f.get('capacity')),
                      saver: Math.round(Number(f.get('saver')) * 100),
                      flex: Math.round(Number(f.get('flex')) * 100),
                      closed: f.has('closed'),
                      no_departure: f.has('no_departure'),
                    },
                    'PATCH',
                  )
                }}
              >
                <h3>Edit {date(d.night)}</h3>
                <div className="tools">
                  {(['capacity', 'saver', 'flex'] as const).map((k, i) => (
                    <label className="field" key={k}>
                      {['Rooms for sale', 'Saver (USD)', 'Flexible (USD)'][i]}
                      <input
                        type="number"
                        required
                        name={k}
                        min={i ? 0.01 : 0}
                        max={i ? 100000 : 500}
                        step={i ? 0.01 : 1}
                        defaultValue={i ? d[k] / 100 : d[k]}
                      />
                    </label>
                  ))}
                </div>
                <div className="checks">
                  <label>
                    <input type="checkbox" name="closed" defaultChecked={d.closed} />
                    Close night
                  </label>
                  <label>
                    <input type="checkbox" name="no_departure" defaultChecked={d.no_departure} />
                    Block check-out
                  </label>
                </div>
                <button className="primary" disabled={busy}>
                  Save changes
                </button>
              </form>
            )}
            <h2>Recent bookings</h2>
            {!data?.bookings.length ? (
              <p>No bookings yet</p>
            ) : (
              data.bookings.map((b) => (
                <article className="panel spread" key={b.id}>
                  <div>
                    <strong>{b.ref || b.offer.label}</strong>
                    <p>
                      {b.offer.arrival} – {b.offer.departure}
                    </p>
                  </div>
                  <div>
                    {b.state} · {price(b.offer.total)}
                  </div>
                </article>
              ))
            )}
            <h2>Change history</h2>
            {!data?.events.length ? (
              <p>No changes yet</p>
            ) : (
              data.events.map((e) => (
                <p key={e.occurred}>
                  Staff session {e.staff} · {e.detail.night} · {e.detail.capacity} rooms · Saver{' '}
                  {price(e.detail.saver)} · Flexible {price(e.detail.flex)} ·{' '}
                  {new Date(e.occurred).toLocaleString('en-US')}
                </p>
              ))
            )}
          </>
        )
      )}
    </section>
  )
}
