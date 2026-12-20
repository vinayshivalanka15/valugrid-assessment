import { Router } from 'express'
import { z } from 'zod'
import {
  Prisma,
  DiscountReason,
  type DiscountPolicy,
  type Role,
} from '../generated/prisma/client.js'
import { prisma as db } from '../integrations/prisma.js'
import { admin, protect, type Actor } from './auth.js'
import { identifier } from './pricing.js'
import { locked, fail } from './holds.js'

type Tx = Prisma.TransactionClient
export const discounts = Router()
discounts.use(protect)
const Decimal = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
})
const percent = z.string().regex(/^\d{1,2}(\.\d{1,2})?$/)
const deal = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{2,49}$/)
const calc = z.strictObject({
  unitId: identifier,
  percent,
  priceId: identifier,
})
const input = calc.extend({
  reason: z.enum(DiscountReason),
  deal,
  policyId: identifier,
})
const policyForm = z.strictObject({
  id: identifier,
  sales: percent,
  manager: percent,
  administrator: percent,
})

async function policy(tx: Tx) {
  await tx.$queryRaw`SELECT id FROM "DiscountPolicy" ORDER BY id DESC LIMIT 1 FOR SHARE`
  return tx.discountPolicy.findFirstOrThrow({ orderBy: { id: 'desc' } })
}
discounts.get('/policy', async (_req, res) => {
  const limits = await db.discountPolicy.findFirstOrThrow({
    orderBy: { id: 'desc' },
  })
  res.json({ ...limits, reasons: Object.values(DiscountReason) })
})
discounts.put('/policy', admin, async (req, res) => {
  const { id, ...data } = policyForm.parse(req.body)
  if (
    new Decimal(data.sales).gt(data.manager) ||
    new Decimal(data.manager).gt(data.administrator) ||
    new Decimal(data.administrator).lte(0)
  )
    fail(400, 'Use ascending limits with a positive final ceiling')
  const result = await db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE "DiscountPolicy" IN EXCLUSIVE MODE`
    const current = await tx.discountPolicy.findFirstOrThrow({
      orderBy: { id: 'desc' },
    })
    if (id !== current.id) fail(409, 'Policy changed. Refresh before editing.')
    return tx.discountPolicy.create({ data })
  })
  res.json(result)
})

function calculate(
  price: Prisma.Decimal,
  rate: string,
  role: Role,
  limits: DiscountPolicy,
) {
  const pct = new Decimal(rate)
  if (pct.lte(0) || pct.gt(limits.administrator.toString()))
    fail(400, 'Enter a positive percentage within the administrator ceiling')
  const own = {
    SALES_REP: limits.sales,
    MANAGER: limits.manager,
    ADMIN: limits.administrator,
  }[role]
  const authority: Role | null = pct.lte(own.toString())
    ? null
    : role === 'SALES_REP' && pct.lte(limits.manager.toString())
      ? 'MANAGER'
      : 'ADMIN'
  const value = new Decimal(price.toString())
  const amount = value.mul(pct).div(100).toDecimalPlaces(2)
  if (amount.lte(0) || amount.gte(value))
    fail(
      400,
      'Discount must leave a positive price and save at least one paise',
    )
  return {
    authority,
    amount: amount.toFixed(2),
    realised: value.minus(amount).toFixed(2),
  }
}

// Serialize with repricing and unit transitions. Do not trust a browser-supplied price.
async function context(tx: Tx, unitId: number, actor: Actor) {
  const { unit, released } = await locked(tx, unitId, actor)
  if (!released || !['AVAILABLE', 'ON_HOLD'].includes(unit.status))
    fail(409, 'Unit is not open for a deal')
  await tx.$queryRaw`SELECT id FROM "Tower" WHERE id=${unit.towerId} FOR UPDATE`
  const price = await tx.priceHistory.findFirstOrThrow({
    where: { unitId },
    orderBy: { id: 'desc' },
  })
  const limits = await policy(tx)
  return { unit, price, limits }
}

discounts.post('/preview', async (req, res) => {
  const data = calc.parse(req.body)
  const actor: Actor = res.locals.actor
  const result = await db.$transaction(async (tx) => {
    const { price, limits } = await context(tx, data.unitId, actor)
    if (price.id !== data.priceId) fail(409, 'Price changed. Refresh the unit.')
    return {
      list: price.newPrice.toFixed(2),
      percent: data.percent,
      policyId: limits.id,
      ...calculate(price.newPrice, data.percent, actor.role, limits),
    }
  })
  res.json(result)
})

export async function requestDiscount(actor: Actor, body: unknown) {
  const data = input.parse(body)
  return db.$transaction(async (tx) => {
    const { unit, price, limits } = await context(tx, data.unitId, actor)
    if (unit.holds.length && unit.holds[0].heldByUserId !== actor.id)
      fail(409, 'Another user holds this unit')
    if (price.id !== data.priceId || limits.id !== data.policyId)
      fail(409, 'Refresh this quote and try again')
    const impact = calculate(price.newPrice, data.percent, actor.role, limits)
    const key = { unitId: unit.id, requesterId: actor.id, deal: data.deal }
    if (
      await tx.discountRequest.findFirst({ where: { ...key, status: 'USED' } })
    )
      fail(409, 'Deal already used')
    await tx.discountRequest.updateMany({
      where: { ...key, status: { in: ['APPROVED', 'PENDING'] } },
      data: { status: 'SUPERSEDED' },
    })
    return tx.discountRequest.create({
      data: {
        ...data,
        ...impact,
        requesterId: actor.id,
        status: impact.authority ? 'PENDING' : 'APPROVED',
      },
    })
  })
}

discounts.post('/requests', async (req, res) => {
  res.status(201).json(await requestDiscount(res.locals.actor, req.body))
})

discounts.get('/requests', async (req, res) => {
  const actor: Actor = res.locals.actor
  const limits = await db.discountPolicy.findFirstOrThrow({
    orderBy: { id: 'desc' },
  })
  const result = await db.discountRequest.findMany({
    where: {
      ...(actor.role === 'SALES_REP' ? { requesterId: actor.id } : {}),
      ...(actor.role === 'ADMIN'
        ? {}
        : { unit: { releasePhase: { status: 'RELEASED' } } }),
    },
    include: {
      requester: { select: { email: true } },
      reviewer: { select: { email: true } },
      quote: { select: { newPrice: true } },
      unit: {
        select: {
          code: true,
          status: true,
          tower: { select: { project: { select: { code: true } } } },
          prices: { orderBy: { id: 'desc' }, take: 1, select: { id: true } },
        },
      },
    },
    orderBy: { id: 'desc' },
  })
  res.json(
    result.map(({ unit, ...r }) => {
      const stale =
        r.policyId !== limits.id ||
        unit.prices[0]?.id !== r.priceId ||
        !['AVAILABLE', 'ON_HOLD'].includes(unit.status)
      return {
        ...r,
        unitCode: unit.code,
        project: unit.tower.project.code,
        stale,
        canReview:
          !stale &&
          r.status === 'PENDING' &&
          actor.id !== r.requesterId &&
          (actor.role === 'ADMIN' || actor.role === r.authority),
      }
    }),
  )
})

discounts.post('/requests/:id/review', async (req, res) => {
  const id = identifier.parse(req.params.id),
    actor: Actor = res.locals.actor
  const { status, comment } = z
    .strictObject({
      status: z.enum(['APPROVED', 'REJECTED']),
      comment: z.string().trim().min(1).max(500),
    })
    .parse(req.body)
  if (actor.role === 'SALES_REP') fail(403, 'Reviewer required')
  const decision = await db.$transaction(async (tx) => {
    const request = await tx.discountRequest.findUniqueOrThrow({
      where: { id },
    })
    if (request.requesterId === actor.id)
      fail(403, 'Independent review required')
    if (actor.role !== 'ADMIN' && actor.role !== request.authority)
      fail(403, 'Administrator approval required')
    const { price, limits } = await context(tx, request.unitId, actor)
    if (request.priceId !== price.id || request.policyId !== limits.id)
      fail(409, 'Price or policy changed. Request a new discount.')
    if (
      request.percent.gt(
        actor.role === 'ADMIN' ? limits.administrator : limits.manager,
      )
    )
      fail(403, 'Outside your limit')
    const change = await tx.discountRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status, comment, reviewerId: actor.id, reviewedAt: new Date() },
    })
    if (!change.count) fail(409, 'Request is no longer pending')
    return { id, status }
  })
  res.json(decision)
})

// Call only inside the future booking transaction. Rollback restores the approval.
export async function consumeDiscount(
  tx: Tx,
  actor: Actor,
  selection: unknown,
) {
  const {
    id,
    unitId,
    deal: reference,
  } = z
    .strictObject({ id: identifier, unitId: identifier, deal })
    .parse(selection)
  const { unit, price, limits } = await context(tx, unitId, actor)
  if (
    actor.role === 'MANAGER' ||
    unit.holds.some((h) => h.heldByUserId !== actor.id)
  )
    fail(403, 'Cannot use this discount')
  const where = {
    id,
    unitId,
    requesterId: actor.id,
    deal: reference,
    priceId: price.id,
    policyId: limits.id,
    status: 'APPROVED' as const,
  }
  const used = await tx.discountRequest.updateMany({
    where,
    data: { status: 'USED', usedAt: new Date() },
  })
  if (used.count !== 1)
    fail(409, 'A current approved discount for this deal is required')
  return tx.discountRequest.findUniqueOrThrow({ where: { id } })
}
