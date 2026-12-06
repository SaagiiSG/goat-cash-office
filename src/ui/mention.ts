import { BUILT_IN } from '@shared/bots'
import type { BotId } from '@shared/protocol'

const key = (s: string) => s.toLowerCase().replace(/\s+/g, '')

/** "@researcher …" or "@Судлаач …" goes to that bot; anything else goes to the whole team (via the Lead). */
export function parseMention(text: string): { bot: BotId | 'team'; text: string } {
  const m = text.match(/^@(\S+)\s*([\s\S]*)$/)
  if (m) {
    const k = key(m[1])
    const bot = BUILT_IN.find((b) => [b.id, key(b.nameEn), key(b.nameMn)].includes(k))
    if (bot) return { bot: bot.id, text: m[2].trim() }
  }
  return { bot: 'team', text: text.trim() }
}
