import { afterAll, beforeAll, expect, it } from 'vitest'
import { hash } from 'bcryptjs'
import { randomUUID } from 'node:crypto'
import { api, market } from './market.js'
import { prisma as db } from '../src/integrations/prisma.js'

beforeAll(async () => {
  if (process.env.DB_NAME !== 'vg_test' || process.env.DB_PORT === '5432')
    throw Error('Use the isolated npm test runner')
  await db.user.create({
    data: {
      email: process.env.VG_EXTERNAL_REP_EMAIL!,
      role: 'SALES_REP',
      passwordHash: await hash(randomUUID(), 4),
    },
  })
})
afterAll(() => db.$disconnect())

const key = () => process.env.VG_EXTERNAL_API_KEY!
const root = (code: string) => '/api/external/projects/' + code
const phone = '+919000001234'
async function fixture() {
  const m = await market()
  const p = await db.project.findUniqueOrThrow({ where: { id: m.projectId } })
  return { ...m, base: root(p.code), projectCode: p.code }
}

it('requires a key and only exposes released units, with project scoping and pagination', async () => {
  const { unit, projectId, projectCode, base } = await fixture()
  const flat = await unit(4)
  const route = base + '/units/' + flat.code
  await api.get(route).expect(401)
  await api.get(route).set('X-API-Key', 'incorrect').expect(401)
  expect((await api.get(route).set('X-API-Key', key()).expect(200)).body).toEqual({
    projectCode, unitCode: flat.code, status: 'AVAILABLE',
  })
  await api.get(root('unknown-project') + '/units/' + flat.code).set('X-API-Key', key()).expect(404)
  const pending = await db.releasePhase.create({ data: { projectId, sequence: 2, name: 'Later' } })
  await db.unit.create({ data: { projectId, towerId: flat.towerId, releasePhaseId: pending.id,
    code: 'T1-0505', floorNumber: 5, unitNumber: 5, bhk: flat.bhk, carpetArea: flat.carpetArea,
    view: flat.view, facing: flat.facing, isCorner: false, status: 'BLOCKED' } })
  await api.get(base + '/units/T1-0505').set('X-API-Key', key()).expect(404)
  await api.get(base + '/units/T1-0505/price').set('X-API-Key', key()).expect(404)
  await api.post(base + '/holds').set('X-API-Key', key()).send({ unitCode: 'T1-0505', buyerPhone: phone }).expect(404)
  await unit(6)
  const page = (await api.get(base + '/units?limit=1').set('X-API-Key', key()).expect(200)).body
  expect(page).toMatchObject({ projectCode, nextOffset: 1, units: [{ unitCode: flat.code }] })
  expect((await api.get(base + '/units?limit=1&offset=1').set('X-API-Key', key()).expect(200)).body.units[0].unitCode).toBe('T1-0506')
})

it('binds external holds to the buyer phone and reuses the cross-channel booking lock', async () => {
  const { unit, base, rep } = await fixture()
  const first = await unit(1), second = await unit(2)
  const post = (path: string) => api.post(base + path).set('X-API-Key', key())
  await post('/holds').send({ unitCode: first.code, buyerPhone: '9000001234' }).expect(400)
  const hold = await post('/holds').send({ unitCode: first.code, buyerPhone: phone }).expect(201)
  expect(hold.body).toMatchObject({ status: 'ON_HOLD', unitCode: first.code, expiresAt: expect.any(String) })
  await post('/bookings').send({ unitCode: first.code, buyerPhone: '+919000005678' }).expect(409)
  const book = await post('/bookings').send({ unitCode: first.code, buyerPhone: phone }).expect(201)
  expect(book.body).toMatchObject({ reference: expect.stringMatching(/^VG-/), unitCode: first.code })
  expect((await db.unitHold.findFirstOrThrow({ where: { unitId: first.id } })).status).toBe('CONVERTED')

  const quote = (await api.get(base + '/units/' + second.code + '/price').set('X-API-Key', key()).expect(200)).body
  const race = await Promise.all([
    post('/bookings').send({ unitCode: second.code, buyerPhone: phone }),
    api.post('/api/studio/book').set('Authorization', rep.auth).send({
      unitId: second.id, priceId: quote.priceId, chargeId: quote.chargeId,
      buyer: { name: 'Test Buyer', email: 'buyer@example.com', phone }, plan: 'Milestone',
    }),
  ])
  expect(race.map(r => r.status).sort()).toEqual([201, 409])
  expect(await db.booking.count({ where: { unitId: second.id, cancelledAt: null } })).toBe(1)
  const list = (await api.get(base + '/bookings').set('X-API-Key', key()).expect(200)).body.bookings
  expect(list.some((x: { reference: string }) => x.reference === book.body.reference)).toBe(true)
  expect(JSON.stringify(list)).not.toContain(phone)
})

it('uses the same manager approval and one-use discount validation for external bookings', async () => {
  const { unit, base, manager } = await fixture()
  const flat = await unit(1)
  const quote = (await api.get(base + '/units/' + flat.code + '/price').set('X-API-Key', key()).expect(200)).body
  expect(quote).toMatchObject({ unitCode: flat.code, currency: 'INR', listPrice: expect.any(String) })
  const post = (path: string) => api.post(base + path).set('X-API-Key', key())
  const created = await post('/discount-requests').send({
    unitCode: flat.code, priceId: quote.priceId, policyId: quote.policyId,
    reason: 'NEGOTIATION', percent: '2.00', deal: 'LEAD-104',
  }).expect(201)
  expect(created.body.status).toBe('PENDING')
  const payload = {
    unitCode: flat.code, buyerPhone: phone, priceId: quote.priceId, chargeId: quote.chargeId,
    discountId: created.body.id, deal: 'LEAD-104',
  }
  await post('/bookings').send(payload).expect(409)
  await api.post('/api/discounts/requests/' + created.body.id + '/review').set('Authorization', manager.auth)
    .send({ status: 'APPROVED', comment: 'Approved for this test' }).expect(200)
  const booked = await post('/bookings').send(payload).expect(201)
  expect(Number(booked.body.snapshot.discount)).toBeGreaterThan(0)
  const result = await api.get(base + '/discount-requests').set('X-API-Key', key()).expect(200)
  expect(result.body.requests).toEqual([expect.objectContaining({ id: created.body.id, status: 'USED' })])
})

