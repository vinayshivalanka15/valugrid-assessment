import { afterAll, expect, it } from 'vitest'
import { api, market } from './market.js'
import { prisma as db } from '../src/integrations/prisma.js'

afterAll(() => db.$disconnect())

it('returns light tower counts with the grid, independently of search and within role visibility', async () => {
  const { admin, rep, tower, unit, projectId } = await market()
  const held = await unit(1)
  const available = await unit(2)
  const pending = await db.releasePhase.create({
    data: { projectId, sequence: 2, name: 'Later' },
  })
  await db.unit.create({
    data: {
      projectId, towerId: tower.id, releasePhaseId: pending.id,
      code: 'T1-0503', floorNumber: 5, unitNumber: 3, status: 'BLOCKED',
      bhk: held.bhk, carpetArea: held.carpetArea, view: held.view,
      facing: held.facing, isCorner: false,
    },
  })
  await api.post('/api/inventory/units/' + held.id + '/hold').set('Authorization', rep.auth).expect(200)
  const route = '/api/inventory/units?projectId=' + projectId + '&towerId=' + tower.id
  const filtered = await api.get(route + '&withCounts=1&q=' + available.code).set('Authorization', rep.auth).expect(200)
  expect(filtered.body.total).toBe(1)
  expect(filtered.body.units.map((u: {code: string}) => u.code)).toEqual([available.code])
  expect(filtered.body.counts).toEqual({total: 2, available: 1, onHold: 1, booked: 0})
  const adminGrid = await api.get(route + '&withCounts=1').set('Authorization', admin.auth).expect(200)
  expect(adminGrid.body.counts).toEqual({total: 3, available: 1, onHold: 1, booked: 0})
  const oldShape = await api.get(route).set('Authorization', rep.auth).expect(200)
  expect(oldShape.body).not.toHaveProperty('counts')
})

