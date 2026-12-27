// Local stand-in for the Eventlink connector API, for trying the nodes in n8n
// without a workspace: `node scripts/mock-connector.mjs` (port 8799, key
// `test-key`). `POST /__emit/<event type>` sends a signed delivery to every
// subscription that listens to the type, the way the real API does.
import { createHmac, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

const API_KEY = 'test-key'
const events = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Launch party',
    slug: 'launch-party',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Winter gala',
    slug: 'winter-gala',
  },
]
const registrants = new Map()
const subscriptions = new Map()

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
}

function registrant(eventId, email, extra = {}) {
  return {
    id: randomBytes(16).toString('hex'),
    eventId,
    email,
    firstName: null,
    lastName: null,
    company: null,
    jobTitle: null,
    status: 'confirmed',
    submittedAt: new Date().toISOString(),
    checkedInAt: null,
    ticketCode: null,
    ...extra,
  }
}

async function emit(type) {
  const body = JSON.stringify({
    type,
    timestamp: new Date().toISOString(),
    data: {
      test: true,
      registration: { id: 'r_mock', email: 'ada@example.com' },
    },
  })
  const results = []
  for (const sub of subscriptions.values()) {
    if (!sub.events.includes(type)) continue
    const id = `msg_${randomBytes(8).toString('hex')}`
    const timestamp = Math.floor(Date.now() / 1000)
    const mac = createHmac('sha256', Buffer.from(sub.secret.slice(6), 'base64'))
      .update(`${id}.${timestamp}.${body}`)
      .digest('base64')
    const response = await fetch(sub.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'webhook-id': id,
        'webhook-timestamp': String(timestamp),
        'webhook-signature': `v1,${mac}`,
      },
      body,
    })
    results.push({ url: sub.url, status: response.status })
  }
  return results
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname
  if (req.method === 'POST' && path.startsWith('/__emit/')) {
    return json(res, 200, await emit(decodeURIComponent(path.slice(8))))
  }
  if (req.headers.authorization !== `Bearer ${API_KEY}`) {
    return json(res, 401, { error: { message: 'An API key is required' } })
  }
  const route = path.replace('/api/v1/connector', '')
  if (route === '/me') {
    return json(res, 200, {
      workspace: { id: 'org_mock', name: 'Mock workspace', slug: 'mock' },
      apiKey: { id: 'key_mock', access: 'write' },
    })
  }
  if (route === '/events') {
    const query = url.searchParams.get('query')?.toLowerCase()
    const list = events.filter(
      e => !query || e.name.toLowerCase().includes(query),
    )
    return json(res, 200, { events: list, nextCursor: null })
  }
  if (route === '/subscriptions' && req.method === 'POST') {
    const body = await readBody(req)
    const id = `sub_${randomBytes(6).toString('hex')}`
    const secret = `whsec_${randomBytes(24).toString('base64')}`
    subscriptions.set(id, { url: body.url, events: body.events, secret })
    return json(res, 201, {
      id,
      url: body.url,
      events: body.events,
      secret,
      createdAt: new Date().toISOString(),
    })
  }
  const sub = route.match(/^\/subscriptions\/([^/]+)$/)
  if (sub && req.method === 'DELETE') {
    if (!subscriptions.delete(sub[1]))
      return json(res, 404, { error: { message: 'Subscription not found' } })
    return json(res, 200, { deleted: true })
  }
  const reg = route.match(
    /^\/events\/([^/]+)\/registrants(?:\/([^/]+)\/check-in)?$/,
  )
  if (reg) {
    const [, eventId, registrationId] = reg
    const key = eventId
    const list = registrants.get(key) ?? []
    registrants.set(key, list)
    if (registrationId && req.method === 'POST') {
      const found = list.find(r => r.id === registrationId)
      if (!found)
        return json(res, 404, { error: { message: 'Registration not found' } })
      const alreadyCheckedIn = Boolean(found.checkedInAt)
      found.checkedInAt ??= new Date().toISOString()
      return json(res, 200, { registrant: found, alreadyCheckedIn })
    }
    if (req.method === 'GET') {
      const email = url.searchParams.get('email')
      return json(res, 200, {
        registrants: list.filter(r => r.email === email),
      })
    }
    if (req.method === 'POST') {
      const body = await readBody(req)
      const existing = list.find(r => r.email === body.email)
      if (existing)
        return json(res, 200, { registrant: existing, created: false })
      const created = registrant(eventId, body.email, body)
      list.push(created)
      return json(res, 201, { registrant: created, created: true })
    }
  }
  json(res, 404, { error: { message: 'Not found' } })
}).listen(8799, '127.0.0.1', () =>
  console.log('mock connector on http://127.0.0.1:8799'),
)
