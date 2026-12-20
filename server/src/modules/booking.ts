import { Router } from 'express'
import { releaseDue } from './phases.js'
import { randomUUID } from 'node:crypto'
import PDFDocument from 'pdfkit'
import { z } from 'zod'
import { Prisma } from '../generated/prisma/client.js'
import { prisma as db } from '../integrations/prisma.js'
import { admin, protect, type Actor } from './auth.js'
import { locked, fail } from './holds.js'
import { consumeDiscount } from './discounts.js'

const id = z.number().int().positive().max(2147483647)
const selection = z.strictObject({
  unitId: id,
  priceId: id,
  chargeId: id,
  discountId: id.optional(),
  deal: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,50}$/)
    .optional(),
})
const person = z.strictObject({
  name: z.string().trim().min(2).max(100),
  email: z.email().max(254),
  phone: z.string().regex(/^\+91\d{10}$/),
})
const order = selection.extend({
  buyer: person,
  coApplicant: person.optional(),
  plan: z.enum(['Construction linked', 'Down payment', 'Milestone']),
})
const integrationOrder = order.extend({ buyer: person.extend({ email: z.email().max(254).optional() }) })
const D = Prisma.Decimal.clone({ precision: 42 })
const rate = z.string().regex(/^\d{1,2}(\.\d{1,2})?$/)
const money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/)
export const studio = Router()
studio.use(protect)
studio.get('/charges', async (_req, res) =>
  res.json(await db.chargeRule.findFirstOrThrow({ orderBy: { id: 'desc' } })),
)
studio.get('/bookings/:id', async (req, res) => {
  const actor: Actor = res.locals.actor
  const booking = await db.booking.findFirstOrThrow({
    where: {
      id: z.coerce.number().int().positive().parse(req.params.id),
      ...(actor.role === 'SALES_REP' ? { repId: actor.id } : {}),
    },
    select: {
      reference: true,
      unitId: true,
      bookedAt: true,
      cancelledAt: true,
      snapshot: true,
      plan: true,
    },
  })
  res.json(booking)
})
studio.post('/charges', admin, async (req, res) => {
  const data = z
    .strictObject({
      parking: money,
      gst: rate,
      stamp: rate,
      registration: money,
    })
    .parse(req.body)
  res.status(201).json(await db.chargeRule.create({ data }))
})

async function calculate(
  tx: Prisma.TransactionClient,
  actor: Actor,
  input: z.infer<typeof selection>,
  commit: boolean,
  buyer?: { phone: string; integration: boolean },
) {
  if (actor.role === 'MANAGER') fail(403, 'Sales or administrator required')
  const { unitId, priceId, chargeId, discountId, deal } = input
  const { unit, released } = await locked(tx, unitId, actor)
  if (
    !released ||
    !['AVAILABLE', 'ON_HOLD'].includes(unit.status) ||
    unit.holds.some((h) =>
      h.heldByUserId !== actor.id ||
      (buyer && (h.buyerPhone ? h.buyerPhone !== buyer.phone : buyer.integration)),
    )
  )
    fail(409, 'Unit unavailable or held by another user')
  await tx.$queryRaw`SELECT id FROM "Tower" WHERE id=${unit.towerId} FOR UPDATE`
  const tower = await tx.tower.findUniqueOrThrow({
    where: { id: unit.towerId },
    include: { project: true },
  })
  const quote = await tx.priceHistory.findFirstOrThrow({
    where: { unitId },
    orderBy: { id: 'desc' },
  })
  const charges = await tx.chargeRule.findFirstOrThrow({
    orderBy: { id: 'desc' },
  })
  if (quote.id !== priceId || charges.id !== chargeId)
    fail(409, 'Price or charges changed. Refresh and review costs.')
  if (Boolean(discountId) !== Boolean(deal))
    fail(400, 'Select an approved discount and reference together')
  const policy = await tx.discountPolicy.findFirstOrThrow({
    orderBy: { id: 'desc' },
  })
  const discount = discountId
    ? await tx.discountRequest.findFirst({
        where: {
          id: discountId,
          unitId,
          priceId,
          requesterId: actor.id,
          deal,
          policyId: policy.id,
          status: 'APPROVED',
        },
      })
    : null
  if (discountId && !discount) fail(409, 'Current approval required')
  if (discount && commit)
    await consumeDiscount(tx, actor, { id: discountId, unitId, deal })
  const list = new D(quote.newPrice.toString()),
    off = new D(discount?.amount.toString() ?? 0),
    net = list.minus(off)
  const subtotal = net.plus(charges.parking.toString())
  const tax = (v: Prisma.Decimal) =>
    subtotal.mul(v.toString()).div(100).toDecimalPlaces(2)
  const gst = tax(charges.gst),
    stamp = tax(charges.stamp)
  const context = quote.context as Record<string, string>
  return {
    developer: tower.project.developer,
    project: tower.project.name,
    code: tower.project.code,
    tower: tower.name,
    unit: unit.code,
    floor: unit.floorNumber,
    bhk: unit.bhk.toString(),
    area: context.area,
    base: new D(context.area).mul(quote.baseRate.toString()).toFixed(2),
    rate: quote.baseRate.toString(),
    context: quote.context,
    priceId,
    chargeId,
    list: list.toFixed(2),
    discount: off.toFixed(2),
    reason: discount?.reason ?? 'None',
    deal: deal ?? null,
    realised: net.toFixed(2),
    parking: charges.parking.toFixed(2),
    gstRate: charges.gst.toString(),
    stampRate: charges.stamp.toString(),
    gst: gst.toFixed(2),
    stamp: stamp.toFixed(2),
    registration: charges.registration.toFixed(2),
    total: subtotal
      .plus(gst)
      .plus(stamp)
      .plus(charges.registration.toString())
      .toFixed(2),
  }
}

export async function book(actor: Actor, body: unknown, source: 'app' | 'integration' = 'app') {
  const input = (source === 'integration' ? integrationOrder : order).parse(body)
  const confirmed = await db.$transaction(
    async (tx) => {
      const snapshot = await calculate(tx, actor, input, true, {
        phone: input.buyer.phone, integration: source === 'integration',
      })
      const result = await tx.booking.create({
        data: {
          unitId: input.unitId,
          repId: actor.id,
          reference: 'VG-' + randomUUID(),
          discountId: input.discountId,
          buyer: input.buyer,
          coApplicant: input.coApplicant,
          plan: input.plan,
          snapshot,
        },
      })
      await tx.unitHold.updateMany({
        where: {
          unitId: input.unitId,
          status: 'ACTIVE',
          heldByUserId: actor.id,
        },
        data: { status: 'CONVERTED' },
      })
      await tx.unit.update({
        where: { id: input.unitId },
        data: { status: 'BOOKED' },
      })
      return {
        reference: result.reference,
        bookedAt: result.bookedAt,
        snapshot,
      }
    },
    { timeout: 15000 },
  )
  await releaseDue().catch(() => console.error('Phase release will retry'))
  return confirmed
}

studio.post('/book', async (req, res) =>
  res.status(201).json(await book(res.locals.actor, req.body)),
)
studio.get('/bookings', async (req, res) => {
  const actor: Actor = res.locals.actor
  res.json(
    await db.booking.findMany({
      where: actor.role === 'SALES_REP' ? { repId: actor.id } : {},
      select: {
        reference: true,
        unitId: true,
        bookedAt: true,
        cancelledAt: true,
        snapshot: true,
        plan: true,
      },
      orderBy: { id: 'desc' },
    }),
  )
})
studio.post('/sheet', async (req, res) => {
  const input = selection.parse(req.body)
  const s = await db.$transaction((tx) =>
    calculate(tx, res.locals.actor, input, false),
  )
  const doc = new PDFDocument({ size: 'A4', margin: 42 })
  const ref = 'CS-' + randomUUID().slice(0, 12)
  res.type('application/pdf').attachment(ref + '.pdf')
  doc.pipe(res)
  doc.rect(0, 0, 596, 124).fill('#102e44')
  doc
    .fillColor('white')
    .font('Helvetica-Bold')
    .fontSize(25)
    .text('ValuGrid', 42, 34)
  doc.fontSize(15).text('Property cost sheet', 42, 76)
  doc
    .font('Helvetica')
    .fontSize(10)
    .text(ref + '   /   ' + new Date().toISOString().slice(0, 10), 305, 43, {
      align: 'right',
    })
  const line = (label: string, value: string, y: number) =>
    doc
      .fillColor('#17374c')
      .fontSize(11)
      .text(label, 42, y, { width: 248, ellipsis: true, height: 15 })
      .text(value, 290, y, {
        width: 260,
        align: 'right',
        height: 15,
        ellipsis: true,
      })
  const c = s.context as Record<string, string>
  const rows = [
    ['Developer', s.developer],
    ['Project', s.project],
    ['Tower / unit / floor', s.tower + ' / ' + s.unit + ' / ' + s.floor],
    ['Layout and carpet area', s.bhk + ' BHK / ' + s.area + ' sq ft'],
    ['Base amount at INR ' + s.rate + ' per sq ft', s.base],
    ['Floor rise / tower premium per sq ft', c.floorRate + ' / ' + c.towerRate],
    ['View / corner premium', c.viewAmount + ' / ' + c.cornerAmount],
    ['List price', s.list],
    ['Approved discount', s.discount],
    ['Realised property price', s.realised],
    ['Parking', s.parking],
    ['GST (' + s.gstRate + '%)', s.gst],
    ['Stamp duty (' + s.stampRate + '%)', s.stamp],
    ['Registration', s.registration],
  ]
  rows.forEach(([k, v], i) => line(k, v, 150 + i * 32))
  doc.roundedRect(37, 610, 520, 62, 6).fill('#d9f5e5')
  doc.font('Helvetica-Bold')
  line('Total payable (INR)', s.total, 635)
  doc
    .font('Helvetica')
    .fontSize(10)
    .text(
      'Illustrative demonstration only. All amounts are in INR. Taxes and charges are fictional and are not legal or tax quotations. This sheet does not reserve a unit or lock its price.',
      42,
      700,
      { width: 510 },
    )
  doc.end()
})
