export type Dates = { arrival: string; departure: string; guests: number }
export type Choice = Dates & { hotel: number; kind: number; plan: string }
export type Hotel = {
  id: number
  name: string
  city: string
  country: string
  photos: number[]
  amenities: string[]
  description: string
  rating: string
  tz: string
}
export type Offer = Choice & {
  label: string
  free: number
  total: number
  currency: string
  fees: number
  nights: { night: string; price: number }[]
  cancelUntil: string | null
}
export type Quote = { id: string; offer: Offer; expiry: string }
export type Booking = {
  id: string
  state: 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED'
  ref: string | null
  offer: Offer
  expiry: string
  created: string
}
export const plus = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
export const nights = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000
export const today = () => new Date().toISOString().slice(0, 10)

export type DayEdit = {
  kind: number
  night: string
  version: number
  capacity: number
  closed: boolean
  no_departure: boolean
  flex: number
  saver: number
}
export type Calendar = {
  days: (DayEdit & { occupied: number })[]
  bookings: Booking[]
  events: { occurred: string; detail: DayEdit; staff: string }[]
}
export type DemoState = {
  dates: string[]
  active: {
    id: string
    owner: string
    rejected: string | null
    expiry: string
    state: string
    arrival: string
    departure: string
  } | null
  events: { id: string; actor: string; action: string; occurred: string }[]
}
