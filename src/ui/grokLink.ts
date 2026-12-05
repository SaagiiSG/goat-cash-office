// Grok's deep-link rules (its docs' link builder): text at most 1,000 characters, and the
// grokbot:// form of the link at most 2,048, which caps Cyrillic at about 330 characters.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/** Grok's web link: opens the bot's chat in the Grok app with `text` typed in, not sent. */
export function grokPromptUrl(botId: string, text: string): string {
  const query = (t: string) => `id=${encodeURIComponent(botId)}&text=${encodeURIComponent(t)}`
  // encodeURIComponent throws on half an emoji, so cuts drop a dangling high surrogate.
  const cut = (t: string, n: number) => t.slice(0, n).replace(/[\uD800-\uDBFF]$/, '')
  let t = cut(text.replace(LONE_SURROGATE, '�').replace(/\s+/g, ' ').trim(), 1000)
  while (t && `grokbot://app/v1/prompt?${query(t)}`.length > 2048) t = cut(t, t.length - 10)
  return `https://cursor.com/grok-bot/link/v1/prompt?${query(t)}`
}
