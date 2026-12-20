import { Router } from 'express'
import { z } from 'zod'
import { prisma as db } from '../integrations/prisma.js'
import { Prisma } from '../generated/prisma/client.js'
import { protect } from './auth.js'
import { fail } from './holds.js'
export const reports = Router()
const D = Prisma.Decimal.clone({ precision: 42 })
const day = 86400000,
  offset = 19800000
export function monday(date: string) {
  const t = Date.parse(date + 'T00:00:00Z')
  return t - ((new Date(t).getUTCDay() + 6) % 7) * day - offset
}
type Row = {
  unit: string
  tower: string
  reason: string
  rep: string
  list: string
  realised: string
  discount: string
  date: string
}
function sum(rows: Row[]) {
  let list = new D(0),
    net = new D(0),
    discount = new D(0),
    pct = new D(0)
  for (const r of rows) {
    list = list.add(r.list)
    net = net.add(r.realised)
    discount = discount.add(r.discount)
    pct = pct.add(new D(r.discount).mul(100).div(r.list))
  }
  return {
    count: rows.length,
    list: list.toFixed(2),
    realised: net.toFixed(2),
    discount: discount.toFixed(2),
    average: rows.length ? pct.div(rows.length).toFixed(2) : '0.00',
  }
}
reports.get('/week', protect, async (req, res) => {
  if (res.locals.actor.role === 'SALES_REP')
    fail(403, 'Manager or administrator required')
  const { date } = z.strictObject({ date: z.iso.date() }).parse(req.query)
  const start = monday(date),
    end = start + 7 * day
  const iso = (t: number) => new Date(t + offset).toISOString().slice(0, 10)
  const data = await db.booking.findMany({
    where: {
      cancelledAt: null,
      bookedAt: { gte: new Date(start - 21 * day), lt: new Date(end) },
    },
    include: { rep: { select: { email: true } } },
    orderBy: { bookedAt: 'asc' },
  })
  const all = data.map((b) => {
    const s = b.snapshot as Record<string, string>
    return {
      unit: s.code + '/' + s.unit,
      tower: s.code + ' / ' + s.tower,
      reason: s.reason,
      rep: b.rep.email,
      list: s.list,
      realised: s.realised,
      discount: s.discount,
      date: iso(b.bookedAt.getTime()),
      time: b.bookedAt.getTime(),
    }
  })
  const rows = all.filter((r) => r.time >= start)
  function group(key: 'tower' | 'reason' | 'rep') {
    return [...new Set(rows.map((r) => r[key]))].map((name) => ({
      name,
      ...sum(rows.filter((r) => r[key] === name)),
    }))
  }
  const trend = [-3, -2, -1, 0].map((i) => {
    const t = start + i * 7 * day
    return {
      name: iso(t),
      ...sum(all.filter((r) => r.time >= t && r.time < t + 7 * day)),
    }
  })
  res.json({
    start: iso(start),
    end: iso(end - day),
    rows,
    total: sum(rows),
    towers: group('tower'),
    reps: group('rep'),
    reasons: group('reason'),
    trend,
  })
})
