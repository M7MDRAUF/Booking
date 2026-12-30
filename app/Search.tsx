'use client'
import { useEffect, useState } from 'react'
import {
  Search,
  MapPin,
  CalendarDays,
  Users,
  Heart,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  ArrowDownUp,
  Check,
} from 'lucide-react'
import { plus, today, type Hotel, type Dates, type Offer } from '../shared'
import { date, price, Location, Rating, Modal } from './ui'
export type Filters = Dates & { city: string; max: string; amenities: string[] }
export const defaultFilters = (): Filters => ({
  city: '',
  guests: 2,
  arrival: plus(today(), 7),
  departure: plus(today(), 10),
  amenities: [],
  max: '',
})
const slides = [
  [6, 'Bali, Indonesia'],
  [0, 'Dubai, UAE'],
  [17, 'Ubud, Bali'],
] as const

export function SearchForm({
  value,
  submit,
  hotels,
}: {
  value: Filters
  submit: (f: Filters) => void
  hotels: Hotel[]
}) {
  const [f, set] = useState(value)
  const [open, show] = useState(false)
  useEffect(() => {
    set(value)
  }, [value])
  const destinations = Array.from(new Set(hotels.map((h) => h.city)))
  return (
    <form
      className="search"
      onSubmit={(e) => {
        e.preventDefault()
        show(false)
        submit(f)
      }}
    >
      <div
        className="destination"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) show(false)
        }}
      >
        <MapPin />
        <label>
          Destination
          <input
            aria-label="Destination"
            placeholder="Where to?"
            value={f.city}
            onChange={(e) => set({ ...f, city: e.target.value })}
            autoComplete="off"
            onFocus={() => show(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') show(false)
            }}
          />
        </label>
        {open && (
          <div className="options">
            {['', ...destinations]
              .filter((c) => !c || c.toLowerCase().includes(f.city.toLowerCase()))
              .map((c) => (
                <button
                  type="button"
                  key={c}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    set({ ...f, city: c })
                    show(false)
                  }}
                >
                  <MapPin size={17} />
                  {c || 'All destinations'}
                </button>
              ))}
          </div>
        )}
      </div>
      {(['arrival', 'departure'] as const).map((key, i) => (
        <div key={key}>
          <CalendarDays />
          <label className="selectable">
            {i ? 'Check-out' : 'Check-in'}
            <strong>
              {date(f[key])} {f[key].slice(0, 4)}
            </strong>
            <input
              aria-label={i ? 'Check-out' : 'Check-in'}
              type="date"
              required
              min={i ? plus(f.arrival, 1) : today()}
              max={i ? plus(f.arrival, 30) : plus(today(), 365)}
              value={f[key]}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker?.()
                } catch {
                  e.currentTarget.focus()
                }
              }}
              onChange={(e) => {
                const d = e.target.value
                if (d && e.target.validity.valid)
                  set({ ...f, [key]: d, ...(!i && d >= f.departure ? { departure: plus(d, 1) } : {}) })
              }}
            />
          </label>
        </div>
      ))}
      <div>
        <Users />
        <label className="selectable">
          Travelers
          <strong>{['', '1 guest', '2 guests', '3 guests', '4 guests'][f.guests]}, 1 room</strong>
          <select
            aria-label="Guest count"
            value={f.guests}
            onChange={(e) => set({ ...f, guests: +e.target.value })}
          >
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n} guests
              </option>
            ))}
          </select>
        </label>
      </div>
      <button className="primary searchBtn" type="submit">
        <Search size={22} />
        Search
      </button>
    </form>
  )
}
export function Explore({
  hotels,
  offers,
  value,
  submit,
  favorites,
  toggle,
  open,
  only = false,
  loading,
}: {
  hotels: Hotel[]
  offers: Offer[]
  value: Filters
  submit: (f: Filters) => void
  favorites: number[]
  toggle: (id: number) => void
  open: (h: Hotel) => void
  only?: boolean
  loading: boolean
}) {
  const [slide, setSlide] = useState(0)
  const [sort, order] = useState('best')
  const [draft, filter] = useState<Filters | null>(null)
  const list = hotels
    .flatMap((h) => {
      const o = offers.find((o) => o.hotel === h.id && (!value.max || o.total <= +value.max * 100))
      if (
        !o ||
        (only && !favorites.includes(h.id)) ||
        !value.amenities.every((v) => h.amenities.includes(v)) ||
        ![h.city, h.country, h.name].some((v) =>
          v.toLowerCase().includes(value.city.trim().toLowerCase()),
        )
      )
        return []
      return [{ h, o }]
    })
    .sort((a, b) =>
      sort === 'price' ? a.o.total - b.o.total : sort === 'rating' ? +b.h.rating - +a.h.rating : 0,
    )
  const count = value.amenities.length + Number(!!value.max)
  return (
    <>
      {!only && (
        <section className="hero">
          <div
            className="cover"
            style={{ backgroundImage: 'url(/photos/' + slides[slide][0] + '.jpg)' }}
          />
          <div className="heroText">
            <h1>
              Find your next <em>escape.</em>
            </h1>
            <p>Discover handpicked stays in unforgettable places.</p>
          </div>
          <div className="slider">
            <button aria-label="Previous photo" onClick={() => setSlide((slide + 2) % 3)}>
              <ChevronLeft />
            </button>
            <button aria-label="Next photo" onClick={() => setSlide((slide + 1) % 3)}>
              <ChevronRight />
            </button>
            <span>
              <MapPin size={15} />
              {slides[slide][1]}
            </span>
          </div>
          <SearchForm value={value} submit={submit} hotels={hotels} />
        </section>
      )}
      <section className="inner stays">
        <div className="spread stayTitle">
          <div>
            <h2>{only ? 'Saved' : value.city ? 'Stays in ' + value.city : 'Featured stays'}</h2>
            <p className="muted">
              {only ? 'Your favorites for this trip' : 'From beach resorts to mountain lodges.'}
            </p>
          </div>
          <div className="tools">
            <button className="outline" aria-label="Filters" onClick={() => filter(value)}>
              <SlidersHorizontal />
              Filters {count > 0 && '(' + count + ')'}
            </button>
            <label className="outline selectable">
              <ArrowDownUp />
              {sort === 'price' ? 'Lowest price' : sort === 'rating' ? 'Top rated' : 'Recommended'}
              <select aria-label="Sort by" value={sort} onChange={(e) => order(e.target.value)}>
                <option value="best">Recommended</option>
                <option value="price">Lowest price</option>
                <option value="rating">Top rated</option>
              </select>
            </label>
          </div>
        </div>
        {loading ? (
          <p role="status">Checking availability…</p>
        ) : list.length ? (
          <div className="hotelGrid">
            {list.map(({ h, o }) => {
              const fav = favorites.includes(h.id)
              return (
                <article className="hotel" key={h.id}>
                  <button className="show" onClick={() => open(h)} aria-label={'View ' + h.name}>
                    <span className="photo">
                      <img src={'/photos/' + h.photos[0] + '.jpg'} alt={h.name} />
                      {o.free === 1 && <span className="last">Only 1 left</span>}
                    </span>
                    <span className="spread hotelName">
                      <strong>{h.name}</strong>
                      <Rating hotel={h} />
                    </span>
                    <Location hotel={h} />
                    <span className="cost">
                      <strong>{price(o.total / o.nights.length)}</strong> / night{' '}
                      <small>· {price(o.total)} total</small>
                    </span>
                  </button>
                  <button
                    className="heart"
                    aria-label={(fav ? 'Remove ' : 'Save ') + h.name}
                    aria-pressed={fav}
                    onClick={() => toggle(h.id)}
                  >
                    <Heart fill={fav ? 'currentColor' : 'none'} size={20} />
                  </button>
                </article>
              )
            })}
          </div>
        ) : (
          <div className="empty">
            <Search size={32} />
            <h3>{only && !favorites.length ? 'Save your favorite stays here' : 'No matching stays'}</h3>
            <button className="outline" onClick={() => submit(defaultFilters())}>
              Clear filters
            </button>
          </div>
        )}
      </section>
      {draft && (
        <Modal title="Filter stays" close={() => filter(null)}>
          <label className="field">
            Maximum stay total in USD
            <input
              type="number"
              min="1"
              placeholder="No limit"
              value={draft.max}
              onChange={(e) => filter({ ...draft, max: e.target.value })}
            />
          </label>
          <h3>Amenities</h3>
          <div className="checks">
            {Array.from(new Set(hotels.flatMap((h) => h.amenities))).map((a) => (
              <label key={a}>
                <input
                  type="checkbox"
                  checked={draft.amenities.includes(a)}
                  onChange={(e) =>
                    filter({
                      ...draft,
                      amenities: e.target.checked
                        ? [...draft.amenities, a]
                        : draft.amenities.filter((x) => x !== a),
                    })
                  }
                />
                {a}
              </label>
            ))}
          </div>
          <div className="spread">
            <button className="link" onClick={() => filter({ ...draft, max: '', amenities: [] })}>
              Reset
            </button>
            <button
              className="primary"
              disabled={!!draft.max && Number(draft.max) < 1}
              onClick={() => {
                submit(draft)
                filter(null)
              }}
            >
              <Check />
              Show results
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
