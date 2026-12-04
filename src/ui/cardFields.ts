import type { BotId, Card } from '@shared/protocol'
import { ONBOARDING_STEPS } from '@shared/onboarding'

export interface Field {
  key: keyof Card
  label: string
  placeholder: string
  kind: 'text' | 'usd'
  options?: string[]
}

// Questions follow goat-hq's business card. Money is in USD, like the course.
export const FIELDS: Record<keyof Card, Field> = {
  sell: { key: 'sell', label: 'Юу зардаг вэ?', placeholder: 'Жишээ: арьсан цүнх', kind: 'text' },
  channel: { key: 'channel', label: 'Хаана зардаг вэ?', placeholder: 'Жишээ: FB/IG хуудас', kind: 'text', options: ['FB/IG хуудас', 'Shopify', 'Бусад'] },
  country: { key: 'country', label: 'Аль улсад?', placeholder: 'Жишээ: Монгол', kind: 'text' },
  revenueUsd: { key: 'revenueUsd', label: 'Сарын орлого ($)', placeholder: 'Жишээ: 3000', kind: 'usd' },
  adSpendUsd: { key: 'adSpendUsd', label: 'Сарын зарын төсөв ($)', placeholder: 'Жишээ: 300', kind: 'usd' },
  problem: { key: 'problem', label: 'Яг одоо хамгийн том асуудал юу вэ?', placeholder: 'Жишээ: зар үнэтэй байна', kind: 'text' },
  goal: { key: 'goal', label: 'Энэ сарын зорилго юу вэ?', placeholder: 'Жишээ: сард 30 захиалга', kind: 'text' },
  customer: { key: 'customer', label: 'Таны зорилтот хэрэглэгч хэн бэ?', placeholder: 'Жишээ: 25-35 насны ээжүүд', kind: 'text' },
}

export const STEPS: { fields: Field[]; bot: BotId }[] = ONBOARDING_STEPS.map((s) => ({ fields: s.fields.map((k) => FIELDS[k]), bot: s.bot }))

const filled = (v: unknown) => v !== undefined && v !== null && v !== ''
export const missingSteps = (card: Card) => STEPS.filter((s) => !s.fields.every((f) => filled(card[f.key])))

/** "5,000" or "$5000" → 5000; anything else → null. */
export function parseUsd(raw: string): number | null {
  const n = Number(raw.replace(/[\s,$₮]/g, ''))
  return raw.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null
}
