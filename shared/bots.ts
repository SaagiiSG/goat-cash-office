import type { BotId } from './protocol'

export type CubicleId = 'strategy' | 'market' | 'ads'
export type BotProp = 'compass' | 'heart' | 'magnifier' | 'price-tag' | 'camera' | 'phone-chart' | 'clipboard-chart'

export interface BotInfo {
  id: BotId
  cubicle: CubicleId
  nameMn: string
  nameEn: string
  roleMn: string
  icon: string // lucide-react icon name
  prop: BotProp
}

export const BOTS: readonly BotInfo[] = [
  { id: 'lead', cubicle: 'strategy', nameMn: 'Удирдагч', nameEn: 'Lead', roleMn: 'Багаа удирдаж, долоо хоногийн төлөвлөгөө гаргана', icon: 'compass', prop: 'compass' },
  { id: 'coach', cubicle: 'strategy', nameMn: 'Дасгалжуулагч', nameEn: 'Coach', roleMn: 'Цаг, зорилго, урам зориг', icon: 'heart-handshake', prop: 'heart' },
  { id: 'researcher', cubicle: 'market', nameMn: 'Судлаач', nameEn: 'Researcher', roleMn: 'Бүтээгдэхүүн, хэрэглэгч, avatar, angle', icon: 'search', prop: 'magnifier' },
  { id: 'offer', cubicle: 'market', nameMn: 'Offer', nameEn: 'Offer', roleMn: 'Үнэ, bundle, margin, offer хуудас', icon: 'tag', prop: 'price-tag' },
  { id: 'creative', cubicle: 'ads', nameMn: 'Креатив', nameEn: 'Creative', roleMn: 'Hook, статик зар, видео скрипт', icon: 'clapperboard', prop: 'camera' },
  { id: 'media', cubicle: 'ads', nameMn: 'Зар байршуулагч', nameEn: 'Media buyer', roleMn: 'Кампанит ажил, төсөв, scaling', icon: 'trending-up', prop: 'phone-chart' },
  { id: 'analyst', cubicle: 'ads', nameMn: 'Шинжээч', nameEn: 'Analyst', roleMn: 'Зарын үр дүн, сургамж', icon: 'flask-conical', prop: 'clipboard-chart' },
]

const IDS = new Set<string>(BOTS.map((b) => b.id))

export function isBotId(x: unknown): x is BotId {
  return typeof x === 'string' && IDS.has(x)
}

export function botInfo(id: BotId): BotInfo {
  return BOTS.find((b) => b.id === id)!
}
