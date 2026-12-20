import { afterAll, expect, it } from 'vitest'
import { api, market } from './market.js'
import { prisma as db } from '../src/integrations/prisma.js'

afterAll(() => db.$disconnect())
const header = 'projectCode,towerNumber,phaseSequence,floorNumber,unitNumber,bhk,carpetArea,facing,view,isCorner'
const importPath = '/api/exchange/inventory'
const exportPath = '/api/exchange/bookings'

it('imports validated, blocked inventory atomically as an administrator', async () => {
  const { admin, rep, projectId } = await market()
  const { code } = await db.project.findUniqueOrThrow({ where: { id: projectId } })
  const row = (number: number, phase = 1, bhk = '2.5') =>
    code + ',1,' + phase + ',05,' + number + ',' + bhk + ',1000.55,East,"Garden, ""North""",true'
  const send = (rows: string[], token = admin.auth) => api.post(importPath)
    .set('Authorization', token).type('text/csv').send('\uFEFF' + [header, ...rows].join('\r\n') + '\r\n')
  await api.post(importPath).type('text/csv').send(header).expect(401)
  await send([row(9)], rep.auth).expect(403)
  await api.post(importPath).set('Authorization', admin.auth).send({ csv: header }).expect(415)
  await send([row(9), row(10, 77)]).expect(400)
  await send([row(9), row(10, 1, '0')]).expect(400)
  await send([row(9), row(9)]).expect(409)
  await send([row(9).slice(0, -4) + '"broken']).expect(400)
  expect(await db.unit.count({ where: { projectId } })).toBe(0)
  expect((await send([row(9)]).expect(201)).body).toStrictEqual({ imported: 1 })
  const inserted = await db.unit.findFirstOrThrow({ where: { projectId }, include: { prices: true } })
  expect(inserted).toMatchObject({
    code: 'T1-0509', status: 'BLOCKED', view: 'Garden, "North"', isCorner: true,
  })
  expect(inserted.prices).toHaveLength(1)
  await send([row(10), row(9)]).expect(409)
  expect(await db.unit.count({ where: { projectId } })).toBe(1)
})

it('exports only scoped booking data with locked prices and spreadsheet-safe text', async () => {
  const { admin, rep, manager, tower, projectId, unit } = await market()
  const { code } = await db.project.findUniqueOrThrow({ where: { id: projectId } })
  await db.tower.update({ where: { id: tower.id }, data: { name: '=2+2' } })
  const a = await unit(2)
  const price = await db.priceHistory.findFirstOrThrow({ where: { unitId: a.id } })
  const charge = await db.chargeRule.findFirstOrThrow({ orderBy: { id: 'desc' } })
  const buyer = { name: 'Test Person', email: 'demo@example.com', phone: '+919000000001' }
  const { body: { reference, snapshot } } = await api.post('/api/studio/book').set('Authorization', rep.auth)
    .send({ unitId: a.id, priceId: price.id, chargeId: charge.id, plan: 'Milestone', buyer }).expect(201)
  await api.post('/api/inventory/units/' + a.id + '/cancel').set('Authorization', admin.auth).expect(200)
  const read = (token: string, query = code) => api.get(exportPath).query({ projectCode: query }).set('Authorization', token)
  await api.get(exportPath).expect(401)
  await read(rep.auth).expect(403)
  await read(manager.auth, 'unknown').expect(404)
  const other = await market()
  const clean = await db.project.findUniqueOrThrow({ where: { id: other.projectId } })
  const empty = await read(admin.auth, clean.code).expect(200)
  expect(empty.text.trim().split('\n')).toHaveLength(1)
  const csv = await read(manager.auth).expect(200).expect('Content-Type', /text\/csv/)
    .expect('Content-Disposition', /valugrid-bookings\.csv/)
  const lines = csv.text.trim().split('\r\n')
  expect(lines).toHaveLength(2)
  expect(lines[0]).toContain('"reference","projectCode","tower","unitCode"')
  for (const value of [reference, code, a.code, snapshot.list, "'=2+2", 'CANCELLED'])
    expect(lines[1]).toContain('"' + value + '"')
  expect(csv.text).not.toContain(buyer.email)
  expect(csv.text).not.toContain(buyer.phone)
})

