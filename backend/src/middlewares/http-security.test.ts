import express from 'express'
import http from 'http'
import { AddressInfo } from 'net'
import { corsMiddleware, securityHeaders, requestTimeout, notFoundHandler } from './http-security'
import { createHealthRouter } from '../routes/health.routes'

let server: http.Server
let port: number
let readiness: () => Promise<void> = async () => {}

beforeAll(async () => {
  const app = express()
  app.disable('x-powered-by')
  app.use(securityHeaders(true))
  app.use(corsMiddleware(['https://app.example']))
  app.use(requestTimeout(50))
  const health = createHealthRouter(() => readiness(), 20)
  app.use(health)
  app.use('/api', health)
  app.get('/slow', async (_req, res) => {
    await new Promise((r) => setTimeout(r, 150))
    res.json({ late: true }) // must be a silent no-op after the 504
  })
  app.use(notFoundHandler)
  server = app.listen(0)
  port = (server.address() as AddressInfo).port
})
afterAll(() => new Promise<void>((r) => server.close(() => r())))

function req(path: string, headers: Record<string, string> = {}, method = 'GET') {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const r = http.request({ port, path, method, headers }, (res) => {
      let body = ''
      res.on('data', (c) => (body += c))
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body }))
    })
    r.on('error', reject)
    r.end()
  })
}

describe('CORS', () => {
  it('allowed origin gets ACAO and credentials', async () => {
    const r = await req('/health', { Origin: 'https://app.example' })
    expect(r.headers['access-control-allow-origin']).toBe('https://app.example')
    expect(r.headers['access-control-allow-credentials']).toBe('true')
  })
  it('unlisted origin gets no CORS headers', async () => {
    const r = await req('/health', { Origin: 'https://evil.example' })
    expect(r.status).toBe(200)
    expect(r.headers['access-control-allow-origin']).toBeUndefined()
    expect(r.headers['access-control-allow-credentials']).toBeUndefined()
  })
  it('preflight from unlisted origin is 403, from allowed is 200', async () => {
    expect((await req('/x', { Origin: 'https://evil.example' }, 'OPTIONS')).status).toBe(403)
    const ok = await req('/x', { Origin: 'https://app.example' }, 'OPTIONS')
    expect(ok.status).toBe(200)
    expect(ok.headers['access-control-allow-methods']).toMatch(/POST/)
  })
  it('no Origin works and gets no CORS headers', async () => {
    const r = await req('/health')
    expect(r.status).toBe(200)
    expect(r.headers['access-control-allow-origin']).toBeUndefined()
  })
})

describe('helmet', () => {
  it('sets hardened headers and hides x-powered-by', async () => {
    const r = await req('/health')
    expect(r.headers['x-powered-by']).toBeUndefined()
    expect(r.headers['x-content-type-options']).toBe('nosniff')
    expect(r.headers['x-frame-options']).toBe('DENY')
    expect(r.headers['strict-transport-security']).toMatch(/max-age/)
    expect(r.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/)
    expect(r.headers['cross-origin-resource-policy']).toBe('cross-origin')
  })
})

describe('health', () => {
  it('liveness and readiness 200', async () => {
    expect((await req('/health')).status).toBe(200)
    const r = await req('/api/health/ready')
    expect(r.status).toBe(200)
    expect(JSON.parse(r.body)).toEqual({ status: 'ready' })
  })
  it('readiness 503 when the check fails or times out', async () => {
    readiness = async () => { throw new Error('boom') }
    expect((await req('/health/ready')).status).toBe(503)
    readiness = () => new Promise(() => {})
    const r = await req('/health/ready')
    expect(r.status).toBe(503)
    expect(r.body).not.toMatch(/boom/)
    readiness = async () => {}
  })
})

describe('timeout and 404', () => {
  it('slow handler gets one 504 and the late json is ignored', async () => {
    const r = await req('/slow')
    expect(r.status).toBe(504)
    await new Promise((res) => setTimeout(res, 150))
  })
  it('404 does not echo the path', async () => {
    const r = await req('/nope-<script>')
    expect(r.status).toBe(404)
    expect(r.body).not.toMatch(/nope/)
  })
})
