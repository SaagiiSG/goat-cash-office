import { env, exports } from 'cloudflare:workers'
import { runInDurableObject } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import type { LiveEvent, ReportIn, Snapshot } from '@shared/protocol'
import { validateReport, type Office } from '../../worker/office'
import { migrate } from '../../worker/schema'
import '../../worker/index'

const stub = () => env.OFFICE.get(env.OFFICE.idFromName('office'))
const snapshot = () => runInDurableObject(stub(), (o: Office) => o.snapshot())
const report = (body: unknown) =>
  exports.default.fetch('https://office.test/api/report', {
    method: 'POST',
    headers: { authorization: 'Bearer test-bot-key', 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

async function waitFor(check: () => boolean, ms = 2000) {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 10))
  }
}

describe('a fresh office', () => {
  it('starts in onboarding with tier T1 and only the Lead arrived', async () => {
    const s: Snapshot = await snapshot()
    expect(s.onboarding).toBe('new')
    expect(s.tier).toBe('T1')
    expect(s.bots).toHaveLength(7)
    expect(s.bots.filter((b) => b.arrived).map((b) => b.id)).toEqual(['lead'])
    expect(s.bots.every((b) => b.status === 'idle')).toBe(true)
  })
})

describe('reports', () => {
  it('turns start then done into a finished task with result and handoff, and the bot goes idle', async () => {
    expect((await report({ bot: 'researcher', kind: 'start', task: 't-1', title: '5 бүтээгдэхүүн шалгах' })).status).toBe(204)
    let s = await snapshot()
    expect(s.bots.find((b) => b.id === 'researcher')?.status).toBe('working')
    expect((await report({ bot: 'researcher', kind: 'done', task: 't-1', result: '# Дүн', handoffTo: 'creative' })).status).toBe(204)
    s = await snapshot()
    const task = s.tasks.find((t) => t.id === 't-1')
    expect(task).toMatchObject({ status: 'done', result: '# Дүн', handoffTo: 'creative', title: '5 бүтээгдэхүүн шалгах' })
    expect(s.bots.find((b) => b.id === 'researcher')?.status).toBe('idle')
  })

  it('labels a done with no text by its task title in the feed and on the bot', async () => {
    await report({ bot: 'lead', kind: 'start', task: 't-label', title: 'Удирдагч оффист холбогдлоо' })
    await report({ bot: 'lead', kind: 'done', task: 't-label', result: 'ok' })
    const s = await snapshot()
    expect(s.feed.at(-1)).toMatchObject({ bot: 'lead', kind: 'done', text: 'Удирдагч оффист холбогдлоо' })
    expect(s.bots.find((b) => b.id === 'lead')?.lastText).toBe('Удирдагч оффист холбогдлоо')
  })

  it('brings a bot into the office when it reports, and a card update does not send it back out', async () => {
    expect((await snapshot()).bots.find((b) => b.id === 'analyst')?.arrived).toBe(false)
    await report({ bot: 'analyst', kind: 'start', task: 't-arrive', title: 'ROAS шалгах' })
    expect((await snapshot()).bots.find((b) => b.id === 'analyst')?.arrived).toBe(true)
    await exports.default.fetch('https://office.test/api/card', {
      method: 'PUT',
      headers: { authorization: 'Bearer test-bot-key', 'content-type': 'application/json' },
      body: JSON.stringify({ facts: { sell: 'Арьсан цүнх' } }),
    })
    const s = await snapshot()
    expect(s.bots.find((b) => b.id === 'analyst')?.arrived).toBe(true)
    expect(s.onboarding).not.toBe('done')
  })

  it('creates the task when done arrives without a start', async () => {
    await report({ bot: 'offer', kind: 'done', task: 't-2', text: 'Bundle бэлэн', result: 'A, B, C' })
    const task = (await snapshot()).tasks.find((t) => t.id === 't-2')
    expect(task).toMatchObject({ status: 'done', bot: 'offer', result: 'A, B, C' })
  })

  it('ignores the same done sent twice', async () => {
    const before = (await snapshot()).feed.length
    await report({ bot: 'coach', kind: 'done', task: 't-3', text: 'Төлөвлөгөө', result: 'x' })
    await report({ bot: 'coach', kind: 'done', task: 't-3', text: 'Төлөвлөгөө', result: 'x' })
    expect((await snapshot()).feed.length).toBe(before + 1)
  })

  it('records a waiting question on the task and the bot', async () => {
    await report({ bot: 'offer', kind: 'waiting', task: 't-4', text: 'Үнийг өөрчлөх үү?', question: { id: 'q-1', options: ['A', 'B'] } })
    const s = await snapshot()
    expect(s.tasks.find((t) => t.id === 't-4')?.question).toEqual({ id: 'q-1', text: 'Үнийг өөрчлөх үү?', options: ['A', 'B'] })
    expect(s.bots.find((b) => b.id === 'offer')?.status).toBe('waiting')
  })

  it('appends a reply even when it answers an unknown message', async () => {
    await report({ bot: 'researcher', kind: 'reply', replyTo: 'm-unknown', text: 'Сайн байна уу' })
    const msg = (await snapshot()).messages.find((m) => m.replyTo === 'm-unknown')
    expect(msg).toMatchObject({ from: 'researcher', bot: 'researcher', text: 'Сайн байна уу' })
  })

  it.each([
    ['unknown bot', { bot: 'customer', kind: 'start' }],
    ['unknown kind', { bot: 'lead', kind: 'dance' }],
    ['text over 2,000 chars', { bot: 'lead', kind: 'step', text: 'а'.repeat(2001) }],
    ['result over 50,000 chars', { bot: 'lead', kind: 'done', result: 'а'.repeat(50_001) }],
    ['handoff to a non-bot', { bot: 'lead', kind: 'done', handoffTo: 'mom' }],
    ['body that is not JSON', 'not json'],
  ])('rejects %s with 400', async (_name, body) => {
    expect((await report(body)).status).toBe(400)
  })
})

describe('validateReport', () => {
  it('accepts a minimal report and drops unknown fields', () => {
    const r = validateReport({ bot: 'lead', kind: 'idle', extra: 1 })
    expect(r).toEqual({ ok: true, report: { bot: 'lead', kind: 'idle' } satisfies ReportIn })
  })
})

describe('live push', () => {
  it('sends a snapshot first, then a task event after a report', async () => {
    const res = await stub().fetch('https://office/live', { headers: { upgrade: 'websocket' } })
    expect(res.status).toBe(101)
    const ws = res.webSocket!
    ws.accept()
    const got: LiveEvent[] = []
    ws.addEventListener('message', (e) => got.push(JSON.parse(e.data as string)))
    await waitFor(() => got.length > 0)
    expect(got[0].type).toBe('snapshot')
    await report({ bot: 'creative', kind: 'start', task: 't-ws', title: '3 hook' })
    await waitFor(() => got.some((e) => e.type === 'task' && e.task.id === 't-ws'))
    expect(got.some((e) => e.type === 'feed')).toBe(true)
    ws.close()
  })
})

describe('snapshot caps', () => {
  it('keeps only the newest 200 feed items after 1,000 reports', async () => {
    const s = await runInDurableObject(stub(), (o: Office) => {
      for (let i = 0; i < 1000; i++) o.ingest({ bot: 'media', kind: 'step', task: 't-cap', text: `алхам ${i}` })
      return o.snapshot()
    })
    expect(s.feed).toHaveLength(200)
    expect(s.feed.at(-1)?.text).toBe('алхам 999')
  })
})

describe('upgrading an office from version 1', () => {
  it('brings in every bot that already reported before the upgrade', async () => {
    const arrived = await runInDurableObject(stub(), (o: Office) => {
      const sql = o.ctx.storage.sql
      sql.exec('UPDATE bots SET arrived = 0 WHERE id IN (?, ?)', 'media', 'coach')
      sql.exec('DELETE FROM feed WHERE bot = ?', 'coach')
      sql.exec("INSERT INTO feed (at, bot, kind, text) VALUES (1, 'media', 'done', 'x')")
      sql.exec('UPDATE schema_version SET v = 1')
      migrate(sql)
      return Object.fromEntries(sql.exec<{ id: string; arrived: number }>('SELECT id, arrived FROM bots').toArray().map((r) => [r.id, r.arrived]))
    })
    expect(arrived.media).toBe(1)
    expect(arrived.coach).toBe(0)
  })
})
