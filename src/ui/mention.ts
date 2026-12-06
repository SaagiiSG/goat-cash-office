import type { BotId, BotState } from '@shared/protocol'
import { BUILT_IN } from '@shared/bots'

const key = (s: string) => s.toLowerCase().replace(/\s+/g, '')

/** "@researcher …" or "@Судлаач …" goes to that bot; anything else goes to the whole team (via the Lead). */
export function parseMention(text: string, bots: BotState[]): { bot: BotId | 'team'; text: string } {
  const m = text.match(/^@(\S+)\s*([\s\S]*)$/)
  if (m) {
    const k = key(m[1])
    const bot = bots.find((b) => [b.id, key(b.name), key(BUILT_IN.find((x) => x.id === b.id)?.nameEn ?? '')].includes(k))
    if (bot) return { bot: bot.id, text: m[2].trim() }
  }
  return { bot: 'team', text: text.trim() }
}
