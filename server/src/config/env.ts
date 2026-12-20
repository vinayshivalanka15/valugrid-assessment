import { config } from 'dotenv'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

// Same relative depth in src/config and dist/config.
config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true })

const settings = z.object({
  VG_EXTERNAL_API_KEY: z.string().min(32).optional(),
  VG_EXTERNAL_REP_EMAIL: z.email().toLowerCase().optional(),
  HOLD_HOURS: z.coerce.number().min(0.01).max(168).default(2),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  HOST: z.string().min(1).default('127.0.0.1'),
  CLIENT_ORIGIN: z.url().refine(value => {
    const url = new URL(value)
    return /^https?:$/.test(url.protocol) && url.origin === value
  }).default('http://localhost:5173'),
}).safeParse(process.env)

if (!settings.success) {
  const fields = settings.error.issues.map(issue => issue.path.join('.'))
  throw new Error('Invalid environment settings for ' + fields.join(', '))
}
export const env = settings.data
