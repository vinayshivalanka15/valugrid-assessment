import express from 'express'
import { external } from './modules/external.js'
import { exchange } from './modules/exchange.js'
import { identity } from './modules/identity.js'
import { reports } from './modules/reports.js'
import { studio } from './modules/booking.js'
import { discounts } from './modules/discounts.js'
import { pricing } from './modules/pricing.js'
import { auth } from './modules/auth.js'
import { inventory } from './modules/inventory.js'
import cors from 'cors'
import { env } from './config/env.js'
import { handleError } from './middleware/errors.js'
import { prisma } from './integrations/prisma.js'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const app = express()
app.disable('x-powered-by')
if (env.NODE_ENV === 'development') {
  app.use(cors({ origin: env.CLIENT_ORIGIN }))
}
app.use(express.json())
app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', service: 'valugrid-api' })
})
app.get('/api/health/db', async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    response.json({ status: 'ok', database: 'connected' })
  } catch {
    response.status(503).json({ status: 'error', database: 'unavailable' })
  }
})
app.use('/api/auth', auth)
app.use('/api/external', external)
app.use('/api/exchange', exchange)
app.use('/api/admin', identity)
app.use('/api/studio', studio)
app.use('/api/reports', reports)
app.use('/api/pricing', pricing)
app.use('/api/discounts', discounts)
app.use('/api/inventory', inventory)
if (env.NODE_ENV === 'production') {
  const clientDir = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../client/dist',
  )
  app.use(express.static(clientDir, { index: false, fallthrough: true }))
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.method !== 'GET') return next()
    res.sendFile(resolve(clientDir, 'index.html'), (error) => error && next(error))
  })
}
app.use((_request, response) => {
  response.status(404).json({ error: 'Not found' })
})
app.use(handleError)
