import { Router } from 'express'
import { z } from 'zod'
import { Prisma } from '../generated/prisma/client.js'
import { prisma as db } from '../integrations/prisma.js'
import { admin, protect } from './auth.js'
import { fail } from './holds.js'

export const pricing = Router()
pricing.use(protect)
export const identifier = z.coerce.number().int().min(1).max(2147483647)
const amount = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/)
const rules = z.strictObject({
  baseRate: amount.refine((v) => new Prisma.Decimal(v).gt(0)),
  floorRise: amount,
  towerPremium: amount,
  cornerPremium: amount,
  viewPremiums: z.record(
    z.string().trim().min(1).max(100).toLowerCase(),
    amount,
  ),
  threshold: z.number().int().min(1).max(100000),
  stepRate: amount,
  revision: z.number().int().positive(),
})

pricing.get('/towers/:id', async (req, res) => {
  const id = identifier.parse(req.params.id)
  const allowed =
    res.locals.actor.role === 'ADMIN'
      ? {}
      : { releasePhase: { status: 'RELEASED' as const } }
  const tower = await db.tower.findFirstOrThrow({
    where: {
      id,
      ...(res.locals.actor.role === 'ADMIN'
        ? {}
        : { units: { some: allowed } }),
    },
  })
  const history = await db.towerRate.findMany({
    where: { towerId: id },
    orderBy: { id: 'asc' },
  })
  const enabled = tower.stepRate.gt(0)
  res.json({
    ...tower,
    remaining: enabled ? tower.threshold - tower.progress : null,
    next: enabled ? tower.baseRate.plus(tower.stepRate).toFixed(2) : null,
    history,
  })
})
pricing.get('/units/:id', async (req, res) => {
  const id = identifier.parse(req.params.id)
  const unit = await db.unit.findFirstOrThrow({
    where: {
      id,
      ...(res.locals.actor.role === 'ADMIN'
        ? {}
        : { releasePhase: { status: 'RELEASED' } }),
    },
    select: { prices: { orderBy: { id: 'desc' } } },
  })
  res.json(unit.prices)
})
pricing.put('/towers/:id', admin, async (req, res) => {
  const id = identifier.parse(req.params.id)
  const { revision, ...data } = rules.parse(req.body)
  if (
    new Prisma.Decimal(data.baseRate).plus(data.stepRate).gte('1000000000000')
  )
    fail(400, 'Projected rate exceeds storage limit')
  const result = await db.$transaction(async (tx) => {
    const current = await tx.tower.findUniqueOrThrow({ where: { id } })
    const reset =
      current.threshold !== data.threshold ||
      !current.stepRate.equals(data.stepRate)
    const change = await tx.tower.updateMany({
      where: { id, revision },
      data: {
        ...data,
        revision: { increment: 1 },
        ...(reset ? { progress: 0 } : {}),
      },
    })
    if (!change.count) fail(409, 'Pricing changed. Refresh and try again.')
    return tx.tower.findUniqueOrThrow({ where: { id } })
  })
  res.json(result)
})
