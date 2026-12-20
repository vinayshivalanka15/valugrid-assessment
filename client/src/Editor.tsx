import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { message, type Project, type Tower, type Unit } from './api'
export type Edit = {
  kind: 'Project' | 'Tower' | 'Phase' | 'Unit'
  tower?: Tower
  unit?: Unit
  existing?: boolean
}
type Props = {
  edit: Edit
  project?: Project
  close: () => void
  save: (path: string, data: object, patch: boolean) => Promise<void>
}
export default function Editor({ edit, project, close, save }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { kind, tower, unit, existing } = edit
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data: Record<string, unknown> = Object.fromEntries(
      new FormData(e.currentTarget),
    )
    for (const key of [
      'number',
      'towerId',
      'releasePhaseId',
      'floorNumber',
      'unitNumber',
      'sequence',
    ])
      if (key in data) data[key] = Number(data[key])
    if (kind === 'Unit') data.isCorner = !!data.isCorner
    if (!existing && kind !== 'Project') data.projectId = project?.id
    const path =
      '/' +
      kind.toLowerCase() +
      's' +
      (existing ? '/' + (unit ?? tower ?? project)?.id : '')
    setBusy(true)
    try {
      await save(path, data, !!existing)
      close()
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }
  function field(
    name: string,
    label: string,
    value?: string | number,
    step?: string,
    min = '1',
    max?: number,
  ) {
    return (
      <label>
        {label}
        <input
          required
          name={name}
          defaultValue={value}
          type={step ? 'number' : 'text'}
          step={step}
          min={min}
          max={max}
        />
      </label>
    )
  }
  return (
    <dialog ref={dialog} onCancel={close} aria-label={kind}>
      <form onSubmit={submit} className="space-y-4">
        <div className="row">
          <h2>
            {existing ? 'Edit' : 'New'} {kind.toLowerCase()}
          </h2>
          <button type="button" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {kind === 'Project' && (
          <>
            {!existing && field('code', 'Project code')}
            {field('name', 'Project name', existing ? project?.name : '')}
            {field('location', 'Location', existing ? project?.location : '')}
          </>
        )}
        {kind === 'Tower' && (
          <>
            {!existing && field('number', 'Tower number', undefined, '1')}
            {field('name', 'Tower name', tower?.name)}
            {!existing &&
              field(
                'baseRate',
                'Illustrative base rate (₹/sq ft)',
                tower?.baseRate,
                '.01',
                '.01',
              )}
          </>
        )}
        {kind === 'Phase' && (
          <>
            {field('name', 'Phase name')}
            {field('sequence', 'Sequence', undefined, '1')}
          </>
        )}
        {kind === 'Unit' && (
          <>
            {!existing && (
              <label>
                Tower
                <select required name="towerId">
                  {project?.towers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Release phase
              <select
                required
                name="releasePhaseId"
                defaultValue={unit?.releasePhaseId}
              >
                {project?.phases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {!existing && (
              <div className="pair">
                {field('floorNumber', 'Floor', undefined, '1', '0', 99)}
                {field('unitNumber', 'Unit number', undefined, '1', '1', 99)}
              </div>
            )}
            <div className="pair">
              {field('bhk', 'BHK', unit?.bhk, '.1', '.1')}
              {field(
                'carpetArea',
                'Area (sq ft)',
                unit?.carpetArea,
                '.01',
                '.01',
              )}
            </div>
            <div className="pair">
              {field('facing', 'Facing', unit?.facing)}
              {field('view', 'View', unit?.view)}
            </div>
            <label>
              <input
                type="checkbox"
                name="isCorner"
                defaultChecked={unit?.isCorner}
              />{' '}
              Corner unit
            </label>
            {!existing && (
              <p>
                New units start blocked. Open them individually after phase
                release.
              </p>
            )}
          </>
        )}
        <p role="alert">{error}</p>
        <button className="primary w-full" disabled={busy}>
          Save {kind.toLowerCase()}
        </button>
      </form>
    </dialog>
  )
}
