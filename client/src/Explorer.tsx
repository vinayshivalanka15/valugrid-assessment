import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  LogOut,
  Plus,
  RefreshCw,
  X,
  Building2,
  SlidersHorizontal,
  Search,
  MapPin,
} from 'lucide-react'
import { CircleCheck, CirclePause, CalendarDays, LockKeyhole, CircleX, type LucideIcon } from 'lucide-react'
import { Planner } from './Planner'
import { Revenue } from './Revenue'
import { Charges, Studio } from './Studio'
import { PricePulse, History } from './PricePulse'
import { Deals, Simulator, type Policy } from './Deals'
import Editor, { type Edit } from './Editor'
import Brand from './Brand'
import './unit-workspace.css'
import { Users } from './Users'
import { WorkspaceHome, sectionsFor, type WorkspaceView } from './WorkspaceHome'
import {
  inventory,
  labels,
  message,
  type Session,
  type Project,
  type Unit,
} from './api'
type Counts = { total: number; available: number; onHold: number; booked: number }
type List = { total: number; size: number; units: Unit[]; counts?: Counts }
type Catalog = { projects: Project[]; holdHours: number }
const empty = { total: 0, size: 100, units: [] }
type LockedSale = {unitId: number; cancelledAt: string | null; snapshot: {list: string; realised: string}}
const money = new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'})

function LockedPrices({api, unitId}: {api: ReturnType<typeof inventory>; unitId: number}) {
  const [sale, setSale] = useState<LockedSale>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api.get<LockedSale[]>('/api/studio/bookings', {baseURL:'', signal:controller.signal})
      .then(({data}) => setSale(data.find(row => row.unitId === unitId && !row.cancelledAt)))
      .catch(e => { if (!controller.signal.aborted) setError(message(e)) })
    return () => controller.abort()
  }, [api, unitId])
  if (error) return <p role="alert">{error}</p>
  if (!sale) return null
  return <dl className="dna-fields">
    <div><dt>List price locked at booking</dt><dd>{money.format(Number(sale.snapshot.list))}</dd></div>
    <div><dt>Realised after discount</dt><dd>{money.format(Number(sale.snapshot.realised))}</dd></div>
  </dl>
}
const icons: Record<string, LucideIcon> = { AVAILABLE: CircleCheck, ON_HOLD: CirclePause, BOOKED: CalendarDays, BLOCKED: LockKeyhole, CANCELLED: CircleX }
function Indicator({status}: {status: string}) {
  const Icon = icons[status] ?? Building2
  return <Icon size={17} aria-hidden="true" className={'indicator ' + status}/>
}
function countdown(end: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(end) - now) / 1000))
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
export default function Explorer({
  session,
  logout,
}: {
  session: Session
  logout: () => void
}) {
  const api = useMemo(() => inventory(session.token), [session])
  const admin = session.user.role === 'ADMIN'
  const [projects, setProjects] = useState<Project[]>([])
  const [hours, setHours] = useState(0)
  const [pid, setPid] = useState(0)
  const [list, setList] = useState<List>(empty)
  const [view, setView] = useState<WorkspaceView>('Overview')
  const sections = sectionsFor(session.user.role)
  const activeView = sections.some(section => section.view === view) ? view : 'Overview'
  const detailRef = useRef<HTMLElement | null>(null)
  const selectedButton = useRef<HTMLButtonElement | null>(null)
  const [counts, setCounts] = useState<number[]>([])
  const catalog = useRef<{ revision: number; token: string; data: Catalog } | undefined>(undefined)
  const [toolsOpened, setToolsOpened] = useState(false)
  const [bookings, setBookings] = useState<{reference:string; snapshot:{unit:string};cancelledAt:string|null}[]>([])
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [selected, select] = useState<number>()
  const [edit, setEdit] = useState<Edit>()
  const [revision, setRevision] = useState(0)
  const [policy, setPolicy] = useState<Policy>()
  const [policyError, setPolicyError] = useState('')
  useEffect(() => {
    if (activeView !== 'Deal Approvals' && selected === undefined) return
    const controller = new AbortController()
    let current = true
    api
      .get('/api/discounts/policy', { baseURL: '', signal: controller.signal })
      .then((r) => {
        if (current) {
          setPolicy(r.data)
          setPolicyError('')
        }
      })
      .catch((e) => {
        if (current && !controller.signal.aborted) setPolicyError(message(e))
      })
    return () => {
      current = false
      controller.abort()
    }
  }, [api, revision, activeView, selected === undefined])
  const [error, setError] = useState('')
  const [notice, notify] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingPath, setPendingPath] = useState('')
  const [loadError, setLoadError] = useState('')
  const [now, setNow] = useState(Date.now)
  const [loading, setLoading] = useState(true)
  const project = projects.find((p) => p.id === pid) ?? projects[0]
  const unit = list.units.find((u) => u.id === selected)
  const canTransact = unit && session.user.role !== 'MANAGER' && (unit.status === 'AVAILABLE' || unit.mine)
  const refresh = () => setRevision((n) => n + 1)
  useEffect(() => {
    if (selected === undefined) return
    detailRef.current?.focus({ preventScroll: true })
    if (matchMedia('(max-width: 800px)').matches) detailRef.current?.scrollIntoView({ block: 'start' })
  }, [selected])
  useEffect(() => {
    const poll = setInterval(() => {
      if (!document.hidden) refresh()
    }, 15000)
    return () => clearInterval(poll)
  }, [])
  const hasVisibleHold = list.units.some(unit => unit.status === 'ON_HOLD' && unit.expiresAt)
  useEffect(() => {
    if (!hasVisibleHold) return
    setNow(Date.now())
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [hasVisibleHold])
  useEffect(() => {
    const interceptor = api.interceptors.response.use(
      (r) => r,
      (e) => {
        if (e.response?.status === 401) logout()
        return Promise.reject(e)
      },
    )
    return () => api.interceptors.response.eject(interceptor)
  }, [api, logout])
  useEffect(() => {
    if (!['Unit Explorer', 'My Holds', 'My Bookings'].includes(activeView)) return
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        if (activeView === 'My Bookings') {
          const response = await api.get('/api/studio/bookings', {baseURL:'', signal})
          if (!signal.aborted) {
            setBookings(response.data)
            setLoadError('')
          }
          return
        }
        const cached = catalog.current
        const data = cached?.token === session.token && cached.revision === revision
          ? cached.data
          : (await api.get<Catalog>('/projects', {signal})).data
        if (signal.aborted) return
        catalog.current = { token: session.token, revision, data }
        const active = data.projects.find(p => p.id === pid) ?? data.projects[0]
        let result: List = empty
        if (active && activeView === 'My Holds') {
          const held: Unit[] = []
          for (let index = 1; !signal.aborted; index++) {
            const {data: batch} = await api.get<List>('/units', {
              signal, params: {...filters, projectId: active.id, status:'ON_HOLD', page: index},
            })
            held.push(...batch.units.filter(row => row.mine))
            if (index * batch.size >= batch.total) break
          }
          result = { units: held, total: held.length, size: Math.max(1, held.length) }
        } else if (active) {
          result = (await api.get<List>('/units', {
            signal, params: { ...filters, page, projectId: active.id, withCounts: '1' },
          })).data
        }
        if (signal.aborted) return
        const c = result.counts
        setLoadError('')
        setProjects(data.projects)
        setHours(data.holdHours)
        setList(result)
        setCounts(c ? [c.total, c.available, c.onHold, c.booked] : [])
        setNow(Date.now())
      } catch (e) {
        if (!signal.aborted) setLoadError(message(e))
      } finally {
        if (!signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [api, session.token, pid, filters, page, revision, activeView])
  function reset(next: Record<string, string> = {}, index = 1) {
    setFilters(next)
    setQuery(next.q || '')
    setPage(index)
    select(undefined)
    setError('')
    setLoading(true)
    setLoadError('')
    setList(empty)
    setCounts([])
    setBookings([])
  }
  function navigate(next: WorkspaceView) {
    setView(next)
    reset()
  }
  function filter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    reset(
      { towerId: filters.towerId || '', q: filters.q || '', ...Object.fromEntries(
        [...new FormData(e.currentTarget)].filter(([, v]) => v),
      ) as Record<string, string> },
    )
  }
  async function save(path: string, data: object, patch: boolean) {
    const result = await api.request({
      url: path,
      method: patch ? 'patch' : 'post',
      data,
    })
    if (path === '/projects' && !patch) setPid(result.data.id)
    reset()
    refresh()
  }
  async function act(path: string, title: string) {
    if (!window.confirm(title + '?')) return
    setBusy(true)
    setPendingPath(path)
    notify('')
    setError('')
    try {
      await api.post(path)
      if (unit) notify(unit.code + ': ' + ({ hold: 'hold confirmed', release: 'hold released', open: 'now available', block: 'blocked from sale', cancel: 'booking cancelled' }[path.split('/').at(-1) || ''] || 'updated') + '.')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
      setPendingPath('')
      refresh()
    }
  }
  function action(key: string, label: string) {
    const tone = key === 'hold' ? 'amber'
      : key === 'open' ? 'green'
      : key === 'cancel' ? 'red'
      : 'neutral'
    return (
      <button
        className={'unit-action unit-action--' + tone}
        disabled={busy}
        onClick={() =>
          act('/units/' + unit?.id + '/' + key, label + ' ' + unit?.code)
        }
      >
        {pendingPath === '/units/' + unit?.id + '/' + key ? 'Saving...' : label}
      </button>
    )
  }
  const towers = project?.towers ?? []
  return (
    <div className="explorer-shell">
      <nav className="explorer-nav" aria-label="Workspace">
        <div className="workspace-brand"><Brand size="compact" /><span>PRICE &amp; SELL</span></div>
        <div className="workspace-navigation">
          {sections.map(({view: name, title, icon: Icon}) => <button type="button" key={name} aria-current={activeView === name ? 'page' : undefined} onClick={() => navigate(name)}>
            <Icon size={18} aria-hidden="true" />{title}
          </button>)}
        </div>
        <div className="workspace-account">
          <span className="workspace-avatar" aria-hidden="true">{session.user.role === 'SALES_REP' ? 'S' : session.user.role[0]}</span>
          <div><strong>{session.user.role === 'SALES_REP' ? 'Sales rep' : session.user.role === 'MANAGER' ? 'Manager' : 'Administrator'}</strong><small title={session.user.email}>{session.user.email}</small></div>
          <button type="button" onClick={logout} aria-label="Sign out" title="Sign out"><LogOut size={18} aria-hidden="true" /></button>
        </div>
      </nav>
      <main className="workspace">
        {activeView === 'Overview' ? <WorkspaceHome role={session.user.role} navigate={navigate} /> :
        activeView === 'Team Management' && admin ? <>
          <div className="explorer-heading"><div><h1>Team Management</h1><p>Review user accounts and assign workspace roles.</p></div></div>
          <Users session={session} />
        </> : activeView === 'Revenue Lens' && session.user.role !== 'SALES_REP' ? <>
          <div className="explorer-heading"><div><h1>Revenue Lens</h1><p>Compare listed and booked revenue for the selected week.</p></div></div>
          <Revenue api={api} />
        </> : activeView === 'Deal Approvals' ? <>
          <div className="explorer-heading"><div><h1>{session.user.role === 'SALES_REP' ? 'My Discount Requests' : 'Deal Approvals'}</h1><p>{session.user.role === 'SALES_REP' ? 'Track decisions on discounts you requested.' : 'Review submitted discounts and their impact on the final price.'}</p></div></div>
          {policy ? <Deals api={api} policy={policy} revision={revision} admin={admin} refresh={refresh} /> : policyError ? <div role="alert">{policyError} <button onClick={() => {setPolicyError(''); refresh()}}>Retry</button></div> : <p role="status">Loading discount policy…</p>}
        </> : <>
        <div className="explorer-heading inventory-heading">
          <div><span className="page-kicker">INVENTORY WORKSPACE</span><h1>{activeView}</h1>
            {project && <p className="project-location"><MapPin size={15} aria-hidden="true" />{project.name} · {project.location}</p>}
          </div>
          {activeView !== 'My Bookings' && project && <div className="inventory-selectors">
            <label>Project<select aria-label="Project" value={project.id} onChange={e => {setPid(Number(e.target.value)); reset()}}>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></label>
            <label>Tower<select aria-label="Tower" value={filters.towerId || ''} onChange={e => reset({...filters,towerId:e.target.value})}>
              <option value="">All towers</option>{towers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select></label>
          </div>}
        </div>
        {activeView === 'Unit Explorer' && <div className="unit-counts">{['Total units','Available','On hold','Booked'].map((name,i)=><div key={name}><Indicator status={['TOTAL','AVAILABLE','ON_HOLD','BOOKED'][i]}/><strong>{counts[i] ?? '—'}</strong><span>{name}</span></div>)}</div>}
        {activeView === 'Unit Explorer' && project && <section className="unit-command" aria-label="Find and filter units">
          <form className="unit-search" role="search" onSubmit={e => {e.preventDefault(); const next = {...filters}; if(query.trim()) next.q = query.trim(); else delete next.q; reset(next)}}>
            <Search size={18} aria-hidden="true"/><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by unit code" aria-label="Search by unit code"/><button type="submit" className="primary">Search</button>
          </form>
          <div className="unit-quick-filters" aria-label="Quick status filters">
          {[['', 'All units'], ...Object.entries(labels)].map(([status, label]) => <button type="button" key={status} aria-pressed={(filters.status || '') === status} onClick={() => { const next = {...filters}; if (status) next.status = status; else delete next.status; reset(next) }}>{status && <Indicator status={status}/>} {label}</button>)}
        </div></section>}
        {error && <p className="unit-feedback unit-feedback-error" role="alert">{error}</p>}
        {loadError && <div role="alert">{loadError} <button onClick={refresh}>Retry</button></div>}
        {notice && <div className="unit-feedback unit-feedback-success"><span role="status">{notice}</span><button type="button" aria-label="Dismiss notification" onClick={()=>notify('')}><X size={16} aria-hidden="true" /></button></div>}
        {activeView !== 'My Bookings' && <details className="workspace-tools" onToggle={event => { if (event.currentTarget.open) setToolsOpened(true) }}><summary><SlidersHorizontal size={16} aria-hidden="true" /> {admin ? 'Advanced filters and admin tools' : 'Advanced filters and pricing'}</summary>
        <div className="row">
          <button
            onClick={() => {
              setError('')
              refresh()
            }}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
        {toolsOpened && admin && <Charges api={api} />}
        {toolsOpened && admin && project && (
          <Planner api={api} project={project} refresh={refresh} />
        )}
        <div className="toolbar">
          {admin && (
            <>
              <button onClick={() => setEdit({ kind: 'Project' })}>
                <Plus size={15} />
                Project
              </button>
              {project && (
                <>
                  <button
                    onClick={() => setEdit({ kind: 'Project', existing: true })}
                  >
                    Edit project
                  </button>
                  <button onClick={() => setEdit({ kind: 'Tower' })}>
                    + Tower
                  </button>
                  <button onClick={() => setEdit({ kind: 'Phase' })}>
                    + Phase
                  </button>
                  <button
                    className="primary"
                    disabled={!towers.length || !project.phases.length}
                    onClick={() => setEdit({ kind: 'Unit' })}
                  >
                    + Unit
                  </button>
                </>
              )}
            </>
          )}
        </div>
        {admin && project && (
          <details className="settings">
            <summary>Manage towers and release phases</summary>
            {towers.map((t) => (
              <div className="row" key={t.id}>
                {t.name} · ₹{t.baseRate}/sq ft
                <button
                  onClick={() =>
                    setEdit({ kind: 'Tower', existing: true, tower: t })
                  }
                >
                  Edit tower
                </button>
              </div>
            ))}
            {project.phases.map((p) => (
              <div className="row" key={p.id}>
                {p.name} · {p.status}
                {p.status === 'PENDING' && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      act(
                        '/phases/' + p.id + '/release',
                        'Publish ' +
                          p.name +
                          ' to sales staff (units stay blocked until opened)',
                      )
                    }
                  >
                    Release
                  </button>
                )}
              </div>
            ))}
          </details>
        )}
        {toolsOpened && project && (
          <PricePulse
            key={'pulse-' + project.id}
            api={api}
            towers={towers}
            admin={admin}
            refresh={refresh}
          />
        )}
        {project && (
          <form key={project.id} className="filters" onSubmit={filter}>
            <select key={filters.status || ''} name="status" aria-label="Status" defaultValue={filters.status || ''}>
              <option value="">All statuses</option>
              {Object.entries(labels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            {Object.entries({
              floorNumber: 'Floor',
              bhk: 'BHK',
              facing: 'Facing',
              view: 'View',
              min: 'Min list ₹',
              max: 'Max list ₹',
            }).map(([k, v]) => (
              <input key={k} name={k} aria-label={v} placeholder={v} />
            ))}
            <button className="primary">
              <SlidersHorizontal size={16} />
              Apply
            </button>
            <button type="reset" onClick={() => reset()}>
              Clear
            </button>
          </form>
        )}
        </details>}
        {loading ? (
          <div role="status"><span>{activeView === 'My Bookings' ? 'Loading bookings…' : 'Loading inventory…'}</span>
            {view !== 'My Bookings' && <div className="tower-skeleton" aria-hidden="true">{[0,1,2].map(floor =>
              <div className="floor" key={floor}><strong/>{[0,1,2,3].map(tile => <i key={tile}/>)}</div>)}</div>}
          </div>
        ) : loadError && !list.units.length && !bookings.length ? null : activeView === 'My Bookings' ? (
          <article>{bookings.length ? bookings.map(b=><p key={b.reference}>{b.snapshot.unit} · {b.reference} · {b.cancelledAt?'Cancelled':'Booked'}</p>) : <p>No bookings yet.</p>}</article>
        ) : !project ? (
          <section className="empty">
            <Building2 size={46} />
            <h2>
              {admin
                ? 'Create your first project'
                : 'No released inventory yet'}
            </h2>
            <p>
              {admin
                ? 'Add a project, tower and release phase to start adding units.'
                : 'Released projects will appear here.'}
            </p>
          </section>
        ) : (
          <>
            <div className="row">
              <p>
                {list.total} matching {list.total === 1 ? 'unit' : 'units'} ·
                Page {page}
              </p>
              <div className="flex gap-2">
                <button
                  disabled={page === 1}
                  onClick={() => reset(filters, page - 1)}
                >
                  Previous
                </button>
                <button
                  disabled={page * list.size >= list.total}
                  onClick={() => reset(filters, page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
            <div className="layout">
              <section className="min-w-0">
                {!list.units.length && (
                  <div className="empty">
                    <Search size={32} aria-hidden="true" />
                    <h2>{activeView === 'My Holds' ? 'No active holds' : 'No matching units'}</h2>
                    <p>{activeView === 'My Holds' ? 'Units you hold appear here until booked, released or expired.' : 'Try another unit code or clear the filters.'}</p>
                    {activeView === 'My Holds' ? <button type="button" className="primary" onClick={() => navigate('Unit Explorer')}>Browse units</button> : <button type="button" className="primary" onClick={() => reset()}>Clear filters</button>}
                  </div>
                )}
                {towers.map((t) => {
                  const rows = list.units.filter((u) => u.towerId === t.id)
                  if (!rows.length) return null
                  return (
                    <article className="tower-card" key={t.id}>
                      <div className="tower-card-heading"><Building2 size={21} aria-hidden="true" /><h2>
                        T{t.number} · {t.name}
                      </h2></div>
                      <div className="overflow-auto tower-grid" tabIndex={0} aria-label={t.name + ' floor grid'}>
                        {[...new Set(rows.map((u) => u.floorNumber))].sort((a,b)=>b-a).map(
                          (f) => (
                            <div className="floor" key={f}>
                              <strong>Floor {f}</strong>
                              {rows
                                .filter((u) => u.floorNumber === f)
                                .map((u) => (
                                  <button
                                    key={u.id}
                                    style={{gridColumn: [...new Set(rows.map(r=>r.unitNumber))].sort((a,b)=>a-b).indexOf(u.unitNumber)+2}}
                                    aria-label={u.code + ', ' + (labels[u.status] ?? u.status) + ', view price breakdown'}
                                    aria-pressed={selected === u.id}
                                    className={u.status}
                                    onClick={event => { selectedButton.current = event.currentTarget; select(u.id) }}
                                  >
                                    <b>{u.code}</b>
                                    <span className="unit-tile-status"><Indicator status={u.status}/>{labels[u.status] ?? u.status}</span>
                                    {u.status === 'ON_HOLD' && u.expiresAt && <time className="unit-tile-time" dateTime={u.expiresAt} title={new Date(u.expiresAt).toLocaleString()}>{Date.parse(u.expiresAt) <= now ? 'Expired' : countdown(u.expiresAt, now)}</time>}
                                  </button>
                                ))}
                            </div>
                          ),
                        )}
                      </div>
                      <ul className="unit-legend">{Object.entries(labels).map(([status,label])=><li key={status}><Indicator status={status}/>{label}</li>)}</ul>
                    </article>
                  )
                })}
              </section>
              {!unit && <aside className="unit-empty-panel"><Building2 size={24} aria-hidden="true"/><h2>Unit DNA</h2><p>Select a unit to see its price breakdown, status and next actions.</p></aside>}
              {unit && (
                <aside ref={detailRef} tabIndex={-1} aria-label="Unit details and price breakdown">
                  <div className="row">
                    <p className="page-kicker">UNIT DETAILS</p>
                    <button
                      aria-label="Close details"
                      onClick={() => { select(undefined); selectedButton.current?.focus() }}
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <h2>
                    {unit.code}
                  </h2>
                  <span className="dna-badge"><Indicator status={unit.status}/>{labels[unit.status]}</span>
                  <dl className="dna-fields">{Object.entries({'Today’s list price':money.format(Number(unit.listPrice)),Type:unit.bhk+' BHK','Carpet area':unit.carpetArea+' sq ft',Facing:unit.facing}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                  {unit.status === 'BOOKED' && <LockedPrices key={unit.id} api={api} unitId={unit.id}/>}
                  <p className="unit-context">{unit.tower.name} · {unit.releasePhase.name} · {unit.view}{unit.isCorner?' · Corner':''}</p>
                  {unit.expiresAt && (
                    <strong>
                      {unit.mine ? 'Your hold' : 'On hold'} ·{' '}
                      {countdown(unit.expiresAt, now)}
                    </strong>
                  )}
                  <p>{unit.status === 'AVAILABLE' ? session.user.role === 'MANAGER' ? 'Managers can inspect this unit.' : 'Hold duration: '+hours+' h' : 'This unit is '+labels[unit.status].toLowerCase()+'.'}</p>
                  <div className="toolbar unit-action-bar" role="group" aria-label="Actions for this unit">
                    {unit.status === 'AVAILABLE' &&
                      session.user.role !== 'MANAGER' &&
                      action('hold', 'Hold unit')}
                    {unit.status === 'ON_HOLD' &&
                      (admin || unit.mine) &&
                      action('release', 'Release hold')}
                    {admin && (
                      <>
                        {unit.status === 'BLOCKED' && (
                          <button
                            className="unit-action unit-action--neutral"
                            onClick={() =>
                              setEdit({ kind: 'Unit', unit, existing: true })
                            }
                          >
                            Edit unit
                          </button>
                        )}
                        {['BLOCKED', 'CANCELLED'].includes(unit.status) &&
                          unit.releasePhase.status === 'RELEASED' &&
                          action('open', 'Make available')}
                        {['AVAILABLE', 'CANCELLED'].includes(unit.status) &&
                          action('block', 'Block')}
                        {unit.status === 'BOOKED' &&
                          action('cancel', 'Cancel booked inventory')}
                      </>
                    )}
                  </div>
                  {(canTransact || (policy && unit.releasePhase.status === 'RELEASED' && (unit.status === 'AVAILABLE' || unit.mine))) && <section className="unit-next-steps" aria-label="Pricing and booking workflows">
                    <h3>Next steps</h3>
                    {canTransact && <Studio
                      key={'studio' + unit.priceId}
                      api={api} userId={session.user.id} unit={unit} refresh={refresh}
                      notify={notify} onError={setError}
                    />}
                  {policy &&
                    unit.releasePhase.status === 'RELEASED' &&
                    (unit.status === 'AVAILABLE' || unit.mine) && (
                      <Simulator
                        key={'deal-' + unit.priceId}
                        api={api}
                        policy={policy}
                        unit={unit}
                        onChange={refresh}
                      />
                    )}
                  </section>}
                  {!policy && policyError && canTransact && <p role="status">Discount tools couldn’t load. <button type="button" onClick={() => {setPolicyError(''); refresh()}}>Retry discounts</button></p>}
                  <History key={unit.id} api={api} unit={unit} />
                </aside>
              )}
            </div>
          </>
        )}
        </>}
        {edit && (
          <Editor
            edit={edit}
            project={project}
            save={save}
            close={() => setEdit(undefined)}
          />
        )}
      </main>
    </div>
  )
}
