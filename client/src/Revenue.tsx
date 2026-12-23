import { useEffect, useState } from 'react'
import type { API } from './Studio'
import { inr } from './PricePulse'
import { message } from './api'
import { ProgressBar } from './ProgressBar'
type Total = {
  name: string
  count: number
  list: string
  realised: string
  discount: string
  average: string
}
type Week = {
  start: string
  end: string
  total: Total
  towers: Total[]
  reps: Total[]
  trend: Total[]
  reasons: Total[]
  rows: (Total & { unit: string; rep: string; date: string })[]
}
function representativeLabel(email: string) {
  return email === 'vinay@example.com' || email === 'demo-admin@example.com' ? 'Admin' : email
}

function Bars({
  title,
  rows,
  field = 'realised',
}: {
  title: string
  rows: Total[]
  field?: 'realised' | 'discount'
}) {
  const max = Math.max(1, ...rows.map((r) => Number(r[field])))
  return (
    <article>
      <h3>{title}</h3>
      {rows.map((r) => (
        <div className="event" key={r.name}>
          <b>{representativeLabel(r.name)}</b>
          <p>
            {inr(r[field])} · {r.count} bookings
          </p>
          <div className="progress-copy">
            <span>Share of highest {title.toLowerCase()}</span>
            <strong>{((Number(r[field]) / max) * 100).toFixed(0)}%</strong>
          </div>
          <ProgressBar
            max={max}
            value={Number(r[field])}
            label={`${representativeLabel(r.name)}: share of highest ${title.toLowerCase()}`}
            tone="revenue"
          />
          {field === 'realised' && <p>Discounts {inr(r.discount)}</p>}
        </div>
      ))}
    </article>
  )
}
export function Revenue({ api }: API) {
  const [date, setDate] = useState(
    new Date(Date.now() + 19800000).toISOString().slice(0, 10),
  )
  const [data, set] = useState<Week>()
  const [error, say] = useState('')
  const [version, reload] = useState(0)
  useEffect(() => {
    let active = true
    set(undefined)
    say('')
    api
      .get('/api/reports/week', { baseURL: '', params: { date } })
      .then((r) => {
        if (active) set(r.data)
      })
      .catch((e) => {
        if (active) say(message(e))
      })
    return () => {
      active = false
    }
  }, [date, version, api])
  return (
    <section className="market">
      <div className="row">
        <h2>Revenue Lens</h2>
        <label>
          Week containing
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <button onClick={() => reload(version + 1)}>Update report</button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading report…</p>
      ) : (
        <>
          <p>
            {data.start} to {data.end} · Asia/Kolkata · Excludes cancellations,
            taxes and fees
          </p>
          {!data.total.count ? (
            <p>No active bookings for this week.</p>
          ) : (
            <>
              <h3>
                {data.total.count} bookings · {data.total.average}% average
                discount
              </h3>
              {(['list', 'realised', 'discount'] as const).map((k) => (
                <div className="row" key={k}>
                  <div className="report-progress-row">
                    <div className="progress-copy">
                      <span>
                        {k === 'list'
                          ? 'List price'
                          : k === 'realised'
                            ? 'Realised price'
                            : 'Discount total'}
                      </span>
                      <strong>
                        {inr(data.total[k])} ·{' '}
                        {(
                          (Number(data.total[k]) /
                            Math.max(1, Number(data.total.list))) *
                          100
                        ).toFixed(1)}
                        % of list price
                      </strong>
                    </div>
                    <ProgressBar
                      max={Number(data.total.list)}
                      value={Number(data.total[k])}
                      label={`${k} as a share of total list price`}
                      tone="revenue"
                    />
                  </div>
                </div>
              ))}
              <div className="overflow-auto">
                <table>
                  <thead>
                    <tr>
                      {[
                        'Unit',
                        'Date',
                        'List',
                        'Discount',
                        'Realised',
                        'Representative',
                      ].map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.unit}>
                        <td>{r.unit}</td>
                        <td>{r.date}</td>
                        <td>{inr(r.list)}</td>
                        <td>{inr(r.discount)}</td>
                        <td>{inr(r.realised)}</td>
                        <td>{representativeLabel(r.rep)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="cards">
            <Bars title="Weekly trend" rows={data.trend} />
            {!!data.total.count && (
              <>
                <Bars title="Tower revenue" rows={data.towers} />
                <Bars title="Sales performance" rows={data.reps} />
                <Bars
                  title="Discount distribution"
                  field="discount"
                  rows={data.reasons}
                />
              </>
            )}
          </div>
        </>
      )}
    </section>
  )
}
