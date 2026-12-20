import { createHmac, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'

const port = Number(process.env.VG_WEBHOOK_RECEIVER_PORT ?? 5055)
const secret = process.env.VG_WEBHOOK_SECRET
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('VG_WEBHOOK_RECEIVER_PORT must be a valid port')
if (secret && secret.length < 32)
  throw new Error('VG_WEBHOOK_SECRET must be at least 32 characters when supplied')

function validSignature(body, header) {
  if (!secret) return true
  if (typeof header !== 'string' || !/^sha256=[0-9a-f]{64}$/.test(header)) return false
  const sent = Buffer.from(header.slice(7), 'hex')
  const expected = createHmac('sha256', secret).update(body).digest()
  return timingSafeEqual(sent, expected)
}

const recent = new Set()
const app = createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/webhook') {
    req.resume()
    res.writeHead(404).end()
    return
  }
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    req.resume()
    res.writeHead(415).end()
    return
  }
  const chunks = []
  let size = 0
  req.on('data', chunk => {
    size += chunk.length
    if (size > 32 * 1024) {
      if (!res.headersSent) res.writeHead(413).end()
      return
    }
    chunks.push(chunk)
  })
  req.on('error', () => {
    if (!res.headersSent) res.writeHead(400).end()
  })
  req.on('end', () => {
    if (res.headersSent) return
    const bytes = Buffer.concat(chunks)
    if (!validSignature(bytes, req.headers['x-valugrid-signature'])) {
      res.writeHead(401).end()
      return
    }
    let event
    try { event = JSON.parse(bytes.toString('utf8')) } catch {
      res.writeHead(400).end()
      return
    }
    if (!event || typeof event.id !== 'string' || typeof event.event !== 'string' ||
        typeof event.data?.projectCode !== 'string' || typeof event.data?.unitCode !== 'string') {
      res.writeHead(400).end()
      return
    }
    if (!recent.has(event.id)) {
      if (recent.size >= 1000) recent.delete(recent.values().next().value)
      recent.add(event.id)
      console.log(JSON.stringify({ id: event.id, event: event.event, occurredAt: event.occurredAt,
        projectCode: event.data.projectCode, unitCode: event.data.unitCode }))
    }
    res.writeHead(204).end()
  })
})
app.listen(port, '127.0.0.1', () => {
  console.log('ValuGrid local webhook receiver: http://127.0.0.1:' + port + '/webhook')
})
