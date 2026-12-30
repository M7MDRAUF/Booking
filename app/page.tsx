'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { FlaskConical, Compass, CalendarDays, Heart, UserRound, ArrowUpRight } from 'lucide-react'
import { type Hotel, type Offer } from '../shared'
import { Explore, defaultFilters, type Filters } from './Search'
import { api, errorText, Modal } from './ui'
import { Trips } from './Trips'
import { Demo } from './Demo'
import { Admin } from './Admin'
import { Detail } from './Detail'

const navigation = [
  ['explore', 'Explore', Compass],
  ['trips', 'My trips', CalendarDays],
  ['saved', 'Saved', Heart],
  ['lab', 'Race lab', FlaskConical],
] as const
function savedState() {
  const defaults = defaultFilters()
  let filters = defaults
  let favorites: number[] = []
  try {
    const parsed = JSON.parse(sessionStorage.getItem('filters') ?? 'null')
    if (
      parsed &&
      typeof parsed.city === 'string' &&
      typeof parsed.max === 'string' &&
      Array.isArray(parsed.amenities) &&
      parsed.amenities.every((x: unknown) => typeof x === 'string') &&
      [1, 2, 3, 4].includes(parsed.guests) &&
      [parsed.arrival, parsed.departure].every(
        (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)),
      ) &&
      parsed.arrival >= new Date().toISOString().slice(0, 10) &&
      parsed.departure > parsed.arrival
    )
      filters = parsed
  } catch {
    /* Ignore inaccessible or corrupt search history. */
  }
  try {
    const parsed = JSON.parse(localStorage.getItem('favorites') ?? '[]')
    if (Array.isArray(parsed)) favorites = parsed.filter(Number.isInteger)
  } catch {
    /* Saving favorites is optional. */
  }
  return { filters, favorites }
}
function logo() {
  return (
    <svg aria-hidden="true" width="39" height="42" viewBox="0 0 42 44" fill="none">
      <path fill="currentColor" d="M2 18 18 3q3-3 6 0l16 15v18q0 5-5 5H7q-5 0-5-5z" />
      <path d="M11 41V24a10 10 0 0 1 20 0v17" stroke="white" strokeWidth="3.8" />
      <path fill="white" d="m21 19 1.9 5.1L28 26l-5.1 1.9L21 33l-1.9-5.1L14 26l5.1-1.9z" />
    </svg>
  )
}
export default function Home() {
  const [profile, profileOpen] = useState(false)
  const [page, setPage] = useState('explore')
  const [hotels, load] = useState<Hotel[]>([])
  const [offers, results] = useState<Offer[]>([])
  const [favorites, save] = useState<number[]>([])
  const [f, setFilters] = useState<Filters>(defaultFilters)
  const [err, error] = useState('')
  const [busy, wait] = useState(true)
  const counter = useRef(0)
  const go = (view: string) => {
    location.hash = view
    setPage(view)
    window.scrollTo(0, 0)
  }
  const home = () => go('explore')
  const refresh = useCallback(async (value: Filters) => {
    const n = ++counter.current
    wait(true)
    error('')
    try {
      const data = await api<Offer[]>(
        'offers?' +
          new URLSearchParams({
            arrival: value.arrival,
            departure: value.departure,
            guests: String(value.guests),
          }),
      )
      if (n === counter.current) results(data)
    } catch (e) {
      if (n === counter.current) {
        error(errorText(e))
        results([])
      }
    } finally {
      if (n === counter.current) wait(false)
    }
  }, [])
  useEffect(() => {
    const sync = () => {
      setPage(location.hash.slice(1) || 'explore')
      window.scrollTo(0, 0)
    }
    sync()
    window.addEventListener('hashchange', sync)
    const saved = savedState()
    setFilters(saved.filters)
    save(saved.favorites)
    api<{ hotels: Hotel[] }>('init')
      .then(({ hotels }) => {
        load(hotels)
      })
      .catch((e) => error(errorText(e)))
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    if (hotels.length && (['saved', 'explore'].includes(page) || page.startsWith('hotel-')))
      void refresh(f)
  }, [hotels, f, page, refresh])
  const toggle = (id: number) => {
    const v = favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id]
    save(v)
    try {
      localStorage.setItem('favorites', JSON.stringify(v))
    } catch {
      /* Keep in memory only. */
    }
  }
  const h = hotels.find((h) => page === 'hotel-' + h.id)
  return (
    <>
      <header>
        <div className="inner nav">
          <button className="brand" onClick={home} aria-label="Rihal home">
            {logo()}Rihal
          </button>
          <nav aria-label="Main navigation">
            {navigation.map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => go(id)}
                aria-current={page === id || (id === 'explore' && !!h) ? 'page' : undefined}
              >
                <Icon size={19} />
                {label}
              </button>
            ))}
          </nav>
          <div className="tools navEnd">
            <button className="link" onClick={() => go('admin')}>
              Hotel portal
              <ArrowUpRight />
            </button>
            <button className="account" aria-label="Guest profile" onClick={() => profileOpen(true)}>
              <UserRound size={21} />
            </button>
          </div>
        </div>
      </header>
      {profile && (
        <Modal title="Guest profile" close={() => profileOpen(false)}>
          <p>
            You’re browsing as a guest. Your trips are linked to this browser for up to 30 days.
            Clearing cookies removes your access.
          </p>
          <button
            className="primary"
            onClick={() => {
              profileOpen(false)
              go('trips')
            }}
          >
            View my trips
          </button>
          <button
            className="outline"
            onClick={() => {
              profileOpen(false)
              go('saved')
            }}
          >
            View saved stays
          </button>
        </Modal>
      )}
      <main>
        {err && (
          <div role="alert" className="inner">
            {err}{' '}
            <button className="link" onClick={() => location.reload()}>
              Refresh
            </button>
          </div>
        )}
        {!hotels.length ? null : page === 'lab' ? (
          <Demo />
        ) : page === 'admin' ? (
          <Admin />
        ) : page === 'trips' ? (
          <Trips hotels={hotels} home={home} />
        ) : h ? (
          <Detail
            key={h.id}
            h={h}
            offers={offers}
            back={home}
            trips={() => go('trips')}
            reload={() => refresh(f)}
          />
        ) : (
          <Explore
            hotels={hotels}
            offers={offers}
            favorites={favorites}
            only={page === 'saved'}
            toggle={toggle}
            open={(h) => go('hotel-' + h.id)}
            loading={busy}
            value={f}
            submit={(v) => {
              setFilters(v)
              try {
                sessionStorage.setItem('filters', JSON.stringify(v))
              } catch {
                /* Keep in memory only. */
              }
              if (page === 'saved') home()
            }}
          />
        )}
      </main>
      <footer className="inner spread">
        <span>Rihal · Demo stays · No real payments</span>
        <button className="link" onClick={() => window.scrollTo(0, 0)}>
          Back to top <ArrowUpRight size={16} />
        </button>
      </footer>
    </>
  )
}
