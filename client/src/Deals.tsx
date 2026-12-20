import { useEffect, useState, type FormEvent } from 'react'
import type { AxiosInstance } from 'axios'
import { BadgePercent } from 'lucide-react'
import { type Unit, message } from './api'
import { inr } from './PricePulse'

type Policy = {
  id: number
  sales: string
  manager: string
  administrator: string
  reasons: string[]
}
type Preview = {
  list: string
  percent: string
  amount: string
  realised: string
  authority: string | null
  policyId: number
}
type Decision = Preview & {
  id: number
  unitCode: string
  project: string
  deal: string
  reason: string
  requester: { email: string }
  reviewer?: { email: string }
  status: string
  stale: boolean
  canReview: boolean
  comment?: string
  createdAt: string
  reviewedAt?: string
  quote: { newPrice: string }
}
const baseURL = '/api/discounts'
const labels: Record<string, string> = {
  LOYALTY: 'Customer loyalty',
  REFERRAL: 'Referral',
  EARLY_PAYMENT: 'Early payment',
  NEGOTIATION: 'Negotiated offer',
  ADMIN: 'Administrator',
  MANAGER: 'Manager',
}

export function Simulator({
  api,
  unit,
  policy,
  onChange,
}: {
  api: AxiosInstance
  unit: Unit
  policy: Policy
  onChange: () => void
}) {
  const [rate, setRate] = useState('')
  const [quote, setQuote] = useState<Preview>()
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const unitId = unit.id,
    priceId = unit.priceId
  useEffect(() => {
    setQuote(undefined)
    setError('')
    if (!rate) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const r = await api.post(
          '/preview',
          { unitId, priceId, percent: rate },
          { baseURL, signal: controller.signal },
        )
        if (!controller.signal.aborted) setQuote(r.data)
      } catch (e) {
        if (!controller.signal.aborted) setError(message(e))
      }
    }, 280)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [api, priceId, unitId, rate, policy.id])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!quote || quote.percent !== rate) return
    const form = e.currentTarget
    setBusy(true)
    setNote('')
    setError('')
    try {
      const r = await api.post(
        '/requests',
        {
          ...Object.fromEntries(new FormData(form)),
          unitId,
          priceId,
          policyId: quote.policyId,
          percent: rate,
        },
        { baseURL },
      )
      setNote(
        'Request #' +
          r.data.id +
          (r.data.status === 'APPROVED'
            ? ' approved by policy.'
            : ' sent for review.'),
      )
      setRate('')
      form.reset()
      onChange()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="marketForm deal" onSubmit={submit}>
      <h2>Deal Impact</h2>
      <label>
        Discount (%)
        <input
          type="number"
          required
          min="0.01"
          max={policy.administrator}
          step="0.01"
          placeholder="Enter percentage"
          value={rate}
          onChange={(e) => {
            setRate(e.target.value)
            setNote('')
          }}
        />
      </label>
      {quote && quote.percent === rate && (
        <>
          <dl>
            <dt>List price</dt>
            <dd>{inr(quote.list)}</dd>
            <dt>Discount ({quote.percent}%)</dt>
            <dd>− {inr(quote.amount)}</dd>
            <dt>Realised property price</dt>
            <dd>{inr(quote.realised)}</dd>
            <dt>Approval</dt>
            <dd>
              {quote.authority ? labels[quote.authority] : 'Within your limit'}
            </dd>
          </dl>
          <label>
            Deal reference
            <input
              required
              name="deal"
              pattern="[a-zA-Z0-9_\-]{3,50}"
              placeholder="DEAL-001"
            />
          </label>
          <label>
            Discount reason
            <select name="reason" required defaultValue="">
              <option value="" disabled>
                Choose a reason
              </option>
              {policy.reasons.map((reason) => (
                <option value={reason} key={reason}>
                  {labels[reason]}
                </option>
              ))}
            </select>
          </label>
          <button className="primary" disabled={busy}>
            {quote.authority ? 'Request approval' : 'Save discount'}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
    </form>
  )
}

function Review({
  row,
  api,
  refresh,
}: {
  row: Decision
  api: AxiosInstance
  refresh: () => void
}) {
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function decide(status: string) {
    setBusy(true)
    try {
      await api.post(
        '/requests/' + row.id + '/review',
        { comment, status },
        { baseURL },
      )
      refresh()
    } catch (e) {
      setError(message(e))
      setBusy(false)
    }
  }
  return (
    <article>
      <div className="row">
        <h3>
          #{row.id} · {row.project} / {row.unitCode} · {row.deal}
        </h3>
        <strong>
          {row.stale && ['APPROVED', 'PENDING'].includes(row.status)
            ? 'Refresh required'
            : row.status}
        </strong>
      </div>
      <p>
        {row.requester.email} · {new Date(row.createdAt).toLocaleString()} ·{' '}
        {labels[row.reason]}
      </p>
      <p>
        List {inr(row.quote.newPrice)} · Discount {row.percent}% (
        {inr(row.amount)}) · Realised {inr(row.realised)}
      </p>
      <p>
        {row.authority ? labels[row.authority] + ' review' : 'Within policy'}
      </p>
      {row.reviewer && (
        <p>
          {row.reviewer.email} · {new Date(row.reviewedAt!).toLocaleString()} ·{' '}
          {row.comment}
        </p>
      )}
      {row.canReview && (
        <div className="marketForm">
          <label>
            Decision comment
            <input
              value={comment}
              required
              maxLength={500}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          <div className="toolbar">
            <button
              className="primary"
              disabled={busy || !comment.trim()}
              onClick={() => decide('APPROVED')}
            >
              Approve
            </button>
            <button
              disabled={busy || !comment.trim()}
              onClick={() => decide('REJECTED')}
            >
              Reject
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </article>
  )
}

export function Deals({
  api,
  admin,
  refresh,
  policy,
  revision,
}: {
  api: AxiosInstance
  admin: boolean
  refresh: () => void
  policy: Policy
  revision: number
}) {
  const [rows, setRows] = useState<Decision[]>([])
  const [error, setError] = useState('')
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState(true)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let current = true
    api
      .get('/requests', { baseURL })
      .then((r) => {
        if (current) setRows(r.data)
      })
      .catch((e) => {
        if (current) setError(message(e))
      })
    return () => {
      current = false
    }
  }, [api, revision])
  const pending = rows.filter((r) => r.status === 'PENDING' && !r.stale)
  const visible = all ? rows : pending
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (
      !confirm(
        'Replace discount limits? Existing approvals will need a new request.',
      )
    )
      return
    setError('')
    setNotice('')
    try {
      await api.put(
        '/policy',
        { ...Object.fromEntries(new FormData(e.currentTarget)), id: policy.id },
        { baseURL },
      )
      setNotice('Policy saved.')
      refresh()
    } catch (err) {
      setError(message(err))
    }
  }
  return (
    <section className="market">
      <div className="row">
        <h2>
          <BadgePercent size={22} />
          Deal Impact
        </h2>
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Close queue' : 'Approval queue'} ({pending.length})
        </button>
      </div>
      <p>
        Sales {policy.sales}% · Manager {policy.manager}% · Administrator{' '}
        {policy.administrator}%
      </p>
      {error && <p role="alert">{error}</p>}
      {open && (
        <>
          {admin && (
            <details>
              <summary>Configure discount limits</summary>
              <form key={policy.id} className="marketForm" onSubmit={save}>
                {(['sales', 'manager', 'administrator'] as const).map(
                  (name) => (
                    <label key={name}>
                      {name} limit (%)
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="99.99"
                        required
                        name={name}
                        defaultValue={policy[name]}
                      />
                    </label>
                  ),
                )}
                <button className="primary">Save policy</button>
                {notice && <p role="status">{notice}</p>}
              </form>
            </details>
          )}
          <div className="toolbar">
            <button onClick={() => setAll(!all)}>
              {all ? 'Pending only' : 'All requests'}
            </button>
            <button onClick={refresh}>Refresh queue</button>
          </div>
          {visible.length === 0 && <p>No matching requests.</p>}
          {visible.map((r) => (
            <Review key={r.id} row={r} api={api} refresh={refresh} />
          ))}
        </>
      )}
    </section>
  )
}
export type { Policy }
