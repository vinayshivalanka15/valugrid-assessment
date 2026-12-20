import { expect, it, afterAll } from 'vitest'
import { market, api } from './market.js'
import { prisma as db } from '../src/integrations/prisma.js'
afterAll(() => db.$disconnect())
const settings = {
  baseRate: '6000',
  floorRise: '10',
  towerPremium: '50',
  cornerPremium: '25.01',
  viewPremiums: { river: '500' },
  stepRate: '250',
  threshold: 2,
  revision: 1,
}
it('prices precise floor, tower, corner and view components and rejects stale or unauthorized edits', async () => {
  const { admin, rep, tower, unit } = await market()
  const u = await unit(1)
  const path = '/api/pricing/towers/' + tower.id
  const put = (auth: string) =>
    api.put(path).set('Authorization', auth).send(settings)
  await put(rep.auth).expect(403)
  await put(admin.auth).expect(200)
  await put(admin.auth).expect(409)
  const history = await api
    .get('/api/pricing/units/' + u.id)
    .set('Authorization', rep.auth)
    .expect(200)
  expect(history.body[0]).toMatchObject({
    previousPrice: '6003300',
    newPrice: '6103880.01',
  })
  const page = await api
    .get(
      '/api/inventory/units?projectId=' +
        u.projectId +
        '&min=6103880.01&max=6103880.01',
    )
    .set('Authorization', rep.auth)
    .expect(200)
  expect(page.body.total).toBe(1)
})
it('serializes concurrent bookings, locks prior prices, ignores repeats and never reverses a ladder', async () => {
  const { admin, tower, unit } = await market()
  const path = '/api/pricing/towers/' + tower.id
  await api
    .put(path)
    .set('Authorization', admin.auth)
    .send(settings)
    .expect(200)
  const a = await unit(1),
    b = await unit(2),
    c = await unit(3)
  const book = (id: number) =>
    db.unit.update({ where: { id }, data: { status: 'BOOKED' } })
  await Promise.all([book(a.id), book(b.id)])
  await book(b.id)
  const state = await api.get(path).set('Authorization', admin.auth).expect(200)
  expect(state.body).toMatchObject({
    baseRate: '6250',
    remaining: 2,
    next: '6500.00',
  })
  const latest = async (unitId: number) =>
    (
      await db.priceHistory.findFirstOrThrow({
        where: { unitId },
        orderBy: { id: 'desc' },
      })
    ).newPrice.toFixed(2)
  expect(await latest(a.id)).toBe('6103880.01')
  expect(await latest(b.id)).toBe('6103880.01')
  expect(await latest(c.id)).toBe('6354017.51')
  await db.unit.update({ where: { id: a.id }, data: { status: 'CANCELLED' } })
  expect(await latest(a.id)).toBe('6354017.51')
  expect(
    (
      await db.tower.findUniqueOrThrow({ where: { id: tower.id } })
    ).baseRate.toString(),
  ).toBe('6250')
  expect(
    await db.priceHistory.count({
      where: { unitId: a.id, reason: 'Booking price locked' },
    }),
  ).toBe(1)
})
it('rolls back a milestone with its parent transaction', async () => {
  const { tower, unit } = await market()
  const a = await unit(1)
  await db.tower.update({
    where: { id: tower.id },
    data: { threshold: 1, stepRate: '100' },
  })
  await expect(
    db.$transaction(async (tx) => {
      await tx.unit.update({ where: { id: a.id }, data: { status: 'BOOKED' } })
      throw Error('abort')
    }),
  ).rejects.toThrow('abort')
  expect(await db.priceHistory.count({ where: { unitId: a.id } })).toBe(1)
  expect(
    (
      await db.tower.findUniqueOrThrow({ where: { id: tower.id } })
    ).baseRate.toString(),
  ).toBe('6000')
})
