import type { BotId } from '@shared/protocol'
import type { Env } from './env'

export type LeadPayload =
  | { type: 'chat'; messageId: string; to: BotId | 'team'; text: string; replyTo?: string; officeUrl: string }
  | { type: 'onboarding'; officeUrl: string }

// Grok's 200 means "the routine run started", not "the bot answered"; the answer comes back as a report.
export type Hook = { url: string; key: string }

// Sends to the Lead's webhook (the secrets) unless a bot registered its own inbox webhook.
export async function sendToLead(env: Env, payload: LeadPayload, timeoutMs = 10_000, hook?: Hook): Promise<{ ok: true } | { ok: false; reason: string }> {
  const url = hook?.url ?? env.GROK_WEBHOOK_URL
  if (!url) return { ok: false, reason: 'no Grok webhook set' }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${hook?.key ?? env.GROK_WEBHOOK_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
    return res.ok ? { ok: true } : { ok: false, reason: `Grok answered ${res.status}` }
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'network error' }
  }
}
