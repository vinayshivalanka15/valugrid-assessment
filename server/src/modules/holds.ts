import { prisma } from '../integrations/prisma.js'
import { env } from '../config/env.js'
import type { Actor } from './auth.js'
import type { Prisma, InventoryStatus } from '../generated/prisma/client.js'

export function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status, publicMessage: message })
}
type Tx = Prisma.TransactionClient
export type Action = 'hold' | 'release' | 'block' | 'open' | 'cancel' | 'expire'

// Every operation obtains the same row lock before checking current state.
export async function locked(tx: Tx, id: number, actor?: Actor) {
  const admin = !actor || actor.role === 'ADMIN'
  const rows = await tx.$queryRaw<{ id: number }[]>`
    SELECT u.id FROM "Unit" u JOIN "ReleasePhase" p ON p.id=u."releasePhaseId"
    WHERE u.id=${id} AND (${admin} OR p.status='RELEASED') FOR UPDATE OF u`
  if (!rows.length) fail(404, 'Unit not found')
  const unit = await tx.unit.findUniqueOrThrow({
    where: { id },
    include: {
      releasePhase: true,
      holds: { where: { status: 'ACTIVE' } },
    },
  })
  const [{ now }] = await tx.$queryRaw<
    { now: Date }[]
  >`SELECT clock_timestamp() AS now`
  const active = unit.holds[0]
  const released = unit.releasePhase.status === 'RELEASED'
  if (active && active.expiresAt <= now) {
    await tx.unitHold.update({
      where: { id: active.id },
      data: { status: 'EXPIRED' },
    })
    unit.holds = []
    if (unit.status === 'ON_HOLD') {
      unit.status = released ? 'AVAILABLE' : 'BLOCKED'
      await tx.unit.update({ where: { id }, data: { status: unit.status } })
    }
  }
  return { unit, now, released }
}

export async function transition(id: number, action: Action, actor?: Actor, buyerPhone?: string) {
  return prisma.$transaction(async (tx) => {
    const { unit, now, released } = await locked(tx, id, actor)
    if (action === 'expire') return
    if (!actor) fail(403, 'Sign in required')
    if (actor.role === 'MANAGER')
      fail(403, 'Inventory is read-only for managers')
    const active = unit.holds[0]
    const admin = actor.role === 'ADMIN'
    let status: InventoryStatus
    let expiresAt: Date | undefined
    if (action === 'hold') {
      if (!released || unit.status !== 'AVAILABLE' || active)
        fail(409, 'Unit unavailable')
      expiresAt = new Date(now.getTime() + env.HOLD_HOURS * 3600000)
      await tx.unitHold.create({
        data: {
          unitId: id,
          heldByUserId: actor.id,
          createdAt: now,
          expiresAt,
          buyerPhone,
        },
      })
      status = 'ON_HOLD'
    } else if (action === 'release') {
      if (!active || unit.status !== 'ON_HOLD') fail(409, 'No active hold')
      if (!admin && actor.id !== active.heldByUserId)
        fail(403, 'Only the owner or administrator may release')
      await tx.unitHold.update({
        where: { id: active.id },
        data: { status: 'RELEASED' },
      })
      status = released ? 'AVAILABLE' : 'BLOCKED'
    } else {
      if (!admin) fail(403, 'Administrator required')
      if (action === 'cancel' && unit.status === 'BOOKED') {
        await tx.booking.updateMany({
          where: { unitId: id, cancelledAt: null },
          data: { cancelledAt: now },
        })
        status = 'CANCELLED'
      } else if (
        action === 'block' &&
        ['AVAILABLE', 'CANCELLED'].includes(unit.status)
      )
        status = 'BLOCKED'
      else if (
        action === 'open' &&
        released &&
        ['BLOCKED', 'CANCELLED'].includes(unit.status)
      )
        status = 'AVAILABLE'
      else fail(409, 'Transition unavailable')
    }
    await tx.unit.update({ where: { id }, data: { status } })
    return { status, ...(buyerPhone && expiresAt ? { expiresAt } : {}) }
  })
}

let sweep: Promise<void> | undefined
export function expireDue() {
  if (!sweep)
    sweep = (async () => {
      const due = await prisma.$queryRaw<{ unitId: number }[]>`
      SELECT "unitId" FROM "UnitHold" WHERE status='ACTIVE' AND "expiresAt"<=clock_timestamp()
      ORDER BY "expiresAt" LIMIT 100`
      for (const hold of due) await transition(hold.unitId, 'expire')
    })().finally(() => {
      sweep = undefined
    })
  return sweep
}
