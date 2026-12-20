import { afterAll, it, expect } from 'vitest'
import { api, market } from './market.js'
import { prisma as db } from '../src/integrations/prisma.js'
import { consumeDiscount } from '../src/modules/discounts.js'

afterAll(() => db.$disconnect())
const root = '/api/discounts'
async function setup() {
  const { admin, rep, manager, unit, tower } = await market()
  const { id: unitId } = await unit(1)
  const { id: priceId } = await db.priceHistory.findFirstOrThrow({
    where: { unitId },
  })
  const { id: policyId } = await db.discountPolicy.findFirstOrThrow({
    orderBy: { id: 'desc' },
  })
  const deal = 'DEAL-42'
  const submit = (percent: string, who = rep, extra = {}) =>
    api
      .post(root + '/requests')
      .set('Authorization', who.auth)
      .send({
        unitId,
        priceId,
        policyId,
        deal,
        percent,
        reason: 'LOYALTY',
        ...extra,
      })
  const review = (
    id: number,
    who = manager,
    status = 'APPROVED',
    comment = 'Checked authority',
  ) =>
    api
      .post(root + '/requests/' + id + '/review')
      .set('Authorization', who.auth)
      .send({ status, comment })
  const book = (id: number, extra = {}, who = rep) =>
    db.$transaction((tx) =>
      consumeDiscount(tx, who, { id, unitId, deal, ...extra }),
    )
  return {
    rep,
    manager,
    admin,
    tower,
    priceId,
    policyId,
    unitId,
    submit,
    review,
    book,
  }
}
it('matches the simulator, auto-authorizes at the limit and binds a one-use discount to the deal', async () => {
  const { rep, admin, unitId, priceId, submit, book } = await setup()
  const preview = await api
    .post(root + '/preview')
    .set('Authorization', rep.auth)
    .send({ unitId, priceId, percent: '1' })
    .expect(200)
  expect(preview.body).toMatchObject({
    list: '6003300.00',
    amount: '60033.00',
    realised: '5943267.00',
    authority: null,
  })
  const { body } = await submit('1.00').expect(201)
  expect(body.status).toBe('APPROVED')
  await expect(book(body.id, { deal: 'DEAL-43' })).rejects.toMatchObject({
    status: 409,
  })
  await expect(book(body.id, {}, admin)).rejects.toMatchObject({ status: 409 })
  const results = await Promise.allSettled([book(body.id), book(body.id)])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1)
})
it('requires manager approval above the sales limit and prevents conflicting decisions', async () => {
  const { rep, manager, submit, review, book } = await setup()
  const { body: r } = await submit('3').expect(201)
  expect(r).toMatchObject({ status: 'PENDING', authority: 'MANAGER' })
  await expect(book(r.id)).rejects.toMatchObject({ status: 409 })
  await review(r.id, rep).expect(403)
  await review(r.id, manager, 'APPROVED', '  ').expect(400)
  const list = await api
    .get(root + '/requests')
    .set('Authorization', manager.auth)
    .expect(200)
  expect(
    list.body.find((item: { id: number }) => item.id === r.id).canReview,
  ).toBe(true)
  await review(r.id).expect(200)
  await review(r.id, manager, 'REJECTED').expect(409)
  const result = await book(r.id)
  expect(result.reviewerId).toBe(manager.id)
  expect(result.reviewedAt).toBeTruthy()
})
it('rejects self-review and manager overreach, and blocks rejected requests at booking', async () => {
  const { manager, admin, submit, review, book } = await setup()
  const { body: own } = await submit('4', manager).expect(201)
  await review(own.id, manager).expect(403)
  const { body: r } = await submit('3.01').expect(201)
  expect(r.authority).toBe('ADMIN')
  await review(r.id, manager).expect(403)
  await review(r.id, admin, 'REJECTED', '').expect(400)
  await review(r.id, admin, 'REJECTED', 'Outside campaign').expect(200)
  await expect(book(r.id)).rejects.toMatchObject({ status: 409 })
})
it('rejects invalid percentages, input tampering and non-catalog reasons', async () => {
  const { submit } = await setup()
  for (const percent of ['-1', '0', '0.001', '10.01', '100', 'NaN', '1e1'])
    await submit(percent).expect(400)
  await submit('1', undefined, { amount: 1 }).expect(400)
  await submit('1', undefined, { reason: 'OTHER' }).expect(400)
})
it('invalidates replaced quotes, including price changes back to the original rate', async () => {
  const { submit, book, tower } = await setup()
  const first = await submit('1').expect(201)
  const second = await submit('0.5').expect(201)
  await expect(book(first.body.id)).rejects.toMatchObject({ status: 409 })
  for (const baseRate of ['6200', '6000'])
    await db.tower.update({ where: { id: tower.id }, data: { baseRate } })
  await expect(book(second.body.id)).rejects.toMatchObject({ status: 409 })
  await submit('1').expect(409)
})
it('guards policy edits and invalidates prior approvals when limits change', async () => {
  const { submit, book, admin, rep, policyId } = await setup()
  const r = await submit('1').expect(201)
  const save = (auth: string, sales: string) =>
    api
      .put(root + '/policy')
      .set('Authorization', auth)
      .send({ id: policyId, sales, manager: '3', administrator: '8' })
  await save(rep.auth, '0.5').expect(403)
  await save(admin.auth, '5').expect(400)
  await save(admin.auth, '0.5').expect(200)
  await save(admin.auth, '0.4').expect(409)
  await expect(book(r.body.id)).rejects.toMatchObject({ status: 409 })
  const next = await submit('1', rep, { policyId: policyId + 1 }).expect(201)
  expect(next.body.authority).toBe('MANAGER')
})
