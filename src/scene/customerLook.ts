export type CustomerLook = 'woman' | 'man' | 'neutral'

const WOMAN = /эмэгтэй|ээж|охин|бүсгүй|хатагтай|woman|women|mom|mother|female|girl|lady/i
const MAN = /эрэгтэй|аав|залуу эр|ноён|man\b|men\b|dad|father|male|guy/i

/** Pick the target customer's figure from the member's own description of them. */
export function customerLook(text: string | undefined): CustomerLook {
  if (!text) return 'neutral'
  if (WOMAN.test(text)) return 'woman'
  if (MAN.test(text)) return 'man'
  return 'neutral'
}
