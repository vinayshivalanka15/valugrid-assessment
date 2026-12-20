import { useState, useEffect, type FormEvent } from 'react'
import type { AxiosInstance } from 'axios'
import { message, type Unit } from './api'
import { inr } from './PricePulse'
export type API = { api: AxiosInstance }
const opts = { baseURL: '/api/studio' }
type Charges = {
  id: number
  parking: string
  gst: string
  stamp: string
  registration: string
}
type Offer = {
  id: number
  deal: string
  unitId: number
  requesterId: number
  status: string
  stale: boolean
  realised: string
}
export function Charges({ api }: API) {
  const [c, set] = useState<Charges>()
  const [note, say] = useState('')
  useEffect(() => {
    api
      .get('/charges', opts)
      .then((r) => set(r.data))
      .catch((e) => say(message(e)))
  }, [api])
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      set(
        (
          await api.post(
            '/charges',
            Object.fromEntries(new FormData(e.currentTarget)),
            opts,
          )
        ).data,
      )
      say('Saved for future bookings.')
    } catch (e) {
      say(message(e))
    }
  }
  return (
    <details className="market">
      <summary>Illustrative charges</summary>
      {c && (
        <form className="marketForm" onSubmit={save}>
          {(['parking', 'gst', 'stamp', 'registration'] as const).map((k) => (
            <label key={k}>
              {k} {['gst', 'stamp'].includes(k) ? '%' : '₹'}
              <input
                name={k}
                type="number"
                min="0"
                step=".01"
                defaultValue={c[k]}
                required
              />
            </label>
          ))}
          <button>Update charges</button>
        </form>
      )}
      <p role="status">{note}</p>
    </details>
  )
}
export function Studio({
  api,
  unit,
  refresh,
  notify,
  onError,
  userId,
}: API & {
  unit: Unit
  refresh: () => void
  notify: (s: string) => void
  onError: (s: string) => void
  userId: number
}) {
  const [charges, set] = useState<Charges>()
  const [offers, load] = useState<Offer[]>([])
  const [discount, pick] = useState('')
  const [error, say] = useState('')
  const [busy, wait] = useState(false)
  const [booking, setBooking] = useState(false)
  const [co, extra] = useState(false)
  const offer = offers.find((d) => String(d.id) === discount)
  async function update() {
    try {
      set((await api.get('/charges', opts)).data)
      load(
        (
          await api.get<Offer[]>('/api/discounts/requests', { baseURL: '' })
        ).data.filter(
          (d) =>
            d.requesterId === userId &&
            d.unitId === unit.id &&
            d.status === 'APPROVED' &&
            !d.stale,
        ),
      )
    } catch (e) {
      say(message(e))
    }
  }
  const selection = {
    unitId: unit.id,
    priceId: unit.priceId,
    chargeId: charges?.id,
    discountId: offer?.id,
    deal: offer?.deal,
  }
  async function pdf() {
    wait(true)
    say('')
    try {
      const { data } = await api.post('/sheet', selection, {
        ...opts,
        responseType: 'blob',
      })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(data)
      link.download = unit.code + '-cost.pdf'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } catch {
      say('Quote unavailable. Refresh prices and approval.')
    } finally {
      wait(false)
    }
  }
  async function book(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (
      !confirm(
        'Confirm booking for ' +
          unit.code +
          ' at ' +
          inr(offer?.realised ?? unit.listPrice) +
          ' before charges?',
      )
    )
      return
    const data = new FormData(e.currentTarget)
    const person = (prefix: string) => ({
      name: data.get(prefix + 'name'),
      phone: data.get(prefix + 'phone'),
      email: data.get(prefix + 'email'),
    })
    wait(true)
    setBooking(true)
    say('')
    notify('')
    onError('')
    try {
      const r = await api.post(
        '/book',
        {
          ...selection,
          buyer: person(''),
          coApplicant: co ? person('co') : undefined,
          plan: data.get('plan'),
        },
        opts,
      )
      notify(
        'Booked ' +
          unit.code +
          ' · ' +
          r.data.reference +
          ' · ' +
          inr(r.data.snapshot.total),
      )
      refresh()
    } catch (e) {
      onError(message(e))
      refresh()
    } finally {
      setBooking(false)
      wait(false)
    }
  }
  function person(p: string) {
    return (
      <>
        <label>
          {p ? 'Co-applicant' : 'Buyer'} name
          <input required name={p + 'name'} />
        </label>
        <label>
          Email
          <input type="email" required name={p + 'email'} />
        </label>
        <label>
          Phone (+91)
          <input
            type="tel"
            pattern="[+]91[0-9]{10}"
            required
            name={p + 'phone'}
          />
        </label>
      </>
    )
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void update()
      }}
    >
      <summary>Book unit or download cost sheet</summary>
      {charges && (
        <form className="marketForm" onSubmit={book}>
          <label>
            Approved discount
            <select value={discount} onChange={(e) => pick(e.target.value)}>
              <option value="">No discount</option>
              {offers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.deal} · {inr(d.realised)}
                </option>
              ))}
            </select>
          </label>
          <p>
            Illustrative only. Parking ₹{charges.parking}, GST {charges.gst}%,
            stamp duty {charges.stamp}%, registration ₹{charges.registration}.
          </p>
          <button
            type="button"
            onClick={pdf}
            disabled={busy || (!!discount && !offer)}
          >
            Download cost sheet
          </button>
          {person('')}
          <label>
            <input type="checkbox" checked={co} onChange={() => extra(!co)} />{' '}
            Add co-applicant
          </label>
          {co && person('co')}
          <label>
            Payment plan
            <select name="plan">
              <option>Construction linked</option>
              <option>Milestone</option>
              <option>Down payment</option>
            </select>
          </label>
          <button className="primary" disabled={busy || (!!discount && !offer)}>
            {booking ? 'Booking…' : 'Confirm booking'}
          </button>
        </form>
      )}
      <p role="alert">{error}</p>
    </details>
  )
}
