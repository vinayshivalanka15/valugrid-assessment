import { Router } from 'express'
import { z } from 'zod'
import { prisma as db } from '../integrations/prisma.js'
import { admin, protect } from './auth.js'

export const identity = Router()
identity.use(protect, admin)

identity.get('/users', async (_req, res) =>
  res.json(
    await db.user.findMany({
      select: { id: true, email: true, role: true },
      orderBy: { id: 'asc' },
    }),
  ),
)

identity.patch('/users/:id', async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id)
  const data = z
    .strictObject({ role: z.enum(['ADMIN', 'MANAGER', 'SALES_REP']) })
    .parse(req.body)
  if (res.locals.actor.id === id && data.role !== 'ADMIN')
    return res
      .status(409)
      .json({ error: 'Use another administrator to change your own role' })
  res.json(
    await db.user.update({
      where: { id },
      data,
      select: { id: true, email: true, role: true },
    }),
  )
})

identity.delete('/users/:id', async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id)
  if (res.locals.actor.id === id)
    return res
      .status(409)
      .json({ error: 'Cannot remove the current administrator' })
  await db.user.delete({ where: { id } })
  res.status(204).end()
})
