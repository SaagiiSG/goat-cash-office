import type { BotId, Card } from './protocol'

export const ONBOARDING_STEPS: readonly { fields: (keyof Card)[]; bot: BotId }[] = [
  { fields: ['sell', 'channel', 'country'], bot: 'researcher' },
  { fields: ['revenueUsd'], bot: 'offer' },
  { fields: ['adSpendUsd'], bot: 'media' },
  { fields: ['problem'], bot: 'coach' },
  { fields: ['goal'], bot: 'creative' },
  { fields: ['customer'], bot: 'analyst' },
]

const filled = (v: unknown) => v !== undefined && v !== null && v !== ''

export function arrivedBots(card: Card): BotId[] {
  return ['lead', ...ONBOARDING_STEPS.filter((s) => s.fields.every((f) => filled(card[f]))).map((s) => s.bot)]
}
