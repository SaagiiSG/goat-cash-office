import { BUILT_IN } from '@shared/bots'
import type { LiveEvent, Snapshot } from '@shared/protocol'
import { OFFICE_VERSION } from '@shared/version'

export const FEED_LIMIT = 200

export function emptySnapshot(): Snapshot {
  return {
    version: OFFICE_VERSION,
    bots: BUILT_IN.map((b) => ({ id: b.id, name: b.nameMn, team: b.team, builtIn: true, status: 'idle', updatedAt: 0, arrived: b.id === 'lead', reported: false })),
    tasks: [],
    messages: [],
    feed: [],
    card: {},
    tier: 'T1',
    customers: [],
    onboarding: 'new',
  }
}

function upsert<T extends { id: string | number }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id)
  if (i === -1) return [...list, item]
  const next = list.slice()
  next[i] = item
  return next
}

export function applyEvent(s: Snapshot, e: LiveEvent): Snapshot {
  switch (e.type) {
    case 'snapshot':
      return e.snapshot
    case 'bot':
      return { ...s, bots: upsert(s.bots, e.bot) }
    case 'bot-removed':
      return { ...s, bots: s.bots.filter((b) => b.id !== e.id) }
    case 'task':
      return { ...s, tasks: upsert(s.tasks, e.task).sort((a, b) => b.updatedAt - a.updatedAt) }
    case 'message':
      return { ...s, messages: upsert(s.messages, e.message).sort((a, b) => a.at - b.at) }
    case 'feed':
      if (s.feed.some((f) => f.id === e.item.id)) return s
      return { ...s, feed: [...s.feed, e.item].sort((a, b) => a.id - b.id).slice(-FEED_LIMIT) }
    case 'card':
      return { ...s, card: e.card, tier: e.tier }
    case 'customers':
      return { ...s, customers: e.customers }
    case 'onboarding':
      return { ...s, onboarding: e.state }
    case 'connect':
      return { ...s, connectStartedAt: e.startedAt }
    default:
      return s // an event from a newer office: keep what is shown
  }
}
