import { DurableObject } from 'cloudflare:workers'
import { BUILT_IN, DEFAULT_TEAM, MAX_BOTS, isBuiltIn, isValidBotId } from '@shared/bots'
import { ONBOARDING_STEPS, arrivedBots } from '@shared/onboarding'
import type { BotId, BotState, Card, ChatMessage, CustomerProfile, FeedItem, LiveEvent, ReportIn, ReportKind, Snapshot, Task } from '@shared/protocol'
import { tierFromRevenue } from '@shared/tier'
import { OFFICE_VERSION } from '@shared/version'
import { safeEqual, signSession } from './auth'
import type { Env } from './env'
import { sendToLead, type Hook } from './grok'
import { migrate } from './schema'

const LOGIN_WINDOW_MS = 60_000
const LOGIN_MAX_FAILS = 5
const KEEP_MS = 90 * 24 * 60 * 60 * 1000
const PRUNE_EVERY_MS = 60 * 60 * 1000
const KINDS = new Set<ReportKind>(['start', 'step', 'waiting', 'error', 'done', 'reply', 'idle', 'checkin'])
const LIMITS = { text: 2000, title: 300, step: 40, result: 50_000, id: 100, options: 6, fact: 500, name: 40, team: 30, role: 120, with: 6 }
const MAX_CUSTOMERS = 6
const CUSTOMER_TEXT = ['who', 'wants', 'blocks', 'where', 'hook'] as const
const TEXT_FACTS = ['sell', 'channel', 'country', 'problem', 'goal', 'customer'] as const
const NUMBER_FACTS = ['revenueUsd', 'adSpendUsd'] as const

// Grok's own rules (its deep-link builder): a bare bot id, the bot's share link, or a grokbot:// link with id.
const GROK_ID = /^[A-Za-z0-9_-]{1,128}$/
function grokIdFrom(link: unknown): string | null {
  if (typeof link !== 'string' || link.length > 500) return null
  const s = link.trim()
  if (GROK_ID.test(s)) return s
  let u: URL
  try {
    u = new URL(s)
  } catch {
    return null
  }
  let id: string | null | undefined = null
  if (u.protocol === 'grokbot:') id = u.searchParams.get('id')
  else if (u.protocol === 'https:' && (u.hostname === 'x.ai' || u.hostname === 'www.x.ai')) {
    const [a, b, c] = u.pathname.split('/').filter(Boolean)
    if (a === 'bot' && b === 'agent') id = c
  }
  return id && GROK_ID.test(id) ? id : null
}

type Validated = { ok: true; report: ReportIn } | { ok: false; error: string }

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max

export function validateReport(body: unknown): Validated {
  if (!body || typeof body !== 'object') return { ok: false, error: 'body must be a JSON object' }
  const b = body as Record<string, unknown>
  if (!isValidBotId(b.bot)) return { ok: false, error: 'unknown bot' }
  if (typeof b.kind !== 'string' || !KINDS.has(b.kind as ReportKind)) return { ok: false, error: 'unknown kind' }
  const r: ReportIn = { bot: b.bot, kind: b.kind as ReportKind }
  for (const [k, max] of [['task', LIMITS.id], ['title', LIMITS.title], ['text', LIMITS.text], ['step', LIMITS.step], ['replyTo', LIMITS.id], ['result', LIMITS.result]] as const) {
    if (b[k] === undefined) continue
    if (!str(b[k], max)) return { ok: false, error: `${k} must be a string of at most ${max} characters` }
    r[k] = b[k] as string
  }
  if (b.handoffTo !== undefined) {
    if (!isValidBotId(b.handoffTo)) return { ok: false, error: 'handoffTo must be a bot id' }
    r.handoffTo = b.handoffTo
  }
  for (const [k, max, min] of [['name', LIMITS.name, 1], ['team', LIMITS.team, 1], ['role', LIMITS.role, 0]] as const) {
    if (b[k] === undefined) continue
    const v = typeof b[k] === 'string' ? (b[k] as string).trim() : ''
    if (typeof b[k] !== 'string' || v.length < min || v.length > max) return { ok: false, error: `${k} must be a string of ${min === 0 ? 'up to' : `1 to`} ${max} characters` }
    r[k] = v
  }
  if (b.with !== undefined) {
    if (!Array.isArray(b.with) || b.with.length > LIMITS.with || !b.with.every((x) => str(x, LIMITS.id))) return { ok: false, error: `with must be up to ${LIMITS.with} bot ids` }
    r.with = b.with as string[]
  }
  if (b.question !== undefined) {
    const q = b.question as Record<string, unknown> | null
    const options = q?.options
    if (!q || !str(q.id, LIMITS.id)) return { ok: false, error: 'question.id must be a string' }
    if (options !== undefined && (!Array.isArray(options) || options.length > LIMITS.options || !options.every((o) => str(o, LIMITS.title))))
      return { ok: false, error: 'question.options must be up to 6 short strings' }
    r.question = options === undefined ? { id: q.id } : { id: q.id, options: options as string[] }
  }
  if (b.approveInGrok !== undefined) {
    if (typeof b.approveInGrok !== 'boolean') return { ok: false, error: 'approveInGrok must be true or false' }
    r.approveInGrok = b.approveInGrok
  }
  return { ok: true, report: r }
}

type Row = Record<string, SqlStorageValue>
const opt = <T>(v: SqlStorageValue): T | undefined => (v === null || v === undefined ? undefined : (v as T))

function toTask(r: Row): Task {
  const t: Task = {
    id: r.id as string, bot: r.bot as Task['bot'], title: r.title as string, status: r.status as Task['status'],
    startedAt: r.started_at as number, updatedAt: r.updated_at as number,
  }
  if (opt(r.step)) t.step = r.step as string
  if (opt(r.handoff_to)) t.handoffTo = r.handoff_to as Task['handoffTo']
  if (opt(r.result) !== undefined) t.result = r.result as string
  if (opt(r.with_json)) {
    const w = JSON.parse(r.with_json as string) as string[]
    if (w.length) t.with = w
  }
  if (opt(r.question_json)) t.question = JSON.parse(r.question_json as string)
  return t
}

/** Built-ins sort first, in their own order; the stable sort keeps newcomers in created_at, id order. */
const builtInRank = (id: string) => {
  const i = BUILT_IN.findIndex((b) => b.id === id)
  return i === -1 ? BUILT_IN.length : i
}

function toBot(r: Row): BotState {
  const b: BotState = {
    id: r.id as BotState['id'], name: (opt<string>(r.name) ?? r.id) as string, team: opt<string>(r.team) ?? DEFAULT_TEAM, builtIn: r.built_in === 1, status: r.status as BotState['status'], updatedAt: r.updated_at as number, arrived: r.arrived === 1, reported: opt(r.reported_at) !== undefined,
  }
  if (opt(r.role)) b.role = r.role as string
  if (opt(r.task_id)) b.taskId = r.task_id as string
  if (opt(r.last_text)) b.lastText = r.last_text as string
  return b
}

function toMessage(r: Row): ChatMessage {
  const m: ChatMessage = { id: r.id as string, bot: r.bot as ChatMessage['bot'], from: r.sender as ChatMessage['from'], text: r.text as string, at: r.at as number, state: r.state as ChatMessage['state'] }
  if (opt(r.reply_to)) m.replyTo = r.reply_to as string
  return m
}

function toFeed(r: Row): FeedItem {
  const f: FeedItem = { id: r.id as number, at: r.at as number, bot: r.bot as FeedItem['bot'], kind: r.kind as FeedItem['kind'], text: r.text as string }
  if (opt(r.handoff_to)) f.handoffTo = r.handoff_to as FeedItem['handoffTo']
  return f
}

export class Office extends DurableObject<Env> {
  private sql: SqlStorage
  leadTimeoutMs = 10_000

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    ctx.blockConcurrencyWhile(async () => {
      migrate(this.sql)
      this.seedBuiltIns()
    })
  }

  /** Add any built-in bot that is missing, except ones the member removed (their tombstone stays until they report again). */
  seedBuiltIns(): void {
    const now = Date.now()
    for (const b of BUILT_IN) {
      if (this.kv(`removed:${b.id}`)) continue
      this.sql.exec('INSERT OR IGNORE INTO bots (id, status, updated_at, arrived, name, team, built_in) VALUES (?, ?, ?, ?, ?, ?, 1)', b.id, 'idle', now, b.id === 'lead' ? 1 : 0, b.nameMn, b.team)
    }
  }

  private botIds(): string[] {
    return this.sql.exec<{ id: string }>('SELECT id FROM bots').toArray().map((r) => r.id)
  }

  private hasBot(id: string): boolean {
    return this.sql.exec('SELECT 1 FROM bots WHERE id = ?', id).toArray().length > 0
  }

  async fetch(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname
    if (path === '/login' && req.method === 'POST') return this.login(req)
    if (path === '/report' && req.method === 'POST') return this.handleReport(req)
    if (path === '/live') return this.live(req)
    if (path === '/card' && req.method === 'GET') return Response.json({ card: this.card(), tier: tierFromRevenue(this.card().revenueUsd) })
    if (path === '/card' && req.method === 'PUT') return this.putCard(req)
    if (path === '/customers' && req.method === 'GET') return Response.json({ customers: this.customers() })
    if (path === '/customers' && req.method === 'PUT') return this.putCustomers(req)
    if (path === '/chat' && req.method === 'POST') return this.chat(req)
    if (path === '/chat/retry' && req.method === 'POST') return this.retry(req)
    if (path === '/connect/start' && req.method === 'POST') return this.startConnect()
    if (path === '/onboarding/start' && req.method === 'POST') return this.startOnboarding(req)
    if (path === '/hooks' && req.method === 'GET') return this.hooksStatus()
    if (path === '/hooks' && req.method === 'PUT') return this.putHook(req)
    if (path === '/grok-links' && req.method === 'PUT') return this.putGrokLink(req)
    if (path.startsWith('/bots/') && req.method === 'DELETE') return this.removeBot(path.slice('/bots/'.length))
    return new Response(null, { status: 404 })
  }

  // ---------- reads ----------

  card(): Card {
    const card: Record<string, unknown> = {}
    for (const r of this.sql.exec('SELECT key, value FROM card')) card[r.key as string] = JSON.parse(r.value as string)
    return card as Card
  }

  private customers(): CustomerProfile[] {
    return JSON.parse(this.kv('customers') ?? '[]') as CustomerProfile[]
  }

  private kv(key: string): string | undefined {
    return this.sql.exec<{ value: string }>('SELECT value FROM kv WHERE key = ?', key).toArray()[0]?.value
  }

  private setKv(key: string, value: string): void {
    this.sql.exec('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value)
  }

  snapshot(): Snapshot {
    const card = this.card()
    return {
      version: OFFICE_VERSION,
      bots: this.sql.exec('SELECT * FROM bots ORDER BY created_at, id').toArray().map((r) => this.withLinks(toBot(r))).sort((a, b) => builtInRank(a.id) - builtInRank(b.id)),
      tasks: [
        ...this.sql.exec("SELECT * FROM tasks WHERE status != 'done' ORDER BY updated_at DESC").toArray(),
        ...this.sql.exec("SELECT * FROM tasks WHERE status = 'done' ORDER BY updated_at DESC LIMIT 100").toArray(),
      ].map(toTask),
      messages: this.sql.exec('SELECT * FROM (SELECT * FROM messages ORDER BY at DESC, rowid DESC LIMIT 300) ORDER BY at ASC').toArray().map(toMessage),
      feed: this.sql.exec('SELECT * FROM (SELECT * FROM feed ORDER BY id DESC LIMIT 200) ORDER BY id ASC').toArray().map(toFeed),
      card,
      tier: tierFromRevenue(card.revenueUsd),
      customers: this.customers(),
      onboarding: (this.kv('onboarding') as Snapshot['onboarding']) ?? 'new',
      ...(this.kv('connect_started_at') ? { connectStartedAt: Number(this.kv('connect_started_at')) } : {}),
    }
  }

  private task(id: string): Task | undefined {
    const r = this.sql.exec('SELECT * FROM tasks WHERE id = ?', id).toArray()[0]
    return r ? toTask(r) : undefined
  }

  private bot(id: string): BotState {
    return this.withLinks(toBot(this.sql.exec('SELECT * FROM bots WHERE id = ?', id).toArray()[0]))
  }

  private withLinks(b: BotState): BotState {
    const grokId = this.kv(`grok:${b.id}`)
    // Only whether office chat reaches the bot leaves the worker, never a hook's url or key.
    const inbox = !!this.kv(`hook:${b.id}`) || (b.id === 'lead' && !!this.env.GROK_WEBHOOK_URL)
    return { ...b, ...(grokId ? { grokId } : {}), inbox }
  }

  // ---------- writes ----------

  /** Bots pick their own task ids, so a teammate's id is already taken: B's report goes to `B:<task>`. Bot ids can't hold `:`. */
  private taskIdFor(r: ReportIn): string {
    if (!r.task) return `t-${crypto.randomUUID()}`
    const owner = this.task(r.task)?.bot
    return owner && owner !== r.bot ? `${r.bot}:${r.task}` : r.task
  }

  /** Apply one validated report. Returns the events to broadcast, or [] when it was a duplicate. */
  ingest(r: ReportIn, now = Date.now()): LiveEvent[] {
    const events: LiveEvent[] = []
    let text = r.text ?? r.title ?? ''

    if (!this.hasBot(r.bot)) {
      const base = BUILT_IN.find((b) => b.id === r.bot)
      this.sql.exec('INSERT INTO bots (id, status, updated_at, arrived, name, team, built_in, created_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?)', r.bot, 'idle', now, base?.nameMn ?? null, base?.team ?? null, base ? 1 : 0, now)
      this.sql.exec('DELETE FROM kv WHERE key = ?', `removed:${r.bot}`)
    }
    if (r.name !== undefined || r.team !== undefined || r.role !== undefined)
      this.sql.exec('UPDATE bots SET name = COALESCE(?, name), team = COALESCE(?, team), role = COALESCE(?, role) WHERE id = ?', r.name ?? null, r.team ?? null, r.role ?? null, r.bot)

    this.sql.exec('UPDATE bots SET reported_at = COALESCE(reported_at, ?) WHERE id = ?', now, r.bot)

    if (r.kind === 'checkin') {
      text = r.text ?? 'Оффист ирлээ' // only a feed line: what the bot is doing stays as it was
    } else if (r.kind === 'reply') {
      const msg: ChatMessage = { id: `m-${crypto.randomUUID()}`, bot: r.bot, from: r.bot, text, at: now, state: 'sent' }
      if (r.replyTo) msg.replyTo = r.replyTo
      this.sql.exec('INSERT INTO messages (id, bot, sender, text, at, reply_to, state) VALUES (?, ?, ?, ?, ?, ?, ?)', msg.id, msg.bot, msg.from, msg.text, msg.at, msg.replyTo ?? null, msg.state)
      events.push({ type: 'message', message: msg })
      if (r.replyTo) {
        const answered = this.sql.exec("UPDATE messages SET state = 'answered' WHERE id = ? AND sender = 'member' RETURNING *", r.replyTo).toArray()[0]
        if (answered) events.push({ type: 'message', message: toMessage(answered) })
      }
      this.sql.exec('UPDATE bots SET last_text = ?, updated_at = ? WHERE id = ?', text, now, r.bot)
    } else if (r.kind === 'idle') {
      this.sql.exec("UPDATE bots SET status = 'idle', updated_at = ? WHERE id = ?", now, r.bot)
    } else {
      const id = this.taskIdFor(r)
      const prev = this.task(id)
      if (r.kind === 'done' && prev?.status === 'done' && prev.result === r.result) return []
      const status: Task['status'] = r.kind === 'done' ? 'done' : r.kind === 'waiting' ? 'waiting' : r.kind === 'error' ? 'error' : 'active'
      const question =
        r.kind === 'waiting'
          ? JSON.stringify({ id: r.question?.id ?? `q-${crypto.randomUUID()}`, text, ...(r.question?.options ? { options: r.question.options } : {}), ...(r.approveInGrok ? { approveInGrok: true } : {}) })
          : null
      const withJson = r.with !== undefined && ['start', 'step', 'waiting'].includes(r.kind) ? JSON.stringify(r.with.filter((x) => x !== r.bot && this.hasBot(x))) : null
      const title = prev?.title ?? (r.title || r.text || 'Ажил')
      if (!text) text = title // a bare done/step still reads as its task in the feed and hover card
      this.sql.exec(
        `INSERT INTO tasks (id, bot, title, status, step, started_at, updated_at, handoff_to, result, question_json, with_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, step = COALESCE(excluded.step, tasks.step), updated_at = excluded.updated_at,
           handoff_to = COALESCE(excluded.handoff_to, tasks.handoff_to), result = COALESCE(excluded.result, tasks.result), question_json = excluded.question_json, with_json = COALESCE(excluded.with_json, tasks.with_json)`,
        id, r.bot, title, status, r.step ?? null, prev?.startedAt ?? now, now, r.handoffTo ?? null, r.result ?? null, question, withJson,
      )
      events.push({ type: 'task', task: this.task(id)! })
      const botStatus = r.kind === 'done' ? 'idle' : r.kind === 'waiting' ? 'waiting' : r.kind === 'error' ? 'error' : 'working'
      this.sql.exec('UPDATE bots SET status = ?, task_id = ?, last_text = ?, updated_at = ? WHERE id = ?', botStatus, r.kind === 'done' ? null : id, text || null, now, r.bot)
    }

    // A bot that reports is working, so it belongs at its desk even before onboarding brings it in.
    this.sql.exec('UPDATE bots SET arrived = 1 WHERE id = ? AND arrived = 0', r.bot)
    events.push({ type: 'bot', bot: this.bot(r.bot) })
    const feed = this.sql.exec('INSERT INTO feed (at, bot, kind, text, handoff_to) VALUES (?, ?, ?, ?, ?) RETURNING *', now, r.bot, r.kind, text, r.handoffTo ?? null).toArray()[0]
    events.push({ type: 'feed', item: toFeed(feed) })
    this.prune(now)
    return events
  }

  private prune(now: number): void {
    if (now - Number(this.kv('pruned_at') ?? 0) < PRUNE_EVERY_MS) return
    const cutoff = now - KEEP_MS
    this.sql.exec('DELETE FROM feed WHERE at < ?', cutoff)
    this.sql.exec("DELETE FROM tasks WHERE status = 'done' AND updated_at < ?", cutoff)
    this.sql.exec('DELETE FROM messages WHERE at < ?', cutoff)
    this.setKv('pruned_at', String(now))
  }

  broadcast(e: LiveEvent): void {
    const data = JSON.stringify(e)
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(data)
      } catch {
        // socket already closing; the client reconnects and gets a fresh snapshot
      }
    }
  }

  // ---------- routes ----------

  private async handleReport(req: Request): Promise<Response> {
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return Response.json({ error: 'body is not JSON' }, { status: 400 })
    }
    const v = validateReport(body)
    if (!v.ok) return Response.json({ error: v.error }, { status: 400 })
    // Like `with`: a handoff to a bot that isn't in the office is dropped, never the whole report.
    if (v.report.handoffTo && !this.hasBot(v.report.handoffTo)) delete v.report.handoffTo
    if (!this.hasBot(v.report.bot) && this.botIds().length >= MAX_BOTS) return Response.json({ error: `the office is full: at most ${MAX_BOTS} bots` }, { status: 409 })
    for (const e of this.ingest(v.report)) this.broadcast(e)
    return new Response(null, { status: 204 })
  }

  private live(req: Request): Response {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 })
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    server.send(JSON.stringify({ type: 'snapshot', snapshot: this.snapshot() } satisfies LiveEvent))
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(): Promise<void> {
    // The browser only listens; nothing to handle.
  }

  async webSocketClose(): Promise<void> {
    // compatibility_date >= 2026-04-07 auto-replies to close frames; calling close() with 1005 throws.
  }

  // ---------- business card + onboarding ----------

  private async putCard(req: Request): Promise<Response> {
    const body = (await req.json().catch(() => null)) as { facts?: Record<string, unknown> } | null
    const facts = body?.facts
    if (!facts || typeof facts !== 'object') return Response.json({ error: 'facts must be an object' }, { status: 400 })
    const clean: [string, string | number | null][] = []
    for (const [k, v] of Object.entries(facts)) {
      if ((TEXT_FACTS as readonly string[]).includes(k)) {
        if (typeof v !== 'string' || v.length > LIMITS.fact) return Response.json({ error: `${k} must be text up to ${LIMITS.fact} characters` }, { status: 400 })
        clean.push([k, v.trim() || null])
      } else if ((NUMBER_FACTS as readonly string[]).includes(k)) {
        if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return Response.json({ error: `${k} must be a number 0 or more` }, { status: 400 })
        clean.push([k, v])
      } else return Response.json({ error: `unknown fact ${k}` }, { status: 400 })
    }
    const source = req.headers.get('x-actor') === 'bot' ? 'lead' : 'member'
    for (const [k, v] of clean) {
      if (v === null) this.sql.exec('DELETE FROM card WHERE key = ?', k)
      else this.sql.exec('INSERT INTO card (key, value, source) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, source = excluded.source', k, JSON.stringify(v), source)
    }
    const card = this.card()
    const tier = tierFromRevenue(card.revenueUsd)
    this.broadcast({ type: 'card', card, tier })
    if (this.kv('onboarding') !== 'done' && arrivedBots(card).length === ONBOARDING_STEPS.length + 1) {
      this.setKv('onboarding', 'done')
      this.broadcast({ type: 'onboarding', state: 'done' })
    }
    return Response.json({ card, tier })
  }

  // ---------- customer profiles (bots write them; the office never makes one up) ----------

  private async putCustomers(req: Request): Promise<Response> {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
    const bad = (error: string) => Response.json({ error }, { status: 400 })
    if (!b || !isValidBotId(b.bot)) return bad('bot must be a bot id')
    if (!Array.isArray(b.customers)) return bad('customers must be a list')
    if (b.customers.length > MAX_CUSTOMERS) return bad(`at most ${MAX_CUSTOMERS} profiles: the main customer and 5 others`)
    const now = Date.now()
    const list: CustomerProfile[] = []
    for (const raw of b.customers as unknown[]) {
      const c = raw as Record<string, unknown> | null
      if (!c || typeof c !== 'object') return bad('each profile must be an object')
      if (typeof c.id !== 'string' || !c.id || c.id.length > 40) return bad('id must be 1 to 40 characters')
      if (list.some((x) => x.id === c.id)) return bad(`id ${c.id} is used twice`)
      if (typeof c.name !== 'string' || !c.name.trim()) return bad('name is required')
      const p: CustomerProfile = { id: c.id, name: c.name.trim().slice(0, 300), by: b.bot, updatedAt: now }
      if (c.main !== undefined && typeof c.main !== 'boolean') return bad('main must be true or false')
      if (c.main) p.main = true
      for (const k of CUSTOMER_TEXT) {
        if (c[k] === undefined) continue
        if (typeof c[k] !== 'string') return bad(`${k} must be text`)
        const v = (c[k] as string).trim().slice(0, 300)
        if (v) p[k] = v
      }
      list.push(p)
    }
    if (list.filter((p) => p.main).length > 1) return bad('only one profile can be main')
    this.setKv('customers', JSON.stringify(list))
    this.broadcast({ type: 'customers', customers: list })
    return Response.json({ customers: list })
  }

  private startConnect(): Response {
    const startedAt = Date.now()
    this.setKv('connect_started_at', String(startedAt))
    this.broadcast({ type: 'connect', startedAt })
    return Response.json({ startedAt })
  }

  private async startOnboarding(req: Request): Promise<Response> {
    if (this.kv('onboarding') !== 'done') {
      this.setKv('onboarding', 'asking')
      this.broadcast({ type: 'onboarding', state: 'asking' })
    }
    const sent = await sendToLead(this.env, { type: 'onboarding', officeUrl: req.headers.get('x-origin') ?? '' }, this.leadTimeoutMs, this.hook('lead'))
    return Response.json({ sent: sent.ok })
  }

  // ---------- chat ----------

  private async chat(req: Request): Promise<Response> {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!b || !(b.bot === 'team' || (isValidBotId(b.bot) && this.hasBot(b.bot)))) return Response.json({ error: 'bot must be a bot id or team' }, { status: 400 })
    if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > LIMITS.text) return Response.json({ error: `text must be 1 to ${LIMITS.text} characters` }, { status: 400 })
    if (b.replyTo !== undefined && !str(b.replyTo, LIMITS.id)) return Response.json({ error: 'replyTo must be a short string' }, { status: 400 })
    const msg: ChatMessage = { id: `m-${crypto.randomUUID()}`, bot: b.bot as ChatMessage['bot'], from: 'member', text: b.text.trim(), at: Date.now(), state: 'sent' }
    if (b.replyTo) msg.replyTo = b.replyTo as string
    this.sql.exec('INSERT INTO messages (id, bot, sender, text, at, reply_to, state) VALUES (?, ?, ?, ?, ?, ?, ?)', msg.id, msg.bot, msg.from, msg.text, msg.at, msg.replyTo ?? null, msg.state)
    return Response.json(await this.deliver(msg, req.headers.get('x-origin') ?? ''))
  }

  private async retry(req: Request): Promise<Response> {
    const b = (await req.json().catch(() => null)) as { id?: unknown } | null
    const row = typeof b?.id === 'string' ? this.sql.exec("SELECT * FROM messages WHERE id = ? AND sender = 'member'", b.id).toArray()[0] : undefined
    if (!row) return Response.json({ error: 'no such message' }, { status: 404 })
    const msg = toMessage(row)
    if (msg.state !== 'failed') return Response.json({ error: 'message was not failed' }, { status: 409 })
    return Response.json(await this.deliver(msg, req.headers.get('x-origin') ?? ''))
  }

  // ---------- per-bot inbox webhooks (the Lead can't hand off from inside its routine; spec §8) ----------

  private hook(bot: BotId): Hook | undefined {
    const v = this.kv(`hook:${bot}`)
    return v ? (JSON.parse(v) as Hook) : undefined
  }

  /** Ids only, for the Lead's connect run. `connected` is the connect panel's rule (connectRoles): reported, Grok id, inbox. */
  private hooksStatus(): Response {
    const bots = this.botIds().map((id) => this.bot(id))
    return Response.json({
      wired: bots.filter((b) => this.hook(b.id)).map((b) => b.id),
      connected: bots.filter((b) => b.reported && b.grokId && b.inbox).map((b) => b.id),
    })
  }

  private async putHook(req: Request): Promise<Response> {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!b || !isValidBotId(b.bot) || !this.hasBot(b.bot)) return Response.json({ error: 'bot must be a bot id' }, { status: 400 })
    if (typeof b.url !== 'string' || !b.url.startsWith('https://') || b.url.length > 500) return Response.json({ error: 'url must be an https URL' }, { status: 400 })
    if (!str(b.key, 300) || !b.key) return Response.json({ error: 'key must be 1 to 300 characters' }, { status: 400 })
    this.setKv(`hook:${b.bot}`, JSON.stringify({ url: b.url, key: b.key } satisfies Hook))
    this.broadcast({ type: 'bot', bot: this.bot(b.bot) }) // the open office starts talking through the inbox at once
    return Response.json({ wired: this.botIds().filter((id) => this.hook(id)) })
  }

  // ---------- each bot's Grok id, for the "approve in Grok" link ----------

  private async putGrokLink(req: Request): Promise<Response> {
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!b || !isValidBotId(b.bot) || !this.hasBot(b.bot)) return Response.json({ error: 'bot must be a bot id' }, { status: 400 })
    const id = grokIdFrom(b.link)
    if (!id) return Response.json({ error: "link must be the bot's Grok link (Share, then Copy link) or its id" }, { status: 400 })
    this.setKv(`grok:${b.bot}`, id)
    this.broadcast({ type: 'bot', bot: this.bot(b.bot) })
    return Response.json({ linked: this.botIds().filter((id) => this.kv(`grok:${id}`)) })
  }

  private removeBot(id: string): Response {
    if (id === 'lead' || !isValidBotId(id)) return Response.json({ error: 'that bot cannot be removed' }, { status: 400 })
    if (!this.sql.exec('DELETE FROM bots WHERE id = ? RETURNING id', id).toArray().length) return new Response(null, { status: 404 })
    if (isBuiltIn(id)) this.setKv(`removed:${id}`, '1')
    this.broadcast({ type: 'bot-removed', id })
    return new Response(null, { status: 204 })
  }

  private async deliver(msg: ChatMessage, officeUrl: string): Promise<ChatMessage> {
    const hook = this.hook(msg.bot === 'team' ? 'lead' : msg.bot)
    const sent = await sendToLead(this.env, { type: 'chat', messageId: msg.id, to: msg.bot, text: msg.text, ...(msg.replyTo ? { replyTo: msg.replyTo } : {}), officeUrl }, this.leadTimeoutMs, hook)
    const out: ChatMessage = { ...msg, state: sent.ok ? 'sent' : 'failed' }
    this.sql.exec('UPDATE messages SET state = ? WHERE id = ?', out.state, out.id)
    this.broadcast({ type: 'message', message: out })
    return out
  }

  private async login(req: Request): Promise<Response> {
    const key = `login-fails:${req.headers.get('x-ip') ?? 'unknown'}`
    const now = Date.now()
    const fails = ((await this.ctx.storage.get<number[]>(key)) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS)
    if (fails.length >= LOGIN_MAX_FAILS) return new Response(null, { status: 429 })
    const body = (await req.json().catch(() => ({}))) as { password?: unknown }
    if (typeof body.password === 'string' && (await safeEqual(body.password, this.env.OFFICE_PASSWORD))) {
      await this.ctx.storage.delete(key)
      return Response.json({ token: await signSession(this.env.SESSION_SECRET, now) })
    }
    await this.ctx.storage.put(key, [...fails, now])
    return new Response(null, { status: 401 })
  }
}
