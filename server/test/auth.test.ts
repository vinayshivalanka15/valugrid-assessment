import { afterAll, expect, it } from 'vitest'
import { api, market } from './market.js'
import { prisma as db } from '../src/integrations/prisma.js'

afterAll(() => db.$disconnect())

it('enforces administrator access and revokes a token on logout', async () => {
  const { admin, manager } = await market()
  await api.get('/api/admin/users').set('Authorization', manager.auth).expect(403)
  await api.get('/api/admin/users').set('Authorization', admin.auth).expect(200)
  await api.post('/api/auth/logout').set('Authorization', admin.auth).expect(204)
  await api.get('/api/auth/me').set('Authorization', admin.auth).expect(401)
})
