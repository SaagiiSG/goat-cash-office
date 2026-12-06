import type { BotId, BotState } from './protocol'

export type CubicleId = 'strategy' | 'market' | 'ads'
export type BotProp = 'compass' | 'heart' | 'magnifier' | 'price-tag' | 'camera' | 'phone-chart' | 'clipboard-chart'

export interface BotInfo {
  id: BotId
  nameMn: string
  nameEn: string
  roleMn: string
  icon: string // lucide-react icon name
  prop?: BotProp
  team: string
  builtIn: boolean
}

export const MAX_BOTS = 24
export const MAX_WINGS = 5
export const DEFAULT_TEAM = 'Бусад'

const builtIn = (id: string, nameMn: string, nameEn: string, roleMn: string, icon: string, prop: BotProp, team: string): BotInfo => ({ id, nameMn, nameEn, roleMn, icon, prop, team, builtIn: true })

export const BUILT_IN: readonly BotInfo[] = [
  builtIn('lead', 'Удирдагч', 'Lead', 'Багаа удирдаж, долоо хоногийн төлөвлөгөө гаргана', 'compass', 'compass', 'Стратеги'),
  builtIn('coach', 'Дасгалжуулагч', 'Coach', 'Цаг, зорилго, урам зориг', 'heart-handshake', 'heart', 'Стратеги'),
  builtIn('researcher', 'Судлаач', 'Researcher', 'Бүтээгдэхүүн, хэрэглэгч, avatar, angle', 'search', 'magnifier', 'Зах зээл'),
  builtIn('offer', 'Offer', 'Offer', 'Үнэ, bundle, margin, offer хуудас', 'tag', 'price-tag', 'Зах зээл'),
  builtIn('creative', 'Креатив', 'Creative', 'Hook, статик зар, видео скрипт', 'clapperboard', 'camera', 'Зар'),
  builtIn('media', 'Зар байршуулагч', 'Media buyer', 'Кампанит ажил, төсөв, scaling', 'trending-up', 'phone-chart', 'Зар'),
  builtIn('analyst', 'Шинжээч', 'Analyst', 'Зарын үр дүн, сургамж', 'flask-conical', 'clipboard-chart', 'Зар'),
]

const RESERVED = new Set(['team', 'customer', 'constructor'])
const ID = /^[a-z][a-z0-9-]{0,31}$/

export const isValidBotId = (x: unknown): x is BotId => typeof x === 'string' && ID.test(x) && !RESERVED.has(x)
export const isBuiltIn = (id: string): boolean => BUILT_IN.some((b) => b.id === id)
export const teamKey = (name: string): string => name.trim().toLowerCase()

export function botInfo(id: BotId, state?: Pick<BotState, 'name' | 'team' | 'role'>): BotInfo {
  const base = BUILT_IN.find((b) => b.id === id) ?? { id, nameMn: id, nameEn: id, roleMn: '', icon: 'bot', team: DEFAULT_TEAM, builtIn: false }
  if (!state) return base
  return { ...base, nameMn: state.name, team: state.team, roleMn: state.role ?? base.roleMn }
}

/** Accent colours for bots without a job prop; picked from the id so a bot keeps its colour. */
export const ACCENTS = ['#e8744f', '#4f9de8', '#8c6fe0', '#3fb58a', '#d9a63a', '#d65f9a', '#4fb7c9', '#8a9a3d'] as const

export function accentFor(id: BotId): string {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return ACCENTS[h % ACCENTS.length]
}
