import { exports } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { OFFICE_VERSION } from '@shared/version'
import { signSession } from '../../worker/auth'
import '../../worker/index'

const SECRET = 'test-session-secret' // matches TEST_SECRETS in vitest.config.ts
const DAY = 24 * 60 * 60 * 1000
const fetchOffice = (path: string, init?: RequestInit) => exports.default.fetch(`https://office.test${path}`, init)

const login = (password: string, ip: string) =>
  fetchOffice('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
    body: JSON.stringify({ password }),
  })

describe('public routes', () => {
  it('serves the version without a login', async () => {
    const res = await fetchOffice('/api/version')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ version: OFFICE_VERSION })
  })
})

describe('login', () => {
  it('sets an HttpOnly session cookie for the right password', async () => {
    const res = await login('test-password', '10.0.0.1')
    expect(res.status).toBe(204)
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/^office_session=/)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('Secure')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Max-Age=2592000')
  })

  it('refuses a wrong password', async () => {
    expect((await login('nope', '10.0.0.2')).status).toBe(401)
  })

  it('blocks the 6th wrong try within a minute from one IP, even with the right password', async () => {
    for (let i = 0; i < 5; i++) expect((await login('nope', '10.0.0.3')).status).toBe(401)
    expect((await login('test-password', '10.0.0.3')).status).toBe(429)
  })

  it('clears the cookie on logout', async () => {
    const res = await fetchOffice('/api/logout', { method: 'POST' })
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
  })
})

describe('member routes need a valid session', () => {
  it('refuses /api/live without a cookie', async () => {
    expect((await fetchOffice('/api/live')).status).toBe(401)
  })

  it('refuses a forged cookie', async () => {
    const token = await signSession(SECRET, Date.now())
    const [exp, sig] = token.split('.')
    const forged = `${Number(exp) + DAY}.${sig}`
    const res = await fetchOffice('/api/live', { headers: { cookie: `office_session=${forged}` } })
    expect(res.status).toBe(401)
  })

  it('refuses an expired cookie', async () => {
    const old = await signSession(SECRET, Date.now() - 31 * DAY)
    const res = await fetchOffice('/api/live', { headers: { cookie: `office_session=${old}` } })
    expect(res.status).toBe(401)
  })

  it('refuses a cookie signed with another secret', async () => {
    const other = await signSession('someone-else', Date.now())
    const res = await fetchOffice('/api/chat', { method: 'POST', headers: { cookie: `office_session=${other}` } })
    expect(res.status).toBe(401)
  })
})

describe('bot routes need the bot key', () => {
  it('refuses /api/report without a bearer key', async () => {
    expect((await fetchOffice('/api/report', { method: 'POST', body: '{}' })).status).toBe(401)
  })

  it('refuses /api/report with a wrong bearer key', async () => {
    const res = await fetchOffice('/api/report', { method: 'POST', body: '{}', headers: { authorization: 'Bearer wrong' } })
    expect(res.status).toBe(401)
  })

  it('lets the right bearer key through to the office', async () => {
    const res = await fetchOffice('/api/report', { method: 'POST', body: '{}', headers: { authorization: 'Bearer test-bot-key' } })
    expect(res.status).not.toBe(401)
  })
})
