import { PrismaPg } from '@prisma/adapter-pg'
import { databaseUrl } from '../config/database.js'
import { PrismaClient } from '../generated/prisma/client.js'

const adapter = new PrismaPg({
  connectionString: databaseUrl,
  connectionTimeoutMillis: process.env.NODE_ENV==='test'?15000:3000,
  statement_timeout: 3000,
})
export const prisma = new PrismaClient({ adapter, log: [] })
