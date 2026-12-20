import { Router, type RequestHandler } from 'express'
import { randomBytes, randomUUID } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { compare, hash } from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '../integrations/prisma.js'
import type { Role } from '../generated/prisma/client.js'

export type Actor = { id: number; role: Role; email: string }
const passwordSchema = z
  .string()
  .min(12)
  .refine((value) => Buffer.byteLength(value) <= 72)
export const credentials = z.strictObject({
  email: z.email().max(254).toLowerCase(),
  password: passwordSchema,
})
// Local sessions expire on restart. Never persist this signing key in source.
const key = randomBytes(32)
const dummy = hash(randomBytes(24).toString('hex'), 12)
const revoked = new Map<string, number>()
const fields = { id: true, email: true, role: true }
export const auth = Router()
auth.post('/login', async (req, res) => {
  // Keep existing local accounts usable; new users require a stronger password.
  const parsed = credentials.extend({
    password: z.string().min(9).refine(value => Buffer.byteLength(value) <= 72),
  }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Check email and password' })
  const { email, password } = parsed.data
  const user = await prisma.user.findUnique({ where: { email } })
  const valid = await compare(password, user?.passwordHash ?? (await dummy))
  if (!user || !valid) return res.status(401).json({ error: 'Invalid login' })
  const now = Math.floor(Date.now() / 1000)
  for (const [id, expires] of revoked) if (expires <= now) revoked.delete(id)
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user.id))
    .setJti(randomUUID())
    .setExpirationTime('2h')
    .sign(key)
  res
    .set('Cache-Control', 'no-store')
    .json({ token, user: { id: user.id, email, role: user.role } })
})
export const protect: RequestHandler = async (req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]
  const jwt = token
    ? await jwtVerify(token, key, { algorithms: ['HS256'] }).catch(() => null)
    : null
  const user =
    jwt &&
    (await prisma.user.findUnique({
      where: { id: Number(jwt.payload.sub) },
      select: fields,
    }))
  const sessionId = jwt?.payload.jti
  if (
    !user ||
    typeof sessionId !== 'string' ||
    (revoked.get(sessionId) ?? 0) > Date.now() / 1000
  )
    return res.status(401).json({ error: 'Sign in again' })
  res.locals.actor = user
  res.locals.sessionId = sessionId
  res.locals.sessionExpiresAt = jwt.payload.exp
  res.set('Cache-Control', 'no-store')
  next()
}
auth.post('/logout', protect, (_req, res) => {
  const { sessionId, sessionExpiresAt } = res.locals as {
    sessionId: string
    sessionExpiresAt: number
  }
  revoked.set(sessionId, sessionExpiresAt)
  res.status(204).end()
})
export const admin: RequestHandler = (_req, res, next) => {
  if (res.locals.actor.role !== 'ADMIN')
    return res.status(403).json({ error: 'Administrator required' })
  next()
}
auth.get('/me', protect, (_req, res) => res.json(res.locals.actor))
auth.post('/users', protect, admin, async (req, res) => {
  const { email, password, role } = credentials
    .extend({ role: z.enum(['ADMIN', 'MANAGER', 'SALES_REP']) })
    .parse(req.body)
  res
    .status(201)
    .json(
      await prisma.user.create({
        data: { email, role, passwordHash: await hash(password, 12) },
        select: fields,
      }),
    )
})
