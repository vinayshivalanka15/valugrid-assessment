import { app } from './app.js'
import { releaseDue } from './modules/phases.js'
import { expireDue } from './modules/holds.js'
import { startWebhookWorker } from './modules/webhooks.js'
import { env } from './config/env.js'
import { prisma } from './integrations/prisma.js'

const stopWebhooks = startWebhookWorker(process.env.VG_WEBHOOK_URL, process.env.VG_WEBHOOK_SECRET)
const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`ValuGrid API listening on ${env.HOST}:${env.PORT}`)
})

let stopping = false
const timer = setInterval(() => {
  void releaseDue().catch(() => console.error('Phase check failed'))
  void expireDue().catch(() => console.error('Hold expiry check failed'))
}, 15000)
function shutdown() {
  if (stopping) return
  stopping = true
  clearInterval(timer)
  server.close(async () => {
    try {
      await stopWebhooks()
      await prisma.$disconnect()
    } catch {
      console.error('Database shutdown failed')
      process.exitCode = 1
    }
  })
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
