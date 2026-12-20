import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, expect, it } from 'vitest'
import { api, market } from './market.js'
import { prisma as db } from '../src/integrations/prisma.js'
import { deliverNextWebhook, webhookTarget } from '../src/modules/webhooks.js'

afterAll(() => db.$disconnect())
type Event = { event: string; payload: Record<string, string> }

it('enqueues all required event types for committed changes and excludes buyer data', async () => {
  const { rep, manager, unit, tower, projectId } = await market()
  const flat = await unit(1)
  const project = await db.project.findUniqueOrThrow({ where: { id: projectId } })
  const events = () => db.$queryRaw<Event[]>`
    SELECT event, payload FROM "WebhookOutbox" WHERE payload->>'projectCode' = ${project.code} ORDER BY id
  `
  expect(await events()).toHaveLength(0)
  await expect(db.$transaction(async tx => {
    await tx.unit.update({ where: { id: flat.id }, data: { status: 'BLOCKED' } })
    throw new Error('rollback')
  })).rejects.toThrow('rollback')
  expect(await events()).toHaveLength(0)

  await db.tower.update({ where: { id: tower.id }, data: { baseRate: '6100' } })
  await api.post('/api/inventory/units/' + flat.id + '/hold').set('Authorization', rep.auth).expect(200)
  const quote = await db.priceHistory.findFirstOrThrow({ where: { unitId: flat.id }, orderBy: { id: 'desc' } })
  const policy = await db.discountPolicy.findFirstOrThrow({ orderBy: { id: 'desc' } })
  const request = (deal: string) => api.post('/api/discounts/requests').set('Authorization', rep.auth)
    .send({ unitId: flat.id, priceId: quote.id, policyId: policy.id, deal, percent: '2', reason: 'LOYALTY' })
  const denied = await request('DENIED').expect(201)
  const allowed = await request('ALLOWED').expect(201)
  async function review(id: number, status: 'APPROVED' | 'REJECTED') {
    await api.post('/api/discounts/requests/' + id + '/review').set('Authorization', manager.auth)
      .send({ status, comment: 'private review comment' }).expect(200)
  }
  await review(denied.body.id, 'REJECTED')
  await review(allowed.body.id, 'APPROVED')
  const result = await api.post('/api/studio/book').set('Authorization', rep.auth).send({
    unitId: flat.id, priceId: quote.id, chargeId: 1, discountId: allowed.body.id, deal: 'ALLOWED',
    buyer: { name: 'Example Buyer', email: 'private-buyer@example.com', phone: '+919000000004' },
    plan: 'Milestone',
  }).expect(201)

  const entries = await events()
  expect(entries.map(x => x.event)).toEqual([
    'price.changed', 'unit.status_changed', 'discount.rejected',
    'discount.approved', 'booking.created', 'unit.status_changed',
  ])
  expect(entries.every(x => x.payload.projectCode === project.code && x.payload.unitCode === flat.code)).toBe(true)
  expect(entries[4].payload).toMatchObject({ bookingReference: result.body.reference })
  expect(entries[1].payload).toMatchObject({ previousStatus: 'AVAILABLE', status: 'ON_HOLD' })
  expect(entries[5].payload).toMatchObject({ previousStatus: 'ON_HOLD', status: 'BOOKED' })
  expect(JSON.stringify(entries)).not.toMatch(/private-buyer|private review comment|\+919000000004/)
})

it('POSTs signed JSON, retries a rejected request and keeps the event ID stable', async () => {
  // Shared database across suites but it is a fresh disposable container for each npm test.
  if (process.env.DB_NAME !== 'vg_test' || process.env.DB_PORT === '5432')
    throw new Error('Use the isolated npm test runner')
  await db.$executeRaw`UPDATE "WebhookOutbox" SET "deliveredAt" = clock_timestamp() WHERE "deliveredAt" IS NULL`
  const [record] = await db.$queryRaw<{ id: bigint }[]>`
    INSERT INTO "WebhookOutbox" (event, payload)
    VALUES ('unit.status_changed', '{"projectCode":"PRJ-001","unitCode":"T1-0504","status":"ON_HOLD"}'::jsonb)
    RETURNING id
  `
  const seen: { method?: string; type?: string; signature?: string; id?: string; body: string }[] = []
  const receiver = createServer(async (req, res) => {
    req.setEncoding('utf8')
    let body = ''
    for await (const chunk of req) body += chunk
    seen.push({ method: req.method, type: req.headers['content-type'],
      signature: String(req.headers['x-valugrid-signature']), id: String(req.headers['x-valugrid-event-id']), body })
    res.writeHead(seen.length === 1 ? 503 : 204).end()
  })
  await new Promise<void>((resolve, reject) => receiver.once('error', reject).listen(0, '127.0.0.1', resolve))
  try {
    const secret = 'test-secret-at-least-32-characters'
    const target = webhookTarget('http://127.0.0.1:' + (receiver.address() as AddressInfo).port, secret)
    expect(await deliverNextWebhook(target)).toBe(true)
    const read = async () => (await db.$queryRaw<{ attempts: number; deliveredAt: Date | null }[]>`
      SELECT attempts, "deliveredAt" FROM "WebhookOutbox" WHERE id = ${record.id}
    `)[0]
    expect(await read()).toMatchObject({ attempts: 1, deliveredAt: null })
    await db.$executeRaw`UPDATE "WebhookOutbox" SET "nextAttemptAt" = clock_timestamp() WHERE id = ${record.id}`
    expect(await deliverNextWebhook(target)).toBe(true)
    expect(await deliverNextWebhook(target)).toBe(false)
    expect(await read()).toMatchObject({ attempts: 2, deliveredAt: expect.any(Date) })
    expect(seen).toHaveLength(2)
    expect(seen[1]).toEqual(seen[0])
    expect(seen[0]).toMatchObject({
      method: 'POST', type: 'application/json', id: 'vg-' + record.id.toString(),
      signature: 'sha256=' + createHmac('sha256', secret).update(seen[0].body).digest('hex'),
    })
    expect(JSON.parse(seen[0].body)).toMatchObject({
      id: seen[0].id, event: 'unit.status_changed',
      data: { unitCode: 'T1-0504', status: 'ON_HOLD' },
    })
    expect(() => webhookTarget('http://example.invalid/hook')).toThrow('must be HTTPS')
    expect(() => webhookTarget('https://user:pass@example.invalid/hook')).toThrow('must be HTTPS')
  } finally {
    await new Promise<void>((resolve, reject) => receiver.close(error => error ? reject(error) : resolve()))
  }
})
