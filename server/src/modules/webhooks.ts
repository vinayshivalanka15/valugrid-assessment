import { createHmac } from 'node:crypto'
import { prisma as db } from '../integrations/prisma.js'

export function webhookTarget(target: string, secret?: string) {
  const url = new URL(target)
  const local = ['127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) ||
      url.username || url.password || url.hash)
    throw new Error('VG_WEBHOOK_URL must be HTTPS, or HTTP on loopback for a local demo')
  if (secret && secret.length < 32)
    throw new Error('VG_WEBHOOK_SECRET must be at least 32 characters when supplied')
  return { url, secret: secret || undefined }
}

type Event = { id: bigint; event: string; payload: unknown; occurredAt: Date; attempts: number }

export async function deliverNextWebhook(config: ReturnType<typeof webhookTarget>, stop?: AbortSignal) {
  if (stop?.aborted) return false
  // Claim without holding a transaction while performing network I/O. A crashed worker's
  // lease expires, and the stable event ID lets receivers deduplicate at-least-once delivery.
  const [entry] = await db.$queryRaw<Event[]>`
    UPDATE "WebhookOutbox" AS event
    SET attempts = event.attempts + 1, "nextAttemptAt" = clock_timestamp() + interval '30 seconds'
    WHERE event.id = (
      SELECT id FROM "WebhookOutbox"
      WHERE "deliveredAt" IS NULL AND "nextAttemptAt" <= clock_timestamp()
      ORDER BY "nextAttemptAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING event.id, event.event, event.payload, event."occurredAt", event.attempts
  `
  if (!entry) return false
  const body = JSON.stringify({
    id: 'vg-' + entry.id.toString(), event: entry.event,
    occurredAt: entry.occurredAt.toISOString(), data: entry.payload,
  })
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-ValuGrid-Event': entry.event,
    'X-ValuGrid-Event-Id': 'vg-' + entry.id.toString(),
  }
  if (config.secret)
    headers['X-ValuGrid-Signature'] = 'sha256=' + createHmac('sha256', config.secret).update(body).digest('hex')
  let delivered = false
  try {
    const deadline = AbortSignal.timeout(5000)
    const response = await fetch(config.url, {
      method: 'POST', body, headers, redirect: 'error',
      signal: stop ? AbortSignal.any([stop, deadline]) : deadline,
    })
    delivered = response.ok
    await response.body?.cancel().catch(() => {})
  } catch {
    // Do not log the endpoint URL or response; both can contain private information.
  }
  if (delivered) {
    await db.$executeRaw`
      UPDATE "WebhookOutbox" SET "deliveredAt" = clock_timestamp()
      WHERE id = ${entry.id} AND attempts = ${entry.attempts}
    `
  } else {
    const delay = Math.min(3600, 2 ** Math.min(entry.attempts, 12))
    await db.$executeRaw`
      UPDATE "WebhookOutbox" SET "nextAttemptAt" = clock_timestamp() + ${delay} * interval '1 second'
      WHERE id = ${entry.id} AND attempts = ${entry.attempts}
    `
  }
  return true
}

export function startWebhookWorker(target?: string, secret?: string) {
  if (!target) return async () => {}
  const settings = webhookTarget(target, secret)
  const stop = new AbortController()
  let active: Promise<void> | undefined
  function tick() {
    if (active || stop.signal.aborted) return
    active = (async () => {
      // Limit each pass so the queue doesn't monopolize the server loop.
      for (let i = 0; i < 20; i++) if (!await deliverNextWebhook(settings, stop.signal)) break
    })().catch(() => console.error('Webhook delivery check failed')).finally(() => { active = undefined })
  }
  const timer = setInterval(tick, 1000)
  timer.unref()
  return async () => {
    clearInterval(timer)
    stop.abort()
    await active
  }
}
