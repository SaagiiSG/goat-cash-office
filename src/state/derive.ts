import { BUILT_IN, teamKey } from '@shared/bots'
import type { BotId, BotState, BotStatus, CustomerProfile, Snapshot } from '@shared/protocol'
import { mn } from '@/i18n/mn'

export const STALE_MS = 600_000

export function displayStatus(b: BotState, now: number): BotStatus | 'stale' {
  return b.status === 'working' && now - b.updatedAt > STALE_MS ? 'stale' : b.status
}

export function counts(s: Snapshot, now: number): { working: number; waiting: number; idle: number } {
  const c = { working: 0, waiting: 0, idle: 0 }
  for (const b of s.bots) {
    const d = displayStatus(b, now)
    if (d === 'working' || d === 'stale') c.working++
    else if (d === 'waiting') c.waiting++
    else if (d === 'idle') c.idle++
  }
  return c
}

export interface Team {
  key: string
  name: string
  bots: BotState[]
}

/** Built-in teams first, in built-in order; then new teams in the order the snapshot first shows them. */
export function teamsOf(bots: BotState[]): Team[] {
  const teams = new Map<string, Team>()
  for (const b of bots) {
    const key = teamKey(b.team)
    const t = teams.get(key) ?? { key, name: b.team.trim(), bots: [] }
    t.bots.push(b)
    teams.set(key, t)
  }
  const rank = (t: Team) => {
    const i = BUILT_IN.findIndex((b) => teamKey(b.team) === t.key)
    return i === -1 ? BUILT_IN.length : i
  }
  return [...teams.values()].sort((a, b) => rank(a) - rank(b)) // stable, so new teams keep snapshot order
}

/** The GOAT roles still in the office; one is connected once it has reported itself and the office holds its Grok id and its inbox. */
export function connectRoles(s: Snapshot): { id: BotId; connected: boolean }[] {
  return BUILT_IN.flatMap(({ id }) => {
    const b = s.bots.find((x) => x.id === id)
    return b ? [{ id, connected: b.reported && !!b.grokId && !!b.inbox }] : []
  })
}

/** The Grok id whose chat opens when the member talks to `b` (the team means the Lead): only a bot without an office inbox has one. */
export function talkInGrok(s: Snapshot, b: BotId | 'team'): string | undefined {
  const bot = s.bots.find((x) => x.id === (b === 'team' ? 'lead' : b))
  return bot?.inbox ? undefined : bot?.grokId
}

/** At most this many customers live in the hall: the main one and 5 others (the office refuses more, worker/office.ts). */
export const MAX_CUSTOMERS = 6

/** A customer in the hall: a bot's profile, or, before any main profile, the card's customer (id 'main', no author). */
export type HallCustomer = Omit<CustomerProfile, 'main' | 'by' | 'updatedAt'> & { main: boolean; by?: BotId; updatedAt?: number }

/** The customers in the hall, main first. Never made up: profiles come from the bots, the card-only main from the member. */
export function hallCustomers(s: Snapshot): HallCustomer[] {
  const main = s.customers.find((c) => c.main)
  const rest = s.customers.filter((c) => c !== main).map((c) => ({ ...c, main: false }))
  // a bot's profile that took the id 'main' keeps it, and the card waits
  const card = !main && s.card.customer && !s.customers.some((c) => c.id === 'main') ? [{ id: 'main', name: mn.customerTag, main: true, who: s.card.customer }] : []
  return [...(main ? [{ ...main, main: true }] : card), ...rest].slice(0, MAX_CUSTOMERS)
}
