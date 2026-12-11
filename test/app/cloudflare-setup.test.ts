// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { prepare, toSubdomain } from '../../bot-kit/skills/goat-office-setup/cloudflare.mjs'

const ACC = 'a'.repeat(32)

// A fake Cloudflare API: answers by "METHOD path", records every call.
function cloudflare(routes: Record<string, unknown | unknown[]>) {
  const calls: string[] = []
  const fetch = async (url: string, init: { method?: string; body?: string } = {}) => {
    const key = `${init.method ?? 'GET'} ${url.replace('https://api.cloudflare.com/client/v4', '')}`
    calls.push(init.body ? `${key} ${init.body}` : key)
    const route = routes[key]
    const body = Array.isArray(route) ? route.shift() : route
    return new Response(JSON.stringify(body ?? { success: false, errors: [{ code: 404, message: 'no route' }] }))
  }
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls }
}

const ok = (result: unknown) => ({ success: true, errors: [], result })
const fail = (code: number, message = 'x') => ({ success: false, errors: [{ code, message }], result: null })
const SUB = `GET /accounts/${ACC}/workers/subdomain`
const PUT = `PUT /accounts/${ACC}/workers/subdomain`

describe('cloudflare.mjs: account and workers.dev address before deploy', () => {
  it('finds the only account and keeps an address the account already has', async () => {
    const cf = cloudflare({ 'GET /accounts?per_page=50': ok([{ id: ACC, name: 'Bat' }]), [SUB]: ok({ subdomain: 'bat' }) })
    expect(await prepare({ token: 't', wish: 'shop', fetch: cf.fetch })).toEqual({ accountId: ACC, subdomain: 'bat' })
    expect(cf.calls.some((c) => c.startsWith('PUT'))).toBe(false)
  })

  it('registers the wished name when the account has no address', async () => {
    const cf = cloudflare({ [SUB]: fail(10007), [PUT]: ok({ subdomain: 'bat-shop' }) })
    expect(await prepare({ token: 't', accountId: ACC, wish: 'Bat Shop!', fetch: cf.fetch })).toEqual({ accountId: ACC, subdomain: 'bat-shop' })
    expect(cf.calls).toEqual([SUB, `${PUT} {"subdomain":"bat-shop"}`])
  })

  it('adds a suffix when the name is taken (goat-cash-office is)', async () => {
    const cf = cloudflare({ [SUB]: fail(10007), [PUT]: [fail(10031), ok({ subdomain: 'goat-cash-office-k2x9' })] })
    const out = await prepare({ token: 't', accountId: ACC, wish: 'goat-cash-office', fetch: cf.fetch, random: () => 'k2x9' })
    expect(out).toEqual({ accountId: ACC, subdomain: 'goat-cash-office-k2x9' })
  })

  it('gives up after three taken names, and stops on any other error', async () => {
    const taken = cloudflare({ [SUB]: fail(10007), [PUT]: [fail(10031), fail(10031), fail(10031)] })
    expect((await prepare({ token: 't', accountId: ACC, fetch: taken.fetch })).error).toMatch(/taken/)
    const denied = cloudflare({ [SUB]: fail(10007), [PUT]: fail(10000, 'Authentication error') })
    expect((await prepare({ token: 't', accountId: ACC, fetch: denied.fetch })).error).toMatch(/Authentication error/)
    expect(denied.calls.filter((c) => c.startsWith('PUT'))).toHaveLength(1)
  })

  it('never picks an account for the member when the token sees several, and asks when it sees none', async () => {
    const two = cloudflare({ 'GET /accounts?per_page=50': ok([{ id: ACC, name: 'Bat' }, { id: 'b'.repeat(32), name: 'Work' }]) })
    const many = await prepare({ token: 't', fetch: two.fetch })
    expect(many.error).toMatch(/Bat: a{32}[\s\S]*Work: b{32}/)
    expect(two.calls).toHaveLength(1)
    const none = cloudflare({ 'GET /accounts?per_page=50': ok([]) })
    expect((await prepare({ token: 't', fetch: none.fetch })).error).toMatch(/Account ID/)
  })

  it('says the token is wrong when Cloudflare rejects it', async () => {
    const cf = cloudflare({ 'GET /accounts?per_page=50': fail(1000, 'Invalid API Token') })
    expect((await prepare({ token: 'bad', fetch: cf.fetch })).error).toMatch(/token did not work: Invalid API Token/)
  })

  it('setup texts: one prefilled token link, no Account ID question, the script runs before every deploy', () => {
    const raw = (glob: Record<string, unknown>) => Object.values(glob)[0] as string
    const skill = raw(import.meta.glob('../../bot-kit/skills/goat-office-setup/SKILL.md', { query: '?raw', import: 'default', eager: true }))
    const lesson = raw(import.meta.glob('../../docs/lesson-steps.md', { query: '?raw', import: 'default', eager: true }))
    const link = /https:\/\/dash\.cloudflare\.com\/profile\/api-tokens\?permissionGroupKeys=[^\s)]+/
    expect(skill.match(link)?.[0]).toBeDefined()
    expect(lesson.match(link)?.[0]).toBe(skill.match(link)?.[0])
    const keys = JSON.parse(decodeURIComponent(new URL(skill.match(link)![0]).searchParams.get('permissionGroupKeys')!))
    expect(keys).toEqual([{ key: 'workers_scripts', type: 'edit' }, { key: 'account_settings', type: 'read' }])
    const ask = skill.split('## 1. ')[1].split('\n## ')[0]
    expect(ask).not.toMatch(/Account ID\.\*\*|CLOUDFLARE_ACCOUNT_ID='/)
    for (const part of [skill.split('## 3. ')[1].split('\n## ')[0], skill.split('## Update')[1].split('\n## ')[0]]) {
      expect(part).toContain('cloudflare.mjs')
      expect(part.indexOf('cloudflare.mjs')).toBeLessThan(part.indexOf('npm run deploy'))
    }
  })

  it('turns any wish into a valid workers.dev name', () => {
    expect(toSubdomain('Bat Shop!')).toBe('bat-shop')
    expect(toSubdomain('--Нарангэрэл--')).toBe('goat-office')
    expect(toSubdomain(undefined)).toBe('goat-office')
    const long = toSubdomain('a'.repeat(49) + '-b' + 'c'.repeat(30))
    expect(long.length).toBeLessThanOrEqual(50)
    expect(long).toMatch(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/)
  })
})
