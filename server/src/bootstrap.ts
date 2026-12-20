import { hash } from 'bcryptjs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { credentials } from './modules/auth.js'
import { prisma } from './integrations/prisma.js'

// Local operator only. Never accept passwords on the command line.
try {
  let input: unknown
  if (process.stdin.isTTY) {
    let muted = false
    const output = new Writable({
      write(chunk, _encoding, done) {
        if (!muted) process.stdout.write(chunk)
        done()
      },
    })
    const rl = createInterface({
      input: process.stdin,
      output,
      terminal: true,
      historySize: 0,
    })
    try {
      const email = await rl.question('Administrator email: ')
      process.stdout.write('Password (hidden, 12+ characters, max 72 bytes): ')
      muted = true
      const password = await rl.question('')
      process.stdout.write('\n')
      input = { email, password }
    } finally {
      rl.close()
    }
  } else {
    let raw = ''
    for await (const chunk of process.stdin) raw += chunk
    input = JSON.parse(raw)
  }
  const { email, password } = credentials.parse(input)
  const passwordHash = await hash(password, 12)
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE "User" IN EXCLUSIVE MODE`
    if (await tx.user.count()) throw new Error()
    await tx.user.create({ data: { email, passwordHash, role: 'ADMIN' } })
  })
  console.log('First administrator created.')
} catch {
  console.error(
    'Setup failed. Check the database, empty user list and credential requirements.',
  )
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
