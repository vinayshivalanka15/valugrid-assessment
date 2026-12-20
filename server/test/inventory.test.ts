import { afterAll, beforeAll, it, expect } from 'vitest'
import request from 'supertest'
import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import { app } from '../src/app.js'
import { prisma as db } from '../src/integrations/prisma.js'
import { expireDue } from '../src/modules/holds.js'

const api = request(app)
const base = '/api/inventory'
const post = (path: string, token: string) =>
  api.post(base + path).set('Authorization', 'Bearer ' + token)
const get = (path: string, token: string) =>
  api.get(base + path).set('Authorization', 'Bearer ' + token)
let admin: string,
  a: string,
  b: string,
  manager: string,
  p: number,
  t: number,
  phase: number,
  hidden: number
const fields = {
  floorNumber: 5,
  carpetArea: '1000.55',
  bhk: '2.5',
  facing: 'East',
  view: 'Garden',
  isCorner: true,
}
async function create(n: number, releasePhaseId = phase) {
  return (
    await post('/units', admin)
      .send({
        ...fields,
        projectId: p,
        towerId: t,
        releasePhaseId,
        unitNumber: n,
      })
      .expect(201)
  ).body.id
}
beforeAll(async () => {
  if (process.env.DB_NAME !== 'vg_test' || process.env.DB_PORT === '5432')
    throw Error('Use npm test with isolated Docker')
  const password = randomUUID()
  async function login(email: string, role: 'ADMIN' | 'SALES_REP' | 'MANAGER') {
    await db.user.create({
      data: { email, role, passwordHash: await hash(password, 4) },
    })
    return (
      await api.post('/api/auth/login').send({ email, password }).expect(200)
    ).body.token
  }
  admin = await login('admin@example.com', 'ADMIN')
  a = await login('a@example.com', 'SALES_REP')
  b = await login('b@example.com', 'SALES_REP')
  manager = await login('manager@example.com', 'MANAGER')
  p = (
    await post('/projects', admin)
      .send({ code: 'TEST', name: 'Test', location: 'Guwahati' })
      .expect(201)
  ).body.id
  t = (
    await post('/towers', admin)
      .send({ projectId: p, number: 1, name: 'East', baseRate: '10.25' })
      .expect(201)
  ).body.id
  for (const sequence of [1, 2]) {
    const r = await post('/phases', admin)
      .send({ projectId: p, sequence, name: 'Phase ' + sequence })
      .expect(201)
    if (sequence === 1) phase = r.body.id
    else hidden = r.body.id
  }
  await post('/phases/' + phase + '/release', admin).expect(200)
}, 20000)
afterAll(() => db.$disconnect())
it('denies anonymous and non-admin writes', async () => {
  await api.get(base + '/projects').expect(401)
  await post('/projects', a).send({}).expect(403)
  await post('/units', admin).send({}).expect(400)
})
it('hides pending phases from catalogs, counts, direct reads and actions', async () => {
  const id = await create(1, hidden)
  expect((await get('/projects', a)).body.projects[0].phases).toHaveLength(1)
  expect(
    (await get('/units?projectId=' + p + '&q=T1-0501', a)).body.total,
  ).toBe(0)
  await get('/units/' + id, a).expect(404)
  await post('/units/' + id + '/hold', a).expect(404)
  await post('/units/' + id + '/open', admin).expect(409)
})
it('rejects duplicate positions and unrelated phases', async () => {
  await create(2)
  const other = await db.project.create({
    data: { code: 'OTHER', name: 'Other', location: 'Test' },
  })
  const foreign = await db.releasePhase.create({
    data: { projectId: other.id, sequence: 1, name: 'Test' },
  })
  for (const [unitNumber, releasePhaseId] of [
    [2, phase],
    [3, foreign.id],
  ]) {
    await post('/units', admin)
      .send({ ...fields, projectId: p, towerId: t, releasePhaseId, unitNumber })
      .expect(409)
  }
})
it('filters exact base prices and paginates', async () => {
  await create(4)
  const path =
    '/units?projectId=' +
    p +
    '&floorNumber=5&bhk=2.5&min=10255.64&max=10255.64&q=0504&view=garden&facing=east'
  const r = await get(path, a).expect(200)
  expect(r.body.units[0]).toMatchObject({
    code: 'T1-0504',
    basePrice: '10255.64',
  })
  expect((await get(path + '&page=2', a)).body.units).toHaveLength(0)
})
it('lets managers inspect released inventory without placing holds', async () => {
  const path = '/units/' + (await create(7))
  await post(path + '/open', admin).expect(200)
  await get(path, manager).expect(200)
  await post(path + '/hold', manager).expect(403)
})
it('serializes competing holds, enforces ownership and expires overdue holds', async () => {
  const unitId = await create(5)
  const path = '/units/' + unitId
  await post(path + '/open', admin).expect(200)
  const results = await Promise.all(
    [a, b].map((token) => post(path + '/hold', token)),
  )
  expect(results.map((r) => r.status).sort()).toEqual([200, 409])
  const [owner, other] = results[0].status === 200 ? [a, b] : [b, a]
  await post(path + '/release', other).expect(403)
  await post(path + '/release', owner).expect(200)
  await post(path + '/hold', other).expect(200)
  const overdue = () =>
    db.unitHold.updateMany({
      where: { unitId, status: 'ACTIVE' },
      data: { createdAt: new Date(1), expiresAt: new Date(1000) },
    })
  await overdue()
  await post(path + '/hold', owner).expect(200)
  await overdue()
  await expireDue()
  expect((await get(path, owner)).body.status).toBe('AVAILABLE')
  expect(
    await db.unitHold.count({ where: { unitId, status: 'EXPIRED' } }),
  ).toBe(2)
})
it('only permits administrators to cancel booked inventory and reopen it', async () => {
  const id = await create(6)
  await db.unit.update({ where: { id }, data: { status: 'BOOKED' } })
  await post('/units/' + id + '/cancel', a).expect(403)
  await post('/units/' + id + '/cancel', admin).expect(200)
  await post('/units/' + id + '/open', admin).expect(200)
})
