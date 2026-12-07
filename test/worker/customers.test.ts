import { env, exports } from 'cloudflare:workers'
import { runInDurableObject } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import skill from '../../bot-kit/skills/goat-office-report/SKILL.md?raw'
import type { LiveEvent } from '@shared/protocol'
import { signSession } from '../../worker/auth'
import type { Office } from '../../worker/office'
import '../../worker/index'

const stub = () => env.OFFICE.get(env.OFFICE.idFromName('office'))
const put = async (body: unknown, as: 'bot' | 'member' | 'anon' = 'bot') =>
  exports.default.fetch('https://office.test/api/customers', {
    method: 'PUT',
    headers: {
      'content-type': 'application/json',
      ...(as === 'bot' ? { authorization: 'Bearer test-bot-key' } : as === 'member' ? { cookie: `office_session=${await signSession('test-session-secret', Date.now())}` } : {}),
    },
    body: JSON.stringify(body),
  })
const customers = () => runInDurableObject(stub(), (o: Office) => o.snapshot().customers)
const item = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `Хэрэглэгч ${id}`, ...over })

describe('PUT /api/customers', () => {
  it('stores profiles, stamps by and updatedAt, broadcasts, and the snapshot carries them', async () => {
    const ws = (await stub().fetch('https://office/live', { headers: { upgrade: 'websocket' } })).webSocket!
    ws.accept()
    const got: LiveEvent[] = []
    ws.addEventListener('message', (e) => got.push(JSON.parse(e.data as string)))
    const before = Date.now()
    const res = await put({ bot: 'researcher', customers: [item('a', { main: true, who: 'Ажилтай ээж', by: 'media', updatedAt: 1 }), item('b', { wants: 'Цаг хэмнэх' })] })
    expect(res.status).toBe(200)
    const list = await customers()
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({ id: 'a', name: 'Хэрэглэгч a', main: true, who: 'Ажилтай ээж', by: 'researcher' })
    expect(list[0].updatedAt).toBeGreaterThanOrEqual(before)
    expect(list[1]).not.toHaveProperty('main')
    const deadline = Date.now() + 2000
    while (!got.some((e) => e.type === 'customers') && Date.now() < deadline) await new Promise((r) => setTimeout(r, 10))
    expect(got.find((e) => e.type === 'customers')).toEqual({ type: 'customers', customers: list })
    ws.close()
  })

  it('replaces the list, and an empty list clears it', async () => {
    await put({ bot: 'researcher', customers: [item('a'), item('b')] })
    await put({ bot: 'researcher', customers: [item('c')] })
    expect((await customers()).map((c) => c.id)).toEqual(['c'])
    expect((await put({ bot: 'researcher', customers: [] })).status).toBe(200)
    expect(await customers()).toEqual([])
  })

  it('is bot-only: 401 with the member cookie or nothing', async () => {
    expect((await put({ bot: 'researcher', customers: [] }, 'anon')).status).toBe(401)
    expect((await put({ bot: 'researcher', customers: [] }, 'member')).status).toBe(401)
  })

  it('refuses 7 items with 400 and keeps the old list', async () => {
    await put({ bot: 'researcher', customers: [item('keep')] })
    const res = await put({ bot: 'researcher', customers: ['1', '2', '3', '4', '5', '6', '7'].map((i) => item(i)) })
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toMatch(/6/)
    expect((await customers()).map((c) => c.id)).toEqual(['keep'])
  })

  it('refuses a second main, a missing name, a bad id, a duplicate id, an unknown bot', async () => {
    for (const body of [
      { bot: 'researcher', customers: [item('a', { main: true }), item('b', { main: true })] },
      { bot: 'researcher', customers: [{ id: 'a' }] },
      { bot: 'researcher', customers: [item('a', { name: '   ' })] },
      { bot: 'researcher', customers: [item('')] },
      { bot: 'researcher', customers: [item('x'.repeat(41))] },
      { bot: 'researcher', customers: [item('a'), item('a')] },
      { bot: 'researcher', customers: [item('a', { who: 5 })] },
      { bot: 'researcher', customers: 'nope' },
      { bot: 'nobody!', customers: [] },
    ])
      expect((await put(body)).status, JSON.stringify(body)).toBe(400)
  })

  it('trims each string to 300 characters', async () => {
    await put({ bot: 'researcher', customers: [item('a', { name: 'n'.repeat(500), who: 'w'.repeat(500), hook: '  ok  ' })] })
    const [c] = await customers()
    expect(c.name).toHaveLength(300)
    expect(c.who).toHaveLength(300)
    expect(c.hook).toBe('ok')
  })
})

describe('the skill example', () => {
  it('is accepted by the office', async () => {
    const example = JSON.parse(skill.split('```jsonc\n')[1].split('```')[0])
    expect((await put(example)).status).toBe(200)
    expect((await customers()).filter((c) => c.main)).toHaveLength(1)
  })
})

describe('GET /api/customers', () => {
  it('gives a bot the stored list, so the Researcher changes only what it learned and others read who they write for', async () => {
    expect((await put({ bot: 'researcher', customers: [item('g1', { main: true, who: 'Ажилтай ээж' }), item('g2')] })).status).toBe(200)
    const res = await exports.default.fetch('https://office.test/api/customers', { headers: { authorization: 'Bearer test-bot-key' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ customers: await customers() })
  })

  it('refuses a read without the bot key, a member cookie included', async () => {
    expect((await exports.default.fetch('https://office.test/api/customers')).status).toBe(401)
    const cookie = `office_session=${await signSession('test-session-secret', Date.now())}`
    expect((await exports.default.fetch('https://office.test/api/customers', { headers: { cookie } })).status).toBe(401)
  })
})
