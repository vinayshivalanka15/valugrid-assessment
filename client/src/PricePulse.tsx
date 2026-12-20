import { useEffect, useState, type FormEvent } from 'react'
import { TrendingUp } from 'lucide-react'
import type { AxiosInstance } from 'axios'
import { message, type Tower, type Unit } from './api'
import { ProgressBar } from './ProgressBar'
import './market.css'

export function inr(value: string) {
  const [whole, fraction = ''] = value.split('.')
  return (
    '₹' + BigInt(whole).toLocaleString('en-IN') + '.' + fraction.padEnd(2, '0')
  )
}
type Rate = { baseRate: string; createdAt: string }
type Rules = Tower & {
  floorRise: string
  towerPremium: string
  cornerPremium: string
  viewPremiums: Record<string, string>
  threshold: number
  stepRate: string
  progress: number
  remaining: number | null
  next: string | null
  revision: number
  history: Rate[]
}
type Price = {
  id: number
  reason: string
  newPrice: string
  previousPrice: string | null
  createdAt: string
  context: {
    floorRate: string
    towerRate: string
    viewAmount: string
    cornerAmount: string
  }
  baseRate: string
}
function Rates({ history }: { history: Rate[] }) {
  // Only the display coordinates use numbers. All monetary results come from the API.
  const values = history.map((h) => Number(h.baseRate)),
    min = Math.min(...values),
    max = Math.max(...values)
  const points = values.map((v, i) => [
    8 + (i * 384) / Math.max(1, values.length - 1),
    90 - (76 * (v - min)) / (max - min || 1),
  ])
  return (
    <div>
      <h3>Base rate history</h3>
      {values.length > 1 ? (
        <svg
          role="img"
          aria-label="Historical base rates in order of change"
          viewBox="0 0 400 104"
        >
          <path stroke="#d4e3db" d="M8 14H392M8 52H392M8 90H392" />
          <polyline
            points={points.map((p) => p.join(',')).join(' ')}
            fill="none"
            stroke="#087461"
            strokeWidth="3"
          />
          {points.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="4" fill="#087461">
              <title>{inr(history[i].baseRate)}</title>
            </circle>
          ))}
        </svg>
      ) : (
        <p>Only the opening rate has been recorded.</p>
      )}
      <details>
        <summary>Rate changes ({values.length})</summary>
        {history.map((h, i) => (
          <p key={i}>
            {new Date(h.createdAt).toLocaleString()} · {inr(h.baseRate)}
          </p>
        ))}
      </details>
    </div>
  )
}
function Settings({
  rules,
  save,
}: {
  rules: Rules
  save: (body: object) => Promise<void>
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [views, setViews] = useState(Object.entries(rules.viewPremiums))
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    const viewPremiums = Object.fromEntries(
      views.map(([key, v]) => [key.trim().toLowerCase(), v]),
    )
    if (Object.keys(viewPremiums).length !== views.length) {
      setError('Each view needs a different name.')
      return
    }
    if (
      (String(rules.threshold) !== data.threshold ||
        rules.stepRate !== data.stepRate) &&
      rules.progress &&
      !confirm('Changing the ladder restarts progress at zero. Continue?')
    )
      return
    setBusy(true)
    try {
      await save({
        ...data,
        threshold: Number(data.threshold),
        viewPremiums,
        revision: rules.revision,
      })
      setError('')
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  const fields = {
    baseRate: 'Base ₹/sq ft',
    floorRise: 'Rise ₹/sq ft per floor',
    towerPremium: 'Tower ₹/sq ft',
    cornerPremium: 'Corner ₹ fixed',
    threshold: 'Bookings per step',
    stepRate: 'Step ₹/sq ft',
  }
  return (
    <details>
      <summary>Configure tower pricing</summary>
      <form onSubmit={submit} className="marketForm">
        <div className="pair">
          {Object.entries(fields).map(([name, label]) => (
            <label key={name}>
              {label}
              <input
                name={name}
                required
                type="number"
                step={name === 'threshold' ? 1 : '.01'}
                min={name === 'threshold' ? 1 : name === 'baseRate' ? '.01' : 0}
                defaultValue={rules[name as keyof typeof fields]}
              />
            </label>
          ))}
        </div>
        <p>
          Step of zero disables increases. Changing step or threshold resets
          progress.
        </p>
        {views.map((row, i) => (
          <div key={i} className="row">
            {row.map((v, k) => (
              <label key={k}>
                {k ? 'Fixed ₹' : 'View name'}
                <input
                  required
                  value={v}
                  onChange={(e) =>
                    setViews(
                      views.map((a, n) =>
                        i !== n
                          ? a
                          : k
                            ? [a[0], e.target.value]
                            : [e.target.value, a[1]],
                      ),
                    )
                  }
                />
              </label>
            ))}
            <button
              type="button"
              onClick={() => setViews(views.filter((_, n) => i !== n))}
            >
              Remove
            </button>
          </div>
        ))}
        <button type="button" onClick={() => setViews([...views, ['', '0']])}>
          + View premium
        </button>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="primary">
          Save pricing
        </button>
      </form>
    </details>
  )
}
export function PricePulse({
  api,
  towers,
  admin,
  refresh,
}: {
  api: AxiosInstance
  towers: Tower[]
  admin: boolean
  refresh: () => void
}) {
  const [selected, setSelected] = useState(towers[0]?.id)
  const [rules, setRules] = useState<Rules>()
  const [note, setNote] = useState('')
  const id = towers.find((t) => t.id === selected)?.id ?? towers[0]?.id
  const path = '/api/pricing/towers/' + id
  const options = { baseURL: '' }
  const [reload, setReload] = useState(0)
  const version = (towers.find((t) => t.id === id) as Rules | undefined)
    ?.revision
  useEffect(() => {
    let current = true
    if (id)
      api
        .get(path, options)
        .then((r) => {
          if (current) setRules(r.data)
        })
        .catch((e) => {
          if (current) setNote(message(e))
        })
    return () => {
      current = false
    }
  }, [api, path, version, reload])
  async function save(body: object) {
    await api.put(path, body, options)
    setNote('Pricing saved.')
    setReload((n) => n + 1)
    refresh()
  }
  if (!id) return null
  return (
    <section className="market">
      <div className="row">
        <h2>
          <TrendingUp size={21} />
          Price Pulse
        </h2>
        <select
          aria-label="Pricing tower"
          value={id}
          onChange={(e) => {
            setNote('')
            setSelected(Number(e.target.value))
          }}
        >
          {towers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      {note && <p role="status">{note}</p>}
      {rules?.id === id && (
        <>
          <div className="pulse">
            <div>
              <p>Current base rate per sq ft</p>
              <h2>{inr(rules.baseRate)}</h2>
              {rules.next ? (
                <>
                  <div className="progress-copy">
                    <span>Bookings toward the next rate increase</span>
                    <strong>
                      {rules.progress} of {rules.threshold} ·{' '}
                      {((rules.progress * 100) / rules.threshold).toFixed(0)}%
                    </strong>
                  </div>
                  <ProgressBar
                    max={rules.threshold}
                    value={rules.progress}
                    label="Bookings toward the next rate increase"
                    tone="pricing"
                    className="pulse-progress"
                  />
                  <p>{rules.remaining} more bookings to increase the rate.</p>
                </>
              ) : (
                <p className="progress-off">
                  Price ladder is off. No bookings count toward a rate increase.
                </p>
              )}
              {rules.next && (
                <p>
                  Next rate <b>{inr(rules.next)}</b>
                </p>
              )}
            </div>
            <Rates history={rules.history} />
          </div>
          {admin && (
            <Settings
              key={rules.id + '-' + rules.revision}
              rules={rules}
              save={save}
            />
          )}
        </>
      )}
    </section>
  )
}
export function History({ api, unit }: { api: AxiosInstance; unit: Unit }) {
  const [rows, setRows] = useState<Price[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    api
      .get('/api/pricing/units/' + unit.id, { baseURL: '' })
      .then((r) => {
        if (current) setRows(r.data)
      })
      .catch((e) => {
        if (current) setError(message(e))
      })
    return () => {
      current = false
    }
  }, [api, unit.id, unit.priceId])
  const last = rows[0]
  return (
    <section className="unit-price-breakdown" aria-label="Price breakdown">
      <h3>Price breakdown</h3>
      {error && <p role="alert">{error}</p>}
      {last && (
        <p>
          Base {inr(last.baseRate)} + floor {inr(last.context.floorRate)} +
          tower {inr(last.context.towerRate)} per sq ft. Fixed view{' '}
          {inr(last.context.viewAmount)} and corner{' '}
          {inr(last.context.cornerAmount)}.
        </p>
      )}
      {!error && !last && <p>Price breakdown not available yet.</p>}
      {!!rows.length && <details><summary>Price history</summary>{rows.map((r) => (
        <div key={r.id} className="event">
          <b>{r.reason}</b>
          <p>{new Date(r.createdAt).toLocaleString()}</p>
          {r.previousPrice && inr(r.previousPrice) + ' → '}
          {inr(r.newPrice)}
        </div>
      ))}</details>}
    </section>
  )
}
