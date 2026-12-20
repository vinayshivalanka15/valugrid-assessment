import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
const env = {
  ...process.env,
  DB_USER: 'postgres',
  DB_NAME: 'vg_test',
  DB_HOST: '127.0.0.1',
  DB_PASSWORD: randomBytes(32).toString('hex'),
  NODE_ENV: 'test',
  VG_EXTERNAL_API_KEY: randomBytes(32).toString('hex'),
  VG_EXTERNAL_REP_EMAIL: 'integration-test@example.com',
  HOLD_HOURS: '2',
}
env.POSTGRES_PASSWORD = env.DB_PASSWORD
const docker = (...args) =>
  execFileSync('docker', args, { env, encoding: 'utf8' }).trim()
const container = docker(
  'run',
  '-d',
  '--rm',
  '-p',
  '127.0.0.1::5432',
  '-e',
  'POSTGRES_PASSWORD',
  '-e',
  'POSTGRES_DB=vg_test',
  'postgres:16',
)
try {
  env.DB_PORT = docker('port', container, '5432/tcp').split(':').at(-1)
  for (let i = 0; i < 30; i++) {
    try {
      docker(
        'exec',
        container,
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-U',
        'postgres',
        '-d',
        'vg_test',
      )
      break
    } catch {
      await wait(1000)
    }
  }
  const run = (...args) =>
    execFileSync(process.execPath, args, { env, stdio: 'inherit' })
  run('node_modules/prisma/build/index.js', 'migrate', 'deploy')
  run('node_modules/vitest/vitest.mjs', 'run', '--no-file-parallelism','--testTimeout=30000')
} finally {
  docker('stop', container)
}
