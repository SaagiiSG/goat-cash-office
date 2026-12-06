import { env, exports } from 'cloudflare:workers'
import { runInDurableObject } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import type { LiveEvent, ReportIn, Snapshot } from '@shared/protocol'
import { signSession } from '../../worker/auth'
import { validateReport, type Office } from '../../worker/office'
import { MIGRATIONS, migrate } from '../../worker/schema'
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
    ['handoff to a non-bot', { bot: 'lead', kind: 'done', handoffTo: 'Mom!' }],
    ['body that is not JSON', 'not json'],
  ])('rejects %s with 400', async (_name, body) => {
    expect((await report(body)).status).toBe(400)
  })
})

describe('two bots on the same task id', () => {
  const start = async () => {
    await report({ bot: 'researcher', kind: 'start', task: 'shared', title: 'Нэг ажил', with: ['creative'] })
    await report({ bot: 'creative', kind: 'start', task: 'shared', title: 'Нэг ажил', with: ['researcher'] })
  }
  it('gives the second bot its own task, so both lists name each other', async () => {
    await start()
    const s = await snapshot()
    expect(s.tasks.filter((t) => t.id === 'shared' || t.id.endsWith(':shared'))).toHaveLength(2)
    expect(s.tasks.find((t) => t.id === 'shared')).toMatchObject({ bot: 'researcher', with: ['creative'] })
    expect(s.tasks.find((t) => t.id === 'creative:shared')).toMatchObject({ bot: 'creative', with: ['researcher'] })
    expect(s.bots.find((b) => b.id === 'creative')?.taskId).toBe('creative:shared')
  })
  it('keeps the second bot done off the first bot task', async () => {
    await start()
    await report({ bot: 'creative', kind: 'done', task: 'shared', result: 'B дүн' })
    const s = await snapshot()
    expect(s.tasks.find((t) => t.id === 'shared')).toMatchObject({ status: 'active' })
    expect(s.tasks.find((t) => t.id === 'shared')?.result).toBeUndefined()
    expect(s.tasks.find((t) => t.id === 'creative:shared')).toMatchObject({ status: 'done', result: 'B дүн' })
  })
  it('updates the same scoped task on the second bot next report', async () => {
    await start()
    await report({ bot: 'creative', kind: 'step', task: 'shared', step: 'алхам 2' })
    const s = await snapshot()
    expect(s.tasks.filter((t) => t.id.endsWith(':shared'))).toHaveLength(1)
    expect(s.tasks.find((t) => t.id === 'creative:shared')?.step).toBe('алхам 2')
    expect(s.tasks.find((t) => t.id === 'shared')?.bot).toBe('researcher')
  })
  it('updates the scoped task when the second bot reports its scoped id, without scoping it again', async () => {
    await start()
    await report({ bot: 'creative', kind: 'done', task: 'creative:shared', result: 'B дүн' })
    const s = await snapshot()
    expect(s.tasks.find((t) => t.id === 'creative:shared')).toMatchObject({ bot: 'creative', status: 'done', result: 'B дүн' })
    expect(s.tasks.some((t) => t.id === 'creative:creative:shared')).toBe(false)
    expect(s.tasks.filter((t) => t.id.endsWith(':shared'))).toHaveLength(1)
  })
})

describe('a handoff to a bot that is not in the office', () => {
  it('keeps the report and drops the handoff', async () => {
    expect((await report({ bot: 'lead', kind: 'done', task: 't-h', title: 'x', result: 'ok', handoffTo: 'nobody' })).status).toBe(204)
    const s = await snapshot()
    const t = s.tasks.find((x) => x.id === 't-h')
    expect(t?.status).toBe('done')
    expect(t?.handoffTo).toBeUndefined()
    expect(s.feed.at(-1)?.handoffTo).toBeUndefined()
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

/** Puts the database back in the shape version 2 shipped: no v3 columns, schema_version 2. */
function toV2Shape(sql: SqlStorage) {
  for (const col of ['name', 'team', 'role', 'built_in', 'created_at']) sql.exec(`ALTER TABLE bots DROP COLUMN ${col}`)
  sql.exec('ALTER TABLE bots DROP COLUMN reported_at')
  sql.exec('ALTER TABLE tasks DROP COLUMN with_json')
  sql.exec('UPDATE schema_version SET v = 2')
}

describe('upgrading an office from version 1', () => {
  it('brings in every bot that already reported before the upgrade', async () => {
    const arrived = await runInDurableObject(stub(), (o: Office) => {
      const sql = o.ctx.storage.sql
      sql.exec('UPDATE bots SET arrived = 0 WHERE id IN (?, ?)', 'media', 'coach')
      sql.exec('DELETE FROM feed WHERE bot = ?', 'coach')
      sql.exec("INSERT INTO feed (at, bot, kind, text) VALUES (1, 'media', 'done', 'x')")
      toV2Shape(sql)
      sql.exec('UPDATE schema_version SET v = 1')
      migrate(sql)
      return Object.fromEntries(sql.exec<{ id: string; arrived: number }>('SELECT id, arrived FROM bots').toArray().map((r) => [r.id, r.arrived]))
    })
    expect(arrived.media).toBe(1)
    expect(arrived.coach).toBe(0)
  })
})

const remove = async (id: string, as: 'member' | 'bot' = 'member') =>
  exports.default.fetch(`https://office.test/api/bots/${id}`, {
    method: 'DELETE',
    headers: as === 'member' ? { cookie: `office_session=${await signSession('test-session-secret', Date.now())}` } : { authorization: 'Bearer test-bot-key' },
  })
// The office keeps state across tests in this file, so these suites start from the 7 built-ins and nothing else.
const freshBots = () =>
  runInDurableObject(stub(), (o: Office) => {
    const sql = o.ctx.storage.sql
    for (const t of ['bots', 'tasks', 'feed', 'messages']) sql.exec(`DELETE FROM ${t}`)
    sql.exec("DELETE FROM kv WHERE key LIKE 'removed:%'")
    o.seedBuiltIns()
  })
const bot = async (id: string) => (await snapshot()).bots.find((b) => b.id === id)

describe('bots join by reporting', () => {
  beforeEach(freshBots)
  it('registers an unknown bot with its name and team, arrived and working', async () => {
    expect((await report({ bot: 'sales', kind: 'start', title: 'Лийд', name: 'Борлуулагч', team: 'Борлуулалт' })).status).toBe(204)
    expect(await bot('sales')).toMatchObject({ id: 'sales', name: 'Борлуулагч', team: 'Борлуулалт', builtIn: false, arrived: true, status: 'working' })
  })

  it('defaults name to the id and team to Бусад, and a later report moves the team', async () => {
    await report({ bot: 'sales', kind: 'idle' })
    expect(await bot('sales')).toMatchObject({ name: 'sales', team: 'Бусад' })
    await report({ bot: 'sales', kind: 'idle', team: 'Борлуулалт', role: 'Лийд олно' })
    expect(await bot('sales')).toMatchObject({ name: 'sales', team: 'Борлуулалт', role: 'Лийд олно' })
  })

  it('lists built-ins first in their order, then newcomers by arrival', async () => {
    await runInDurableObject(stub(), (o: Office) => {
      o.ingest({ bot: 'zed', kind: 'idle' }, 1000)
      o.ingest({ bot: 'amy', kind: 'idle' }, 2000)
    })
    expect((await snapshot()).bots.map((b) => b.id)).toEqual(['lead', 'coach', 'researcher', 'offer', 'creative', 'media', 'analyst', 'zed', 'amy'])
  })

  it('refuses a 25th bot with 409 and changes nothing', async () => {
    for (let i = 0; i < 17; i++) expect((await report({ bot: `b${i}`, kind: 'idle' })).status).toBe(204)
    const before = await snapshot()
    expect(before.bots).toHaveLength(24)
    const res = await report({ bot: 'one-too-many', kind: 'start', title: 'x' })
    expect(res.status).toBe(409)
    expect(await snapshot()).toEqual(before)
    expect((await report({ bot: 'b3', kind: 'idle' })).status).toBe(204)
  })

  it('keeps only known bots, other than itself, in a task with list', async () => {
    await report({ bot: 'sales', kind: 'start', task: 't-w', title: 'x', with: ['researcher', 'nobody', 'sales'] })
    expect((await snapshot()).tasks.find((t) => t.id === 't-w')?.with).toEqual(['researcher'])
    await report({ bot: 'sales', kind: 'step', task: 't-w', with: ['coach', 'researcher'] })
    expect((await snapshot()).tasks.find((t) => t.id === 't-w')?.with).toEqual(['coach', 'researcher'])
    await report({ bot: 'sales', kind: 'done', task: 't-w', result: 'ok' })
    expect((await snapshot()).tasks.find((t) => t.id === 't-w')?.with).toEqual(['coach', 'researcher'])
  })

  it.each([
    ['bot Team', { bot: 'Team', kind: 'idle' }],
    ['bot customer', { bot: 'customer', kind: 'idle' }],
    ['with as a string', { bot: 'lead', kind: 'step', with: 'researcher' }],
    ['with of non-strings', { bot: 'lead', kind: 'step', with: [1] }],
    ['with of 7 ids', { bot: 'lead', kind: 'step', with: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }],
    ['empty name', { bot: 'sales', kind: 'idle', name: '' }],
    ['name of 41 chars', { bot: 'sales', kind: 'idle', name: 'а'.repeat(41) }],
    ['team of 31 chars', { bot: 'sales', kind: 'idle', team: 'а'.repeat(31) }],
    ['role of 121 chars', { bot: 'sales', kind: 'idle', role: 'а'.repeat(121) }],
  ])('rejects %s with 400 and changes nothing', async (_n, body) => {
    const before = await snapshot()
    expect((await report(body)).status).toBe(400)
    expect(await snapshot()).toEqual(before)
  })
})

describe('removing a bot', () => {
  beforeEach(freshBots)
  it('deletes it, tells the live clients, and keeps its history', async () => {
    await report({ bot: 'sales', kind: 'done', task: 't-r', title: 'x', result: 'ok' })
    const ws = (await stub().fetch('https://office/live', { headers: { upgrade: 'websocket' } })).webSocket!
    ws.accept()
    const got: LiveEvent[] = []
    ws.addEventListener('message', (e) => got.push(JSON.parse(e.data as string)))
    await waitFor(() => got.length > 0)
    expect((await remove('sales')).status).toBe(204)
    await waitFor(() => got.some((e) => e.type === 'bot-removed' && e.id === 'sales'))
    const s = await snapshot()
    expect(s.bots.map((b) => b.id)).not.toContain('sales')
    expect(s.tasks.some((t) => t.id === 't-r')).toBe(true)
    expect(s.feed.some((f) => f.bot === 'sales')).toBe(true)
    ws.close()
  })

  it('refuses the Lead, an unknown id and a bot key', async () => {
    expect((await remove('lead')).status).toBe(400)
    expect((await remove('ghost')).status).toBe(404)
    expect((await remove('Team')).status).toBe(400)
    expect((await remove('coach', 'bot')).status).toBe(401)
    expect(await bot('coach')).toBeDefined()
  })

  it('keeps a removed built-in gone across seeding, until it reports again', async () => {
    expect((await remove('coach')).status).toBe(204)
    await runInDurableObject(stub(), (o: Office) => o.seedBuiltIns())
    expect(await bot('coach')).toBeUndefined()
    await report({ bot: 'coach', kind: 'idle' })
    expect(await bot('coach')).toMatchObject({ name: 'Дасгалжуулагч', team: 'Стратеги', builtIn: true, arrived: true })
    await runInDurableObject(stub(), (o: Office) => o.seedBuiltIns())
    expect(await bot('coach')).toBeDefined()
  })
})

describe('upgrading an office from version 2', () => {
  beforeEach(freshBots)
  it('backfills built-in names and teams and keeps every other row', async () => {
    const out = await runInDurableObject(stub(), (o: Office) => {
      const sql = o.ctx.storage.sql
      sql.exec("INSERT INTO kv (key, value) VALUES ('hook:researcher', '{\"url\":\"https://x.test\",\"key\":\"k\"}'), ('grok:offer', 'abc')")
      sql.exec("INSERT INTO tasks (id, bot, title, status, started_at, updated_at) VALUES ('t-old', 'media', 'old', 'active', 1, 1)")
      toV2Shape(sql)
      migrate(sql)
      return {
        bots: sql.exec('SELECT id, name, team, built_in FROM bots').toArray(),
        kv: sql.exec('SELECT key FROM kv WHERE key IN (?, ?)', 'hook:researcher', 'grok:offer').toArray().length,
        tasks: sql.exec('SELECT id FROM tasks').toArray().map((r) => r.id),
      }
    })
    expect(out.bots).toHaveLength(7)
    expect(out.bots.every((r) => r.built_in === 1 && r.name && r.team)).toBe(true)
    expect(out.bots.find((r) => r.id === 'lead')).toMatchObject({ name: 'Удирдагч', team: 'Стратеги' })
    expect(out.bots.find((r) => r.id === 'media')).toMatchObject({ name: 'Зар байршуулагч', team: 'Зар' })
    expect(out.kv).toBe(2)
    expect(out.tasks).toEqual(['t-old'])
  })
})

describe('rolling back to older code', () => {
  beforeEach(freshBots)
  it('a v4 database whose version row says 2 migrates without throwing, keeps its data and ends at v4', async () => {
    const out = await runInDurableObject(stub(), (o: Office) => {
      const sql = o.ctx.storage.sql
      sql.exec("INSERT INTO tasks (id, bot, title, status, started_at, updated_at) VALUES ('t-keep', 'media', 'x', 'active', 1, 1)")
      sql.exec('UPDATE schema_version SET v = 2')
      migrate(sql)
      return { v: sql.exec('SELECT v FROM schema_version').one().v, tasks: sql.exec('SELECT id FROM tasks').toArray().map((r) => r.id) }
    })
    expect(out).toEqual({ v: MIGRATIONS.length, tasks: ['t-keep'] })
  })
})

describe('v4: the office knows which bots have reported', () => {
  beforeEach(freshBots)

  it('v4 backfills reported from feed rows and last_text', async () => {
    const reported = await runInDurableObject(stub(), (o: Office) => {
      const sql = o.ctx.storage.sql
      sql.exec("INSERT INTO feed (at, bot, kind, text) VALUES (1, 'coach', 'done', 'x')")
      sql.exec("UPDATE bots SET last_text = 'hi' WHERE id = 'media'")
      sql.exec('ALTER TABLE bots DROP COLUMN reported_at')
      sql.exec('UPDATE schema_version SET v = 3')
      migrate(sql)
      return Object.fromEntries(sql.exec<{ id: string; reported_at: number | null }>('SELECT id, reported_at FROM bots').toArray().map((r) => [r.id, r.reported_at !== null]))
    })
    expect(Object.keys(reported).filter((id) => reported[id]).sort()).toEqual(['coach', 'media'])
  })

  it.each(['start', 'step', 'waiting', 'error', 'done', 'reply', 'idle'])('every report kind sets reported: %s', async (kind) => {
    expect((await bot('offer'))?.reported).toBe(false)
    expect((await report({ bot: 'offer', kind, title: 'x', text: 'x' })).status).toBe(204)
    expect((await bot('offer'))?.reported).toBe(true)
  })

  it('checkin marks reported and arrived but leaves status and task alone', async () => {
    await report({ bot: 'coach', kind: 'start', task: 't1', title: 'ажил' })
    await runInDurableObject(stub(), (o: Office) => o.ctx.storage.sql.exec("UPDATE bots SET reported_at = NULL, arrived = 0 WHERE id = 'coach'"))
    expect((await report({ bot: 'coach', kind: 'checkin' })).status).toBe(204)
    const s = await snapshot()
    expect(s.bots.find((b) => b.id === 'coach')).toMatchObject({ status: 'working', taskId: 't1', reported: true, arrived: true, lastText: 'ажил' })
    const lines = s.feed.filter((f) => f.kind === 'checkin')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ bot: 'coach', text: 'Оффист ирлээ' })
  })

  it('checkin from an unknown valid id registers it, under the same cap and tombstone rules', async () => {
    expect((await report({ bot: 'newbie', kind: 'checkin', text: 'сайн уу' })).status).toBe(204)
    expect(await bot('newbie')).toMatchObject({ status: 'idle', reported: true, arrived: true })
    expect((await snapshot()).feed.at(-1)).toMatchObject({ kind: 'checkin', text: 'сайн уу' })
    for (let i = 0; i < 16; i++) await report({ bot: `b${i}`, kind: 'idle' })
    expect((await snapshot()).bots).toHaveLength(24)
    expect((await report({ bot: 'one-too-many', kind: 'checkin' })).status).toBe(409)
  })
})

describe('connect start', () => {
  const start = async (as: 'member' | 'bot' | 'anon') =>
    exports.default.fetch('https://office.test/api/connect/start', {
      method: 'POST',
      headers: as === 'member' ? { cookie: `office_session=${await signSession('test-session-secret', Date.now())}` } : as === 'bot' ? { authorization: 'Bearer test-bot-key' } : {},
    })

  it('is member-only and stored, broadcast, and replaced by a second call', async () => {
    expect((await start('bot')).status).toBe(401)
    expect((await start('anon')).status).toBe(401)
    const ws = (await stub().fetch('https://office/live', { headers: { upgrade: 'websocket' } })).webSocket!
    ws.accept()
    const got: LiveEvent[] = []
    ws.addEventListener('message', (e) => got.push(JSON.parse(e.data as string)))
    const first = (await (await start('member')).json()) as { startedAt: number }
    expect(typeof first.startedAt).toBe('number')
    expect((await snapshot()).connectStartedAt).toBe(first.startedAt)
    await waitFor(() => got.some((e) => e.type === 'connect'))
    expect(got.find((e) => e.type === 'connect')).toEqual({ type: 'connect', startedAt: first.startedAt })
    await new Promise((r) => setTimeout(r, 5))
    const second = (await (await start('member')).json()) as { startedAt: number }
    expect(second.startedAt).toBeGreaterThan(first.startedAt)
    expect((await snapshot()).connectStartedAt).toBe(second.startedAt)
    ws.close()
  })
})
