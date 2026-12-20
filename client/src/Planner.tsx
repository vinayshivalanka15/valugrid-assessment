import { useState, type FormEvent } from 'react'
import type { API } from './Studio'
import { message, type Project } from './api'
import { ProgressBar } from './ProgressBar'
export function Planner({
  api,
  project,
  refresh,
}: API & { project: Project; refresh: () => void }) {
  const [note, say] = useState('')
  async function save(e: FormEvent<HTMLFormElement>, id: number) {
    e.preventDefault()
    try {
      await api.patch('/phases/' + id, {
        autoReleasePercent:
          new FormData(e.currentTarget).get('threshold') || null,
      })
      refresh()
      say('Threshold saved.')
    } catch (e) {
      say(message(e))
    }
  }
  return (
    <section className="market">
      <h2>Phase Planner</h2>
      <p>
        Release makes inventory visible. Open blocked units separately. Assign a
        blocked unit in Unit DNA.
      </p>
      <div className="cards">
        {project.phases.map((p, i) => (
          <article key={p.id}>
            <b>{p.name}</b>
            <p>
              <span className={`phase-status phase-${p.status.toLowerCase()}`}>
                {p.status === 'RELEASED' ? 'Released to sales' : 'Not released'}
              </span>
              {' · '}
              {p.status === 'RELEASED' ? p._count.units : 0} of{' '}
              {p._count.units} units released
            </p>
            <ProgressBar
              max={p._count.units}
              value={p.sold}
              label={`${p.name}: units sold`}
              tone="sales"
            />
            <div className="progress-copy">
              <span>Sales progress (units sold)</span>
              <strong>
                {p.sold} of {p._count.units} ·{' '}
                {p._count.units
                  ? ((p.sold * 100) / p._count.units).toFixed(1)
                  : '0.0'}
                %
              </strong>
            </div>
            {p.releasedAt ? (
              <p>
                {p.releaseMethod} · {new Date(p.releasedAt).toLocaleString()}
              </p>
            ) : (
              i > 0 && (
                <form onSubmit={(e) => save(e, p.id)}>
                  <label>
                    Previous phase sold (%)
                    <input
                      type="number"
                      name="threshold"
                      placeholder="Manual"
                      defaultValue={p.autoReleasePercent ?? ''}
                      min="0"
                      max="100"
                      step=".01"
                    />
                  </label>
                  <button>Save threshold</button>
                </form>
              )
            )}
          </article>
        ))}
      </div>
      <p role="status">{note}</p>
    </section>
  )
}
