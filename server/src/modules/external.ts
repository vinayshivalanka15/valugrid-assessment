import { createHash, timingSafeEqual } from 'node:crypto'
import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import { env } from '../config/env.js'
import { prisma as db } from '../integrations/prisma.js'
import { DiscountReason, type Prisma } from '../generated/prisma/client.js'
import type { Actor } from './auth.js'
import { book } from './booking.js'
import { requestDiscount } from './discounts.js'
import { fail, transition } from './holds.js'

export const external = Router()
const digest = (value: string) => createHash('sha256').update(value).digest()
const id = z.number().int().positive().max(2147483647)
const projectFormat = z.string().trim().min(1).max(64)
const unitFormat = z.string().regex(/^T[1-9]\d{0,9}-\d{4}$/)
const phone = z.string().regex(/^\+91\d{10}$/)
const pagination = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
})

external.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (!env.VG_EXTERNAL_API_KEY)
    return res.status(503).json({ error: 'Integration unavailable' })
  const supplied = req.get('X-API-Key')
  if (!supplied || !timingSafeEqual(digest(supplied), digest(env.VG_EXTERNAL_API_KEY)))
    return res.status(401).json({ error: 'Invalid API key' })
  next()
})

const integrationRep: RequestHandler = async (_req, res, next) => {
  const rep = env.VG_EXTERNAL_REP_EMAIL && await db.user.findFirst({
    where: { email: env.VG_EXTERNAL_REP_EMAIL, role: 'SALES_REP' },
    select: { id: true, role: true, email: true },
  })
  if (!rep) return res.status(503).json({ error: 'Integration sales representative is not configured' })
  res.locals.integrationRep = rep
  next()
}

async function project(code: unknown) {
  const result = await db.project.findUnique({
    where: { code: projectFormat.parse(code) },
    select: { id: true, code: true },
  })
  if (!result) fail(404, 'Project not found')
  return result
}

const visible = (projectId: number) => ({
  projectId,
  releasePhase: { status: 'RELEASED' as const },
})
async function unit(projectId: number, code: unknown) {
  const match = await db.unit.findFirst({
    where: { ...visible(projectId), code: unitFormat.parse(code) },
    select: { id: true, code: true, status: true },
  })
  if (!match) fail(404, 'Unit not found')
  return match
}

const base = '/projects/:projectCode'
external.get(base + '/units', async (req, res) => {
  const p = await project(req.params.projectCode)
  const { limit, offset } = pagination.parse(req.query)
  const rows = await db.unit.findMany({
    where: visible(p.id),
    orderBy: { code: 'asc' }, skip: offset, take: limit + 1,
    select: { code: true, status: true, floorNumber: true, bhk: true, carpetArea: true, view: true, facing: true },
  })
  res.json({ projectCode: p.code, nextOffset: rows.length > limit ? offset + limit : null, units: rows.slice(0, limit).map(({ code, ...row }) => ({ unitCode: code, ...row })) })
})
external.get(base + '/units/:unitCode', async (req, res) => {
  const p = await project(req.params.projectCode)
  const u = await unit(p.id, req.params.unitCode)
  res.json({ projectCode: p.code, unitCode: u.code, status: u.status })
})

async function currentPrice(unitId: number) {
  return db.priceHistory.findFirstOrThrow({
    where: { unitId },
    orderBy: { id: 'desc' },
    select: { id: true, newPrice: true, baseRate: true, context: true, createdAt: true },
  })
}
async function currentCharge() {
  return db.chargeRule.findFirstOrThrow({ orderBy: { id: 'desc' }, select: { id: true } })
}
external.get(base + '/units/:unitCode/price', async (req, res) => {
  const p = await project(req.params.projectCode)
  const u = await unit(p.id, req.params.unitCode)
  const [quote, charge, policy] = await Promise.all([
    currentPrice(u.id), currentCharge(),
    db.discountPolicy.findFirstOrThrow({ orderBy: { id: 'desc' }, select: { id: true } }),
  ])
  res.json({
    projectCode: p.code, unitCode: u.code, currency: 'INR',
    priceId: quote.id, chargeId: charge.id, policyId: policy.id,
    listPrice: quote.newPrice.toFixed(2), baseRate: quote.baseRate.toFixed(2),
    components: quote.context, effectiveAt: quote.createdAt,
  })
})

external.post(base + '/holds', integrationRep, async (req, res) => {
  const p = await project(req.params.projectCode)
  const data = z.strictObject({ unitCode: unitFormat, buyerPhone: phone }).parse(req.body)
  const u = await unit(p.id, data.unitCode)
  const held = await transition(u.id, 'hold', res.locals.integrationRep, data.buyerPhone)
  res.status(201).json({ projectCode: p.code, unitCode: u.code, status: held?.status, expiresAt: held?.expiresAt })
})

const bookingInput = z.strictObject({
  unitCode: unitFormat,
  buyerPhone: phone,
  buyerName: z.string().trim().min(2).max(100).optional(),
  buyerEmail: z.email().max(254).optional(),
  plan: z.enum(['Construction linked', 'Down payment', 'Milestone']).default('Construction linked'),
  priceId: id.optional(), chargeId: id.optional(), discountId: id.optional(),
  deal: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{2,49}$/).optional(),
}).refine(x => (x.priceId === undefined) === (x.chargeId === undefined), { path: ['priceId'], message: 'Supply priceId and chargeId together' })

external.post(base + '/bookings', integrationRep, async (req, res) => {
  const p = await project(req.params.projectCode)
  const data = bookingInput.parse(req.body)
  const u = await unit(p.id, data.unitCode)
  const [priceId, chargeId] = await Promise.all([
    data.priceId ?? currentPrice(u.id).then(price => price.id),
    data.chargeId ?? currentCharge().then(charge => charge.id),
  ])
  const result = await book(res.locals.integrationRep, {
    unitId: u.id, priceId, chargeId, discountId: data.discountId, deal: data.deal,
    buyer: { name: data.buyerName ?? 'External buyer', phone: data.buyerPhone, email: data.buyerEmail },
    plan: data.plan,
  }, 'integration')
  res.status(201).json({ projectCode: p.code, unitCode: u.code, ...result })
})

const bookingFields = {
  reference: true, bookedAt: true, cancelledAt: true, plan: true, snapshot: true,
  unit: { select: { code: true } },
} satisfies Prisma.BookingSelect
external.get(base + '/bookings', integrationRep, async (req, res) => {
  const p = await project(req.params.projectCode)
  const actor: Actor = res.locals.integrationRep
  const { limit, offset } = pagination.parse(req.query)
  const rows = await db.booking.findMany({
    where: { repId: actor.id, unit: { projectId: p.id } },
    orderBy: { id: 'desc' }, skip: offset, take: limit + 1, select: bookingFields,
  })
  res.json({ projectCode: p.code, nextOffset: rows.length > limit ? offset + limit : null, bookings: rows.slice(0, limit).map(({ unit, ...row }) => ({ unitCode: unit.code, ...row })) })
})

const discountFields = {
  id: true, deal: true, priceId: true, policyId: true, percent: true, reason: true, status: true,
  amount: true, realised: true, authority: true, createdAt: true, reviewedAt: true,
} satisfies Prisma.DiscountRequestSelect
external.get(base + '/discount-requests', integrationRep, async (req, res) => {
  const p = await project(req.params.projectCode)
  const actor: Actor = res.locals.integrationRep
  const { limit, offset } = pagination.parse(req.query)
  const rows = await db.discountRequest.findMany({
    where: { requesterId: actor.id, unit: visible(p.id) },
    select: { ...discountFields, unit: { select: { code: true } } },
    orderBy: { id: 'desc' }, skip: offset, take: limit + 1,
  })
  res.json({ projectCode: p.code, nextOffset: rows.length > limit ? offset + limit : null, requests: rows.slice(0, limit).map(({ unit, ...row }) => ({ unitCode: unit.code, ...row })) })
})
external.post(base + '/discount-requests', integrationRep, async (req, res) => {
  const p = await project(req.params.projectCode)
  const { unitCode, ...data } = z.strictObject({
    unitCode: unitFormat, priceId: id, policyId: id,
    reason: z.enum(DiscountReason), percent: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/),
    deal: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{2,49}$/),
  }).parse(req.body)
  const u = await unit(p.id, unitCode)
  const result = await requestDiscount(res.locals.integrationRep, { ...data, unitId: u.id })
  const { id: requestId, status, percent, amount, authority } = result
  res.status(201).json({ projectCode: p.code, unitCode, id: requestId, status, percent, amount, authority })
})

