import { randomUUID } from 'node:crypto'
import { hash } from 'bcryptjs'
import request from 'supertest'
import { app } from '../src/app.js'
import { prisma as db } from '../src/integrations/prisma.js'
import type { Role } from '../src/generated/prisma/client.js'

export const api = request(app)
export async function market() {
  if (process.env.DB_NAME !== 'vg_test' || process.env.DB_PORT === '5432')
    throw Error('Use the isolated npm test runner')
  const code = randomUUID()
  async function identity(role: Role) {
    const email = randomUUID() + '@example.com',
      password = randomUUID()
    const { id } = await db.user.create({
      data: { email, role, passwordHash: await hash(password, 4) },
    })
    const login = await api
      .post('/api/auth/login')
      .send({ email, password })
      .expect(200)
    return { id, role, email, auth: 'Bearer ' + login.body.token }
  }
  const admin = await identity('ADMIN'),
    rep = await identity('SALES_REP'),
    manager = await identity('MANAGER')
  const { id: projectId } = await db.project.create({
    data: { name: code, code, location: 'Test' },
  })
  const tower = await db.tower.create({
    data: { projectId, name: 'East', number: 1, baseRate: '6000' },
  })
  const phase = await db.releasePhase.create({
    data: {
      projectId,
      sequence: 1,
      name: 'First',
      status: 'RELEASED',
      releasedAt: new Date(),
    },
  })
  async function unit(n: number) {
    return db.unit.create({
      data: {
        projectId,
        towerId: tower.id,
        releasePhaseId: phase.id,
        code: 'T1-05' + String(n).padStart(2, '0'),
        floorNumber: 5,
        unitNumber: n,
        carpetArea: '1000.55',
        bhk: '2',
        view: 'River',
        isCorner: true,
        facing: 'East',
        status: 'AVAILABLE',
      },
    })
  }
  return { admin, rep, manager, tower, unit, projectId }
}
