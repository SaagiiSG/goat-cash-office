export type BotId = string
export type Tier = 'T1' | 'T2' | 'T3'
export type BotStatus = 'working' | 'idle' | 'waiting' | 'error'
export type ReportKind = 'start' | 'step' | 'waiting' | 'error' | 'done' | 'reply' | 'idle' | 'checkin'

export interface ReportIn {
  bot: BotId
  kind: ReportKind
  task?: string
  title?: string
  text?: string
  step?: string
  handoffTo?: BotId
  replyTo?: string
  result?: string
  question?: { id: string; options?: string[] }
  name?: string
  team?: string
  role?: string
  with?: BotId[]
  approveInGrok?: boolean
}

export interface Task {
  id: string
  bot: BotId
  title: string
  status: 'active' | 'waiting' | 'error' | 'done'
  step?: string
  startedAt: number
  updatedAt: number
  handoffTo?: BotId
  with?: BotId[]
  result?: string
  question?: { id: string; text: string; options?: string[]; approveInGrok?: boolean }
}

export interface ChatMessage {
  id: string
  bot: BotId | 'team'
  from: 'member' | BotId
  text: string
  at: number
  replyTo?: string
  state: 'sent' | 'failed' | 'answered'
}

export interface BotState {
  id: BotId
  name: string
  team: string
  role?: string
  builtIn: boolean
  status: BotStatus
  taskId?: string
  lastText?: string
  updatedAt: number
  arrived: boolean
  /** True once the office has had at least one report from this bot. */
  reported: boolean
  /** The bot's id in Grok, for the "open in Grok" link. */
  grokId?: string
  /** True when office chat reaches this bot (its own inbox webhook; for the Lead also the old webhook secret). Never the url or key. */
  inbox?: boolean
}

export interface Card {
  sell?: string
  channel?: string
  country?: string
  revenueUsd?: number
  adSpendUsd?: number
  problem?: string
  goal?: string
  customer?: string
}

export interface FeedItem {
  id: number
  at: number
  bot: BotId
  kind: ReportKind | 'chat'
  text: string
  handoffTo?: BotId
}

/** One kind of the member's customer, written by a bot (never by the office). */
export interface CustomerProfile {
  id: string
  name: string
  main?: boolean
  who?: string
  wants?: string
  blocks?: string
  where?: string
  hook?: string
  by: BotId
  updatedAt: number
}

export interface Snapshot {
  version: string
  bots: BotState[]
  tasks: Task[]
  messages: ChatMessage[]
  feed: FeedItem[]
  card: Card
  tier: Tier
  customers: CustomerProfile[]
  onboarding: 'new' | 'asking' | 'done'
  /** When the member last pressed "connect the team". */
  connectStartedAt?: number
}

export type LiveEvent =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'bot'; bot: BotState }
  | { type: 'bot-removed'; id: string }
  | { type: 'task'; task: Task }
  | { type: 'message'; message: ChatMessage }
  | { type: 'feed'; item: FeedItem }
  | { type: 'card'; card: Card; tier: Tier }
  | { type: 'customers'; customers: CustomerProfile[] }
  | { type: 'onboarding'; state: Snapshot['onboarding'] }
  | { type: 'connect'; startedAt: number }
