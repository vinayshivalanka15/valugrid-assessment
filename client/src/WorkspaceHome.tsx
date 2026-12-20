import { ArrowRight, Building2, CalendarDays, CirclePause, Gauge, LayoutDashboard, ShieldCheck, UsersRound, type LucideIcon } from 'lucide-react'
import './workspace-home.css'

export type WorkspaceView = 'Overview' | 'Unit Explorer' | 'My Holds' | 'My Bookings' | 'Team Management' | 'Revenue Lens' | 'Deal Approvals'

type Section = { view: WorkspaceView; title: string; description: string; icon: LucideIcon }
const overview: Section = { view: 'Overview', title: 'Overview', description: '', icon: LayoutDashboard }
const units: Section = { view: 'Unit Explorer', title: 'Unit Explorer', description: 'Find a unit by tower or code and see what makes up its price.', icon: Building2 }
const holds: Section = { view: 'My Holds', title: 'My Holds', description: 'See which units you’ve held and when each hold expires.', icon: CirclePause }
const bookings: Section = { view: 'My Bookings', title: 'My Bookings', description: 'Look up your completed or cancelled bookings.', icon: CalendarDays }
const team: Section = { view: 'Team Management', title: 'Team Management', description: 'Review workspace users and assign roles.', icon: UsersRound }
const revenue: Section = { view: 'Revenue Lens', title: 'Revenue Lens', description: 'Compare list prices with the prices buyers actually booked at.', icon: Gauge }
const approvals: Section = { view: 'Deal Approvals', title: 'Deal Approvals', description: 'See the requested discount and its effect on the final price.', icon: ShieldCheck }
const requests: Section = { ...approvals, title: 'My Discount Requests', description: 'Check which of your requests are pending, approved, or rejected.', }

export function sectionsFor(role: string) {
  if (role === 'ADMIN') return [overview, team, approvals, revenue, units, holds]
  if (role === 'MANAGER') return [overview, approvals, revenue, units]
  return [overview, units, holds, bookings, requests]
}

const adminHome = {
  role: 'Admin',
  title: 'Manage inventory and sales',
  detail: 'Find units, check pricing, and manage who can use each part of ValuGrid.',
  primary: units,
  action: 'Open inventory',
  next: 'Start with a project or tower to see its units, prices, and release phases.',
  tools: [team, revenue, approvals, holds],
}
const managerHome = {
  role: 'Manager',
  title: 'Review discounts and sales',
  detail: 'See what discounts your team has requested and compare them with weekly bookings.',
  primary: approvals,
  action: 'Review discount requests',
  next: 'Open a request to check its reason and price impact before deciding.',
  tools: [revenue, units],
}
const salesHome = {
  role: 'Sales rep',
  title: 'Find a unit for your buyer',
  detail: 'Browse released units, explain the price, and follow each deal through to booking.',
  primary: units,
  action: 'Find a unit',
  next: 'Choose a tower or search by unit code. Open a unit to see its price and available actions.',
  tools: [holds, bookings, requests],
}

export function WorkspaceHome({ role, navigate }: { role: string; navigate: (view: WorkspaceView) => void }) {
  const page = role === 'ADMIN' ? adminHome : role === 'MANAGER' ? managerHome : salesHome
  const PrimaryIcon = page.primary.icon

  return (
    <div className="vg-home">
      <header className="vg-home-hero">
        <div className="vg-home-intro">
          <span className="vg-home-role"><LayoutDashboard size={15} aria-hidden="true" /> {page.role} workspace</span>
          <h1>{page.title}</h1>
          <p>{page.detail}</p>
        </div>
        <section className="vg-home-start" aria-labelledby="vg-home-start-title">
          <div className="vg-home-start-heading">
            <span className="vg-home-icon"><PrimaryIcon size={21} aria-hidden="true" /></span>
            <div>
              <span className="vg-home-eyebrow">Start here</span>
              <h2 id="vg-home-start-title">{page.primary.title}</h2>
            </div>
          </div>
          <p>{page.next}</p>
          <button type="button" className="vg-home-cta" onClick={() => navigate(page.primary.view)}>
            {page.action} <ArrowRight size={17} aria-hidden="true" />
          </button>
        </section>
      </header>
      <section className="vg-home-tools" aria-labelledby="vg-home-tools-title">
        <h2 id="vg-home-tools-title">Other workspace tools</h2>
        <ul className="vg-home-grid">
          {page.tools.map(({ view, title, description, icon: Icon }) => (
            <li key={view}>
              <button type="button" className="vg-home-card" onClick={() => navigate(view)}>
                <span className="vg-home-icon"><Icon size={20} aria-hidden="true" /></span>
                <span className="vg-home-card-copy"><strong>{title}</strong><span>{description}</span></span>
                <ArrowRight size={17} className="vg-home-card-arrow" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
