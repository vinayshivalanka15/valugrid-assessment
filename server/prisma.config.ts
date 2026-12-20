import { defineConfig } from 'prisma/config'
import { databaseUrl } from './src/config/database'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: { url: databaseUrl },
})
