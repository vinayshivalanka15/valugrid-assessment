import { it, expect, afterAll } from 'vitest'
import { monday } from '../src/modules/reports.js'
import { prisma as db } from '../src/integrations/prisma.js'
import { api, market } from './market.js'
afterAll(() => db.$disconnect())
it('uses IST boundaries, stored sales, excludes cancellations and rejects sales users', async () => {
  const { manager, rep, unit } = await market()
  const a = await unit(1)
  const chosen = new Date(Date.now() + 19800000).toISOString().slice(0, 10)
  const start = monday(chosen)
  expect(new Date(start).toISOString()).toBe('2026-12-13T18:30:00.000Z')
  const endpoint = '/api/reports/week?date=' + chosen
  const read = async () =>
    (await api.get(endpoint).set('Authorization', manager.auth).expect(200))
      .body.total
  await api.get(endpoint).set('Authorization', rep.auth).expect(403)
  const before = await read()
  const row = await db.booking.create({
    data: {
      reference: 'report-test',
      unitId: a.id,
      repId: rep.id,
      buyer: {},
      plan: 'Milestone',
      bookedAt: new Date(start + 3600000),
      snapshot: {
        code: 'QA',
        unit: 'T1-0501',
        tower: 'A',
        list: '100.00',
        discount: '1.23',
        realised: '98.77',
        reason: 'REFERRAL',
        total: '120',
      },
    },
  })
  expect((await read()).count).toBe(before.count + 1)
  await db.booking.update({
    where: { id: row.id },
    data: { cancelledAt: new Date() },
  })
  expect(await read()).toEqual(before)
})
