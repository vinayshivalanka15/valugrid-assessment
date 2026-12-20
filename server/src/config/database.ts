import './env.js'
import { z } from 'zod'

const result = z.object({
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_NAME: z.string().min(1).refine(name => !['.', '..'].includes(name)),
  DB_HOST: z.string().regex(/^[a-zA-Z0-9.-]+$/).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
}).safeParse(process.env)

if (!result.success) {
  throw new Error('Invalid database settings for ' +
    result.error.issues.map(issue => issue.path.join('.')).join(', '))
}

const { DB_USER, DB_PASSWORD, DB_NAME, DB_HOST, DB_PORT } = result.data
const url = new URL(`postgresql://${DB_HOST}:${DB_PORT}`)
url.username = encodeURIComponent(DB_USER)
url.password = encodeURIComponent(DB_PASSWORD)
url.pathname = '/' + encodeURIComponent(DB_NAME)
export const databaseUrl = url.href
