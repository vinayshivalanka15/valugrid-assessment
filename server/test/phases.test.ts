import { it, expect, afterAll } from 'vitest'
import { market, api } from './market.js'
import { prisma as db } from '../src/integrations/prisma.js'
import { releaseDue } from '../src/modules/phases.js'
afterAll(() => db.$disconnect())
it('releases once at the prior phase threshold and never re-hides after cancellation', async () => {
  const { unit, projectId, rep, admin } = await market()
  const a = await unit(1)
  await unit(2)
  const p = await db.releasePhase.create({
    data: { projectId, name: 'Premium', sequence: 2, autoReleasePercent: '50' },
  })
  const u = await unit(3)
  await db.unit.update({
    where: { id: u.id },
    data: { releasePhaseId: p.id, status: 'BLOCKED' },
  })
  const see = () =>
    api.get('/api/inventory/units/' + u.id).set('Authorization', rep.auth)
  await see().expect(404)
  await db.unit.update({ where: { id: a.id }, data: { status: 'BOOKED' } })
  await Promise.all([releaseDue(), releaseDue()])
  await see().expect(200)
  const read = () => db.releasePhase.findUniqueOrThrow({ where: { id: p.id } })
  const before = await read()
  expect(before.releaseMethod).toBe('Automatic')
  await api
    .post('/api/inventory/units/' + a.id + '/cancel')
    .set('Authorization', admin.auth)
    .expect(200)
  await releaseDue()
  expect((await read()).releasedAt).toEqual(before.releasedAt)
})
