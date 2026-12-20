import { Router, text as rawText } from 'express'
import { z } from 'zod'
import { type Prisma } from '../generated/prisma/client.js'
import { prisma as db } from '../integrations/prisma.js'
import { admin, protect } from './auth.js'
import { fail } from './holds.js'

export const exchange = Router()
exchange.use(protect)

const headers = [
  'projectCode', 'towerNumber', 'phaseSequence', 'floorNumber', 'unitNumber',
  'bhk', 'carpetArea', 'facing', 'view', 'isCorner',
] as const
const exportHeaders = [
  'reference', 'projectCode', 'tower', 'unitCode', 'bookedAt', 'cancelledAt',
  'status', 'plan', 'listPrice', 'discount', 'realisedPrice', 'total', 'repEmail',
]
const maxInventory = 2000
const maxBookings = 10000

// Quoted fields support doubled quotes, commas and line breaks. Unquoted quotes
// and text after a closing quote are rejected, not silently reinterpreted.
function parseCsv(csv: string) {
  const result: string[][] = []
  let row: string[] = [], value = '', quoted = false, closed = false
  const cell = () => {
    row.push(value)
    value = ''
    closed = false
    if (row.length > headers.length) fail(400, 'Too many CSV columns')
  }
  const record = () => {
    cell()
    if (row.some((value) => value !== '')) result.push(row)
    row = []
    if (result.length > maxInventory + 1) fail(400, 'Import at most 2000 inventory rows at a time')
  }
  const body = csv.replace(/^\uFEFF/, '')
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (quoted) {
      if (c !== '"') value += c
      else if (body[i + 1] === '"') { value += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (c === ',') cell()
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && body[i + 1] === '\n') i++
      record()
    } else if (closed || (c === '"' && value.length)) {
      fail(400, 'Invalid CSV quote on record ' + (result.length + 1))
    } else if (c === '"') quoted = true
    else value += c
    if (value.length > 200) fail(400, 'CSV field exceeds 200 characters')
  }
  if (quoted) fail(400, 'Unterminated CSV quote')
  if (row.length || value || closed) record()
  return result
}

const field = z.string().trim().min(1).max(100).regex(/^[^\x00-\x1f\x7f]+$/)
const whole = (minimum: number, maximum: number) => z.string().trim()
  .regex(/^\d{1,10}$/).transform(Number).pipe(z.number().int().min(minimum).max(maximum))
const decimal = (shape: RegExp) => z.string().trim().regex(shape).refine((value) => Number(value) > 0)
const unitRow = z.strictObject({
  projectCode: field,
  towerNumber: whole(1, 2147483647),
  phaseSequence: whole(1, 2147483647),
  floorNumber: whole(0, 99),
  unitNumber: whole(1, 99),
  bhk: decimal(/^\d{1,3}(\.\d)?$/),
  carpetArea: decimal(/^\d{1,8}(\.\d{1,2})?$/),
  facing: field,
  view: field,
  isCorner: z.string().trim().toLowerCase().pipe(z.enum(['true', 'false'])).transform((v) => v === 'true'),
})
const pad = (n: number) => String(n).padStart(2, '0')

exchange.post('/inventory', admin, rawText({ type: 'text/csv', limit: '1mb' }), async (req, res) => {
  if (!req.is('text/csv')) fail(415, 'Send raw text/csv')
  if (typeof req.body !== 'string') fail(400, 'CSV body is required')
  const [columns, ...records] = parseCsv(req.body)
  if (!columns || columns.length !== headers.length || headers.some((name, i) => columns[i] !== name))
    fail(400, 'Use this CSV header: ' + headers.join(','))
  if (!records.length) fail(400, 'CSV must contain at least one inventory row')
  const seen = new Set<string>()
  const rows = records.map((values, i) => {
    if (values.length !== headers.length) fail(400, 'Incorrect column count on CSV record ' + (i + 2))
    const parsed = unitRow.safeParse(Object.fromEntries(headers.map((name, j) => [name, values[j]])))
    if (!parsed.success)
      fail(400, 'Invalid CSV record ' + (i + 2) + ': ' + parsed.error.issues.map((x) => x.path.join('.')).join(', '))
    const row = parsed.data
    const code = 'T' + row.towerNumber + '-' + pad(row.floorNumber) + pad(row.unitNumber)
    const key = JSON.stringify([row.projectCode, code])
    if (seen.has(key)) fail(409, 'Duplicate unit in CSV record ' + (i + 2))
    seen.add(key)
    return { ...row, code }
  })
  const inserted = await db.$transaction(async (tx) => {
    const projects = await tx.project.findMany({
      where: { code: { in: [...new Set(rows.map((r) => r.projectCode))] } },
      select: { code: true, id: true, towers: { select: { id: true, number: true } },
        phases: { select: { id: true, sequence: true } } },
    })
    const lookup = new Map(projects.map((p) => [p.code, p]))
    const data: Prisma.UnitCreateManyInput[] = rows.map(({ projectCode, towerNumber, phaseSequence, ...row }, i) => {
      const p = lookup.get(projectCode)
      const tower = p?.towers.find((t) => t.number === towerNumber)
      const phase = p?.phases.find((ph) => ph.sequence === phaseSequence)
      if (!p || !tower || !phase) fail(400, 'Unknown project, tower or phase on CSV record ' + (i + 2))
      return { ...row, projectId: p.id, towerId: tower.id, releasePhaseId: phase.id, status: 'BLOCKED' }
    })
    // Existing unit/position conflicts reject the full transaction; no upsert.
    return tx.unit.createMany({ data })
  }, { timeout: 15000 })
  res.status(201).json({ imported: inserted.count })
})

const csvCell = (input: unknown) => {
  let value = input == null ? '' : String(input)
  // Prevent spreadsheet formulas, including those hidden after whitespace.
  if (/^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(value)) value = "'" + value
  return '"' + value.replace(/"/g, '""') + '"'
}
const csvLine = (cells: readonly unknown[]) => cells.map(csvCell).join(',')

exchange.get('/bookings', async (req, res) => {
  if (!['ADMIN', 'MANAGER'].includes(res.locals.actor.role)) fail(403, 'Manager or administrator required')
  const { projectCode } = z.strictObject({ projectCode: field.optional() }).parse(req.query)
  const project = projectCode === undefined ? null : await db.project.findUniqueOrThrow({
    where: { code: projectCode }, select: { id: true },
  })
  const rows = await db.booking.findMany({
    where: project ? { unit: { projectId: project.id } } : {},
    select: {
      reference: true, bookedAt: true, cancelledAt: true, plan: true, snapshot: true,
      unit: { select: { code: true, tower: { select: { name: true, project: { select: { code: true } } } } } },
      rep: { select: { email: true } },
    },
    orderBy: { id: 'asc' },
    take: maxBookings + 1,
  })
  if (rows.length > maxBookings) fail(400, 'Export at most 10000 bookings; filter by project')
  const lines = rows.map(({ reference, bookedAt, cancelledAt, plan, snapshot, unit, rep }) => {
    const locked = snapshot as Record<string, unknown>
    return csvLine([reference, locked.code ?? unit.tower.project.code, locked.tower ?? unit.tower.name,
      locked.unit ?? unit.code, bookedAt.toISOString(), cancelledAt?.toISOString(),
      cancelledAt ? 'CANCELLED' : 'BOOKED', plan, locked.list, locked.discount, locked.realised,
      locked.total, rep.email])
  })
  // Export deliberately omits buyer and co-applicant details.
  res.attachment('valugrid-bookings.csv').type('text/csv').send([csvLine(exportHeaders), ...lines, ''].join('\r\n'))
})

