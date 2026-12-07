import { env, exports } from 'cloudflare:workers'
import { runInDurableObject } from 'cloudflare:test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatMessage, LiveEvent } from '@shared/protocol'
import { signSession } from '../../worker/auth'
import type { Office } from '../../worker/office'
import '../../worker/index'

const stub = () => env.OFFICE.get(env.OFFICE.idFromName('office'))
const member = async () => `office_session=${await signSession('test-session-secret', Date.now())}`
const call = async (path: string, method: string, body: unknown, as: 'member' | 'bot' = 'member') =>
  exports.default.fetch(`https://office.test/api${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(as === 'member' ? { cookie: await member() } : { authorization: 'Bearer test-bot-key' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

const grokCalls = () => {
  const spy = vi.spyOn(globalThis, 'fetch')
  return spy
}

afterEach(() => vi.restoreAllMocks())

describe('chat to a bot that joined by reporting', () => {
  it('accepts it, and still refuses ids nobody reported', async () => {
    grokCalls().mockResolvedValue(new Response(null, { status: 200 }))
    await call('/report', 'POST', { bot: 'sales', kind: 'idle' }, 'bot')
    expect((await call('/chat', 'POST', { bot: 'sales', text: 'Сайн уу' })).status).toBe(200)
    expect((await call('/chat', 'POST', { bot: 'ghost', text: 'Сайн уу' })).status).toBe(400)
  })
})

describe('chat to the Lead webhook', () => {
  it('sends exactly one POST with the bearer key and the message', async () => {
    const spy = grokCalls().mockResolvedValue(new Response(null, { status: 200 }))
    const res = await call('/chat', 'POST', { bot: 'researcher', text: 'Өрсөлдөгчөө шалга' })
    expect(res.status).toBe(200)
    const msg = (await res.json()) as ChatMessage
    expect(msg).toMatchObject({ bot: 'researcher', from: 'member', state: 'sent', text: 'Өрсөлдөгчөө шалга' })
    expect(spy).toHaveBeenCalledTimes(1)
    const [url, init] = spy.mock.calls[0]
    expect(String(url)).toBe('https://grok.test/hook')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer test-grok-key')
    expect(JSON.parse(String(init?.body))).toMatchObject({ type: 'chat', to: 'researcher', messageId: msg.id, officeUrl: 'https://office.test' })
  })

  it('marks the message failed when Grok answers 500', async () => {
    grokCalls().mockResolvedValue(new Response(null, { status: 500 }))
    const msg = (await (await call('/chat', 'POST', { bot: 'team', text: 'Сайн уу' })).json()) as ChatMessage
    expect(msg.state).toBe('failed')
  })

  it('marks the message failed when Grok never answers', async () => {
    await runInDurableObject(stub(), (o: Office) => {
      o.leadTimeoutMs = 50
    })
    grokCalls().mockImplementation((_u, init) => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('timeout')))))
    const msg = (await (await call('/chat', 'POST', { bot: 'offer', text: 'Үнэ?' })).json()) as ChatMessage
    expect(msg.state).toBe('failed')
  })

  it('re-sends a failed message and flips it to sent', async () => {
    grokCalls().mockResolvedValueOnce(new Response(null, { status: 500 })).mockResolvedValueOnce(new Response(null, { status: 200 }))
    const failed = (await (await call('/chat', 'POST', { bot: 'coach', text: 'Туслаач' })).json()) as ChatMessage
    expect(failed.state).toBe('failed')
    const retried = (await (await call('/chat/retry', 'POST', { id: failed.id })).json()) as ChatMessage
    expect(retried).toMatchObject({ id: failed.id, state: 'sent' })
  })

  it('rejects chat text over 2,000 characters', async () => {
    expect((await call('/chat', 'POST', { bot: 'lead', text: 'а'.repeat(2001) })).status).toBe(400)
  })

  it('rejects chat to someone who is not a bot or the team', async () => {
    expect((await call('/chat', 'POST', { bot: 'customer', text: 'hi' })).status).toBe(400)
  })
})

describe('a bot with its own inbox webhook', () => {
  it('registers with the bot key and is listed without its key', async () => {
    const res = await call('/hooks', 'PUT', { bot: 'researcher', url: 'https://grok.test/researcher', key: 'researcher-key' }, 'bot')
    expect(res.status).toBe(200)
    const list = await (await call('/hooks', 'GET', undefined)).json()
    expect(list).toMatchObject({ wired: ['researcher'] })
    expect(JSON.stringify(list)).not.toContain('researcher-key')
  })

  it('gets chat for it straight at its own webhook, with its own key', async () => {
    const spy = grokCalls().mockResolvedValue(new Response(null, { status: 200 }))
    await call('/hooks', 'PUT', { bot: 'researcher', url: 'https://grok.test/researcher', key: 'researcher-key' }, 'bot')
    const msg = (await (await call('/chat', 'POST', { bot: 'researcher', text: 'Өрсөлдөгч?' })).json()) as ChatMessage
    expect(msg.state).toBe('sent')
    const [url, init] = spy.mock.calls[0]
    expect(String(url)).toBe('https://grok.test/researcher')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer researcher-key')
    expect(JSON.parse(String(init?.body))).toMatchObject({ type: 'chat', to: 'researcher', messageId: msg.id })
  })

  it("still sends chat for a bot without its own webhook to the Lead's", async () => {
    const spy = grokCalls().mockResolvedValue(new Response(null, { status: 200 }))
    await call('/chat', 'POST', { bot: 'analyst', text: 'ROAS?' })
    expect(String(spy.mock.calls[0][0])).toBe('https://grok.test/hook')
  })

  it('tells the Lead which bots are fully connected (reported, Grok id, inbox), never with a url or key', async () => {
    await call('/report', 'POST', { bot: 'creative', kind: 'checkin' }, 'bot')
    await call('/grok-links', 'PUT', { bot: 'creative', link: 'c0ffee01' }, 'bot')
    await call('/hooks', 'PUT', { bot: 'creative', url: 'https://grok.test/creative-inbox', key: 'creative-key' }, 'bot')
    await call('/hooks', 'PUT', { bot: 'analyst', url: 'https://grok.test/analyst-inbox', key: 'analyst-key' }, 'bot')
    try {
      const res = await call('/hooks', 'GET', undefined, 'bot')
      expect(res.status).toBe(200)
      const body = (await res.json()) as { wired: string[]; connected: string[] }
      expect(body.wired).toEqual(expect.arrayContaining(['creative', 'analyst']))
      expect(body.connected).toContain('creative')
      expect(body.connected).not.toContain('analyst') // an inbox but no Grok id is not connected
      for (const s of ['creative-inbox', 'creative-key', 'analyst-inbox', 'analyst-key']) expect(JSON.stringify(body)).not.toContain(s)
    } finally {
      await runInDurableObject(stub(), (o: Office) => void o.ctx.storage.sql.exec("DELETE FROM kv WHERE key IN ('hook:creative', 'hook:analyst', 'grok:creative')"))
    }
  })

  it.each([
    ['a non-https url', { bot: 'coach', url: 'http://grok.test/x', key: 'k' }],
    ['an unknown bot', { bot: 'mom', url: 'https://grok.test/x', key: 'k' }],
    ['an empty key', { bot: 'coach', url: 'https://grok.test/x', key: '' }],
  ])('refuses %s', async (_name, body) => {
    expect((await call('/hooks', 'PUT', body, 'bot')).status).toBe(400)
  })

  it('refuses a registration with no key or cookie', async () => {
    const res = await exports.default.fetch('https://office.test/api/hooks', { method: 'PUT', body: JSON.stringify({ bot: 'coach', url: 'https://x.test', key: 'k' }) })
    expect(res.status).toBe(401)
  })

  it('shows on the bot as inbox: true, live and in the snapshot, never with its url or key', async () => {
    const res = await stub().fetch('https://office/live', { headers: { upgrade: 'websocket' } })
    const ws = res.webSocket!
    ws.accept()
    const got: string[] = []
    ws.addEventListener('message', (e) => void got.push(e.data as string))
    await call('/hooks', 'PUT', { bot: 'coach', url: 'https://grok.test/coach-inbox', key: 'coach-secret-key' }, 'bot')
    const bot = () => got.map((d) => JSON.parse(d) as LiveEvent).find((e) => e.type === 'bot')
    const end = Date.now() + 2000
    while (!bot() && Date.now() < end) await new Promise((r) => setTimeout(r, 10))
    ws.close()
    expect(bot()).toMatchObject({ bot: { id: 'coach', inbox: true } })
    const snapshot = await runInDurableObject(stub(), (o: Office) => o.snapshot())
    expect(snapshot.bots.find((b) => b.id === 'coach')?.inbox).toBe(true)
    for (const sent of [JSON.stringify(snapshot), ...got]) {
      expect(sent).not.toContain('coach-inbox')
      expect(sent).not.toContain('coach-secret-key')
    }
  })

  it("counts the Lead's webhook secret as the Lead's inbox, and as no other bot's", async () => {
    const bots = async () => (await runInDurableObject(stub(), (o: Office) => o.snapshot())).bots
    expect((await bots()).find((b) => b.id === 'lead')?.inbox).toBe(true)
    expect((await bots()).find((b) => b.id === 'analyst')?.inbox).toBe(false)
    // an office set up after 5 Dec has no secret: its Lead needs its own hook like everyone else
    const secrets = (o: Office) => (o as unknown as { env: { GROK_WEBHOOK_URL?: string } }).env
    const url = await runInDurableObject(stub(), (o: Office) => {
      const v = secrets(o).GROK_WEBHOOK_URL
      delete secrets(o).GROK_WEBHOOK_URL
      return v
    })
    try {
      expect((await bots()).find((b) => b.id === 'lead')?.inbox).toBe(false)
    } finally {
      await runInDurableObject(stub(), (o: Office) => void (secrets(o).GROK_WEBHOOK_URL = url))
    }
  })
})

describe("a bot's Grok link", () => {
  const grokId = async (bot: string) => (await runInDurableObject(stub(), (o: Office) => o.snapshot())).bots.find((b) => b.id === bot)?.grokId

  it("stores the id from the bot's Grok share link and shows it on the bot", async () => {
    const res = await call('/grok-links', 'PUT', { bot: 'offer', link: 'https://x.ai/bot/agent/2ad8d2db-0f1e' }, 'bot')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ linked: ['offer'] })
    expect(await grokId('offer')).toBe('2ad8d2db-0f1e')
  })

  it('takes a bare id or a grokbot:// link, from the member too', async () => {
    await call('/grok-links', 'PUT', { bot: 'lead', link: ' a3305028-2a09 ' })
    await call('/grok-links', 'PUT', { bot: 'coach', link: 'grokbot://app/v1/prompt?id=c01d69c1&text=hi' })
    expect(await grokId('lead')).toBe('a3305028-2a09')
    expect(await grokId('coach')).toBe('c01d69c1')
  })

  it('keeps the Grok id on the bot when it reports, so the open office does not lose it', async () => {
    await call('/grok-links', 'PUT', { bot: 'media', link: 'e0c02d92' }, 'bot')
    const res = await stub().fetch('https://office/live', { headers: { upgrade: 'websocket' } })
    const ws = res.webSocket!
    ws.accept()
    const got: LiveEvent[] = []
    ws.addEventListener('message', (e) => {
      got.push(JSON.parse(e.data as string))
    })
    await exports.default.fetch('https://office.test/api/report', {
      method: 'POST',
      headers: { authorization: 'Bearer test-bot-key', 'content-type': 'application/json' },
      body: JSON.stringify({ bot: 'media', kind: 'start', task: 't-grok', title: 'Зар' }),
    })
    const end = Date.now() + 2000
    while (!got.some((e) => e.type === 'bot') && Date.now() < end) await new Promise((r) => setTimeout(r, 10))
    expect(got.find((e) => e.type === 'bot')).toMatchObject({ bot: { id: 'media', grokId: 'e0c02d92' } })
    ws.close()
  })

  it.each([
    ['an unknown bot', { bot: 'mom', link: 'abc' }],
    ['a link from another site', { bot: 'coach', link: 'https://evil.test/bot/agent/abc' }],
    ['an id with spaces', { bot: 'coach', link: 'not an id' }],
    ['no link', { bot: 'coach' }],
  ])('refuses %s', async (_name, body) => {
    expect((await call('/grok-links', 'PUT', body, 'bot')).status).toBe(400)
  })

  it('refuses a link with no key or cookie', async () => {
    const res = await exports.default.fetch('https://office.test/api/grok-links', { method: 'PUT', body: JSON.stringify({ bot: 'coach', link: 'abc' }) })
    expect(res.status).toBe(401)
  })
})

describe('business card and onboarding', () => {
  // earlier suites let bots report in; here only the Lead is inside, so a card update must not bring anyone in
  beforeEach(() => runInDurableObject(stub(), (o: Office) => void o.ctx.storage.sql.exec("UPDATE bots SET arrived = 0 WHERE id != 'lead'")))
  it('sends the onboarding request to the Lead and moves to asking', async () => {
    const spy = grokCalls().mockResolvedValue(new Response(null, { status: 200 }))
    expect((await call('/onboarding/start', 'POST', {})).status).toBe(200)
    expect(JSON.parse(String(spy.mock.calls[0][1]?.body))).toEqual({ type: 'onboarding', officeUrl: 'https://office.test' })
    expect((await runInDurableObject(stub(), (o: Office) => o.snapshot())).onboarding).toBe('asking')
  })

  it("sends onboarding to the Lead's own inbox when it has one, else to the webhook secret", async () => {
    const spy = grokCalls().mockResolvedValue(new Response(null, { status: 200 }))
    await call('/onboarding/start', 'POST', {})
    expect(String(spy.mock.calls.at(-1)![0])).toBe('https://grok.test/hook')
    await call('/hooks', 'PUT', { bot: 'lead', url: 'https://grok.test/lead-inbox', key: 'lead-key' }, 'bot')
    try {
      await call('/onboarding/start', 'POST', {})
      const [url, init] = spy.mock.calls.at(-1)!
      expect(String(url)).toBe('https://grok.test/lead-inbox')
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer lead-key')
      expect(JSON.parse(String(init?.body))).toEqual({ type: 'onboarding', officeUrl: 'https://office.test' })
    } finally {
      await runInDurableObject(stub(), (o: Office) => void o.ctx.storage.sql.exec("DELETE FROM kv WHERE key = 'hook:lead'"))
    }
  })

  it('records facts from the Lead with source lead and does not walk the Researcher in (arrival is by reporting)', async () => {
    expect((await call('/card', 'PUT', { facts: { sell: 'Арьсан цүнх', channel: 'FB/IG', country: 'Монгол' } }, 'bot')).status).toBe(200)
    const { snapshot, source } = await runInDurableObject(stub(), (o: Office) => ({
      snapshot: o.snapshot(),
      source: o.ctx.storage.sql.exec("SELECT source FROM card WHERE key = 'sell'").one().source,
    }))
    expect(source).toBe('lead')
    expect(snapshot.bots.find((b) => b.id === 'researcher')?.arrived).toBe(false)
  })

  it('sets tier T2 from 10,000 USD revenue', async () => {
    const res = await call('/card', 'PUT', { facts: { revenueUsd: 10_000 } })
    expect(await res.json()).toMatchObject({ tier: 'T2' })
    expect(await (await call('/card', 'GET', undefined)).json()).toMatchObject({ card: { revenueUsd: 10_000 }, tier: 'T2' })
  })

  it('rejects a revenue that is not a number', async () => {
    expect((await call('/card', 'PUT', { facts: { revenueUsd: 'many' } })).status).toBe(400)
  })

  it('finishes onboarding when every step is filled', async () => {
    await call('/card', 'PUT', { facts: { adSpendUsd: 500, problem: 'Зар үнэтэй', goal: 'Сард 20 захиалга', customer: '25-35 насны ээжүүд' } })
    const s = await runInDurableObject(stub(), (o: Office) => o.snapshot())
    expect(s.onboarding).toBe('done')
    expect(s.bots.filter((b) => b.arrived).map((b) => b.id)).toEqual(['lead'])
  })
})
