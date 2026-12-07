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

export type CustomerHair = 'bun' | 'long' | 'short'
export interface CustomerStyle { figure: CustomerLook; body: string; hairColor: string; hair: CustomerHair; glasses: boolean }

// Six clothes colours far apart, so the six customers in the hall never dress alike.
const BODY = ['#c25b78', '#3f6e8c', '#6a8f6a', '#d08a3c', '#7a5fb0', '#2f8f8a']
const HAIR = ['#3a2a22', '#2a2420', '#4a3a2e', '#6b4a2e', '#1f1a17', '#8a5a3a']

/** How the index-th customer in the hall looks: the figure from their words, the colours and hair from their place. */
export function customerStyle(text: string | undefined, index: number): CustomerStyle {
  const figure = customerLook(text)
  const i = index % BODY.length
  return { figure, body: BODY[i], hairColor: HAIR[i], hair: figure !== 'woman' ? 'short' : index % 2 ? 'long' : 'bun', glasses: index % 3 === 2 }
}
