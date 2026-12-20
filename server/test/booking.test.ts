import { it, expect, afterAll } from 'vitest'
import { api, market } from './market.js'
import { prisma as db } from '../src/integrations/prisma.js'
afterAll(() => db.$disconnect())
export const buyer = {
  name: 'Test Person',
  email: 'demo@example.com',
  phone: '+919876543210',
}
it('books once, locks prices, preserves a historical snapshot and cancels atomically', async () => {
  const { admin, rep, unit, tower } = await market()
  await db.tower.update({
    where: { id: tower.id },
    data: { threshold: 1, stepRate: '250' },
  })
  const a = await unit(1),
    b = await unit(2)
  const price = await db.priceHistory.findFirstOrThrow({
    where: { unitId: a.id },
  })
  const fields = { unitId: a.id, priceId: price.id, chargeId: 1 }
  const send = (actor = rep, extra = {}) =>
    api
      .post('/api/studio/book')
      .set('Authorization', actor.auth)
      .send({ ...fields, buyer, plan: 'Milestone', ...extra })
  await api
    .post('/api/studio/sheet')
    .set('Authorization', rep.auth)
    .send(fields)
    .expect('Content-Type', /pdf/)
    .expect(200)
  await api
    .post('/api/inventory/units/' + a.id + '/hold')
    .set('Authorization', admin.auth)
    .expect(200)
  await send().expect(409)
  await db.unitHold.updateMany({
    where: { unitId: a.id },
    data: { createdAt: new Date(1), expiresAt: new Date(100) },
  })
  const both = await Promise.all([send(), send(admin)])
  expect(both.map((r) => r.status).sort()).toEqual([201, 409])
  expect(both.find((r) => r.status === 201)?.body.snapshot).toMatchObject({
    list: '6003300.00',
    total: '6799663.00',
  })
  expect(
    (
      await db.priceHistory.findFirstOrThrow({
        where: { unitId: b.id },
        orderBy: { id: 'desc' },
      })
    ).newPrice.toString(),
  ).toBe('6253437.5')
  await expect(
    db.booking.updateMany({ where: { unitId: a.id }, data: { snapshot: {} } }),
  ).rejects.toThrow()
  await api
    .post('/api/inventory/units/' + a.id + '/cancel')
    .set('Authorization', admin.auth)
    .expect(200)
  expect(
    await db.booking.count({ where: { unitId: a.id, cancelledAt: null } }),
  ).toBe(0)
})
it('rejects pending discounts then consumes a manager approval at booking', async () => {
  const { rep, manager, unit } = await market()
  const a = await unit(1)
  const { id: priceId } = await db.priceHistory.findFirstOrThrow({
    where: { unitId: a.id },
  })
  const policy = await db.discountPolicy.findFirstOrThrow({
    orderBy: { id: 'desc' },
  })
  const selection = { priceId, unitId: a.id, deal: 'TEST' }
  const r = await api
    .post('/api/discounts/requests')
    .set('Authorization', rep.auth)
    .send({
      ...selection,
      percent: '2',
      policyId: policy.id,
      reason: 'LOYALTY',
    })
    .expect(201)
  const send = () =>
    api
      .post('/api/studio/book')
      .set('Authorization', rep.auth)
      .send({
        ...selection,
        buyer,
        chargeId: 1,
        discountId: r.body.id,
        plan: 'Milestone',
      })
  await send().expect(409)
  await api
    .post('/api/discounts/requests/' + r.body.id + '/review')
    .set('Authorization', manager.auth)
    .send({ status: 'APPROVED', comment: 'Reviewed' })
    .expect(200)
  expect((await send().expect(201)).body.snapshot.realised).toBe('5883234.00')
})
