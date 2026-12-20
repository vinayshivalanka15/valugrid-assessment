import { Router } from 'express'
import { releaseDue } from './phases.js'
import { z } from 'zod'
import { Prisma, InventoryStatus } from '../generated/prisma/client.js'
import { prisma as db } from '../integrations/prisma.js'
import { admin, protect, type Actor } from './auth.js'
import { expireDue, fail, locked, transition } from './holds.js'
import { env } from '../config/env.js'

export const inventory = Router()
inventory.use(protect)
const id = z.number().int().positive().max(2147483647)
const param = z.coerce.number().pipe(id)
const text = z.string().trim().min(1).max(100)
const money = z
  .string()
  .regex(/^\d{1,12}(\.\d{1,2})?$/)
  .refine((v) => new Prisma.Decimal(v).gt(0))
const project = z.strictObject({
  name: text,
  location: text,
  code: text.toUpperCase(),
})
const tower = z.strictObject({
  projectId: id,
  name: text,
  number: id,
  baseRate: money,
})
const unit = z.strictObject({
  projectId: id,
  towerId: id,
  releasePhaseId: id,
  floorNumber: z.number().int().min(0).max(99),
  unitNumber: id.max(99),
  carpetArea: money.refine((v) => new Prisma.Decimal(v).lt('100000000')),
  bhk: z
    .string()
    .regex(/^\d{1,3}(\.\d)?$/)
    .refine((v) => Number(v) > 0),
  facing: text,
  view: text,
  isCorner: z.boolean(),
})

inventory.get('/projects', async (_req, res) => {
  const allowed: Prisma.ReleasePhaseWhereInput =
    res.locals.actor.role === 'ADMIN' ? {} : { status: 'RELEASED' }
  const visible = { units: { some: { releasePhase: allowed } } }
  const projects = await db.project.findMany({
    where:
      res.locals.actor.role === 'ADMIN' ? {} : { phases: { some: allowed } },
    include: {
      phases: {
        where: allowed,
        orderBy: { sequence: 'asc' },
        include: { _count: { select: { units: true } } },
      },
      towers: {
        where: res.locals.actor.role === 'ADMIN' ? {} : visible,
        orderBy: { number: 'asc' },
      },
    },
    orderBy: { id: 'asc' },
  })
  const totals = await db.unit.groupBy({
    by: ['releasePhaseId'],
    where: { status: 'BOOKED', releasePhase: allowed },
    _count: true,
  })
  res.json({
    projects: projects.map((p) => ({
      ...p,
      phases: p.phases.map((f) => ({
        ...f,
        sold: totals.find((t) => t.releasePhaseId === f.id)?._count ?? 0,
      })),
    })),
    holdHours: env.HOLD_HOURS,
  })
})
inventory.post('/projects', admin, async (req, res) => {
  res
    .status(201)
    .json(await db.project.create({ data: project.parse(req.body) }))
})
inventory.patch('/projects/:id', admin, async (req, res) => {
  res.json(
    await db.project.update({
      where: { id: param.parse(req.params.id) },
      data: project.omit({ code: true }).parse(req.body),
    }),
  )
})
inventory.post('/towers', admin, async (req, res) => {
  res.status(201).json(await db.tower.create({ data: tower.parse(req.body) }))
})
inventory.patch('/towers/:id', admin, async (req, res) => {
  res.json(
    await db.tower.update({
      where: { id: param.parse(req.params.id) },
      data: tower.pick({ name: true }).parse(req.body),
    }),
  )
})
inventory.post('/phases', admin, async (req, res) => {
  const data = z
    .strictObject({ projectId: id, name: text, sequence: id })
    .parse(req.body)
  res.status(201).json(await db.releasePhase.create({ data }))
})
inventory.patch('/phases/:id', admin, async (req, res) => {
  const data = z
    .strictObject({
      autoReleasePercent: z
        .string()
        .regex(/^(?:100(?:\.00?)?|\d{1,2}(?:\.\d{1,2})?)$/)
        .nullable(),
    })
    .parse(req.body)
  const id = param.parse(req.params.id)
  await db.releasePhase.update({ where: { id, status: 'PENDING' }, data })
  await releaseDue()
  res.json(await db.releasePhase.findUniqueOrThrow({ where: { id } }))
})
inventory.post('/phases/:id/release', admin, async (req, res) => {
  res.json(
    await db.releasePhase.update({
      where: { id: param.parse(req.params.id), status: 'PENDING' },
      data: {
        status: 'RELEASED',
        releasedAt: new Date(),
        releaseMethod: 'Manual',
        releasedById: res.locals.actor.id,
      },
    }),
  )
})
inventory.post('/units', admin, async (req, res) => {
  const data = unit.parse(req.body)
  const t = await db.tower.findUniqueOrThrow({
    where: { id: data.towerId, projectId: data.projectId },
  })
  const pad = (n: number) => String(n).padStart(2, '0')
  const code =
    'T' + t.number + '-' + pad(data.floorNumber) + pad(data.unitNumber)
  res.status(201).json(await db.unit.create({ data: { ...data, code } }))
})
inventory.patch('/units/:id', admin, async (req, res) => {
  const unitId = param.parse(req.params.id)
  const data = unit
    .omit({
      projectId: true,
      towerId: true,
      floorNumber: true,
      unitNumber: true,
    })
    .parse(req.body)
  res.json(
    await db.$transaction(async (tx) => {
      const { unit } = await locked(tx, unitId, res.locals.actor)
      if (unit.status !== 'BLOCKED') fail(409, 'Block the unit before editing')
      return tx.unit.update({
        where: { id: unitId },
        data: { ...data, projectId: unit.projectId },
      })
    }),
  )
})
const filters = z.strictObject({
  projectId: param,
  towerId: param.optional(),
  page: param.default(1),
  floorNumber: z.coerce.number().int().min(0).max(99).optional(),
  bhk: text.regex(/^\d{1,3}(\.\d)?$/).optional(),
  facing: text.optional(),
  view: text.optional(),
  q: text.optional(),
  status: z.enum(InventoryStatus).optional(),
  min: text.regex(/^\d{1,20}(\.\d{1,2})?$/).optional(),
  max: text.regex(/^\d{1,20}(\.\d{1,2})?$/).optional(),
  withCounts: z.literal('1').optional(),
})
const include = {
  prices: { orderBy: { id: 'desc' }, take: 1 },
  tower: true,
  releasePhase: true,
  holds: {
    where: { status: 'ACTIVE' },
    select: { expiresAt: true, heldByUserId: true },
  },
} satisfies Prisma.UnitInclude
type Row = Prisma.UnitGetPayload<{ include: typeof include }>
function present({ holds, prices, ...row }: Row, actor: Actor) {
  return {
    ...row,
    listPrice: prices[0].newPrice.toFixed(2),
    priceId: prices[0].id,
    basePrice: row.carpetArea.mul(row.tower.baseRate).toFixed(2),
    expiresAt: holds[0]?.expiresAt,
    mine: holds[0]?.heldByUserId === actor.id,
  }
}
function visibility(actor: Actor): Prisma.UnitWhereInput {
  return actor.role === 'ADMIN' ? {} : { releasePhase: { status: 'RELEASED' } }
}
inventory.get('/units', async (req, res) => {
  const actor: Actor = res.locals.actor
  const {
    projectId,
    towerId,
    page,
    floorNumber,
    bhk,
    status,
    facing,
    view,
    q,
    min,
    max,
    withCounts,
  } = filters.parse(req.query)
  if (page > 1000000) fail(400, 'Invalid page')
  await expireDue()
  const where: Prisma.UnitWhereInput = {
    projectId,
    towerId,
    floorNumber,
    bhk,
    status,
    ...visibility(actor),
    facing: { contains: facing, mode: 'insensitive' },
    view: { contains: view, mode: 'insensitive' },
    code: { contains: q, mode: 'insensitive' },
  }
  if (min || max) {
    const matches = await db.$queryRaw<{ id: number }[]>`
      SELECT u.id FROM "Unit" u
      JOIN LATERAL (SELECT "newPrice" FROM "PriceHistory" WHERE "unitId"=u.id ORDER BY id DESC LIMIT 1) h ON true
      JOIN "ReleasePhase" p ON p.id=u."releasePhaseId"
      WHERE u."projectId"=${projectId} AND (${actor.role === 'ADMIN'} OR p.status='RELEASED')
      AND h."newPrice" BETWEEN ${min ?? '0'}::numeric AND ${max ?? '1e29'}::numeric`
    where.id = { in: matches.map((m) => m.id) }
  }
  const size = 100
  const { total, rows, counts } = await db.$transaction(
    async (tx) => {
      const total = await tx.unit.count({ where })
      const rows = await tx.unit.findMany({
        where,
        include,
        orderBy: [
          { tower: { number: 'asc' } },
          { floorNumber: 'desc' },
          { unitNumber: 'asc' },
        ],
        take: size,
        skip: (page - 1) * size,
      })
      const grouped = withCounts ? await tx.unit.groupBy({
        by: ['status'],
        where: { projectId, towerId, ...visibility(actor) },
        _count: true,
      }) : undefined
      const counts = grouped ? {
        total: grouped.reduce((sum, group) => sum + group._count, 0),
        available: grouped.find(group => group.status === 'AVAILABLE')?._count ?? 0,
        onHold: grouped.find(group => group.status === 'ON_HOLD')?._count ?? 0,
        booked: grouped.find(group => group.status === 'BOOKED')?._count ?? 0,
      } : undefined
      return { total, rows, counts }
    },
    { isolationLevel: 'RepeatableRead' },
  )
  res.json({ total, page, size, units: rows.map((u) => present(u, actor)), ...(counts ? { counts } : {}) })
})
inventory.get('/units/:id', async (req, res) => {
  const actor = res.locals.actor
  const unitId = param.parse(req.params.id)
  await transition(unitId, 'expire', actor)
  const row = await db.unit.findFirstOrThrow({
    where: { id: unitId, ...visibility(actor) },
    include,
  })
  res.json(present(row, actor))
})
inventory.post('/units/:id/:action', async (req, res) => {
  const action = z
    .enum(['hold', 'release', 'block', 'open', 'cancel'])
    .parse(req.params.action)
  res.json(
    await transition(param.parse(req.params.id), action, res.locals.actor),
  )
})
