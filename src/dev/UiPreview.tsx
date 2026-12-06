import { useEffect, useMemo, useState } from 'react'
import { MAX_BOTS } from '@shared/bots'
import type { BotState, ChatMessage, LiveEvent, Snapshot } from '@shared/protocol'
import { applyEvent, emptySnapshot } from '@/state/reducer'
import { shiftEvent, simulateDay } from '@/state/simulate'
import type { OfficeApi } from '@/state/useOffice'
import { OfficeUI } from '@/ui/OfficeUI'

// Dev-only: the full interface over a simulated day, no login. Open /?ui (add &login to see the login screen, &seat=<room id> to start seated,
// &bots=N for N bots in all, as in OfficePreview; &connect=0|4|retry|nolead for the connect step: none connected, 4 of 7,
// 4 of 7 with the retry showing, or an older office whose Lead has no Grok id).
export function UiPreview() {
  const params = new URLSearchParams(location.search)
  const connect = params.get('connect')
  const connected = (id: string) => connect === null || ((connect === '4' || connect === 'retry') && ['lead', 'coach', 'researcher', 'offer'].includes(id))
  const [snapshot, setSnapshot] = useState<Snapshot>(() => {
    const s = emptySnapshot()
    const extra = Math.min(MAX_BOTS, Math.max(8, Number(params.get('bots')) || 8)) - 8
    const more = Array.from({ length: extra }, (_, i): BotState => ({ id: `sim-${i + 1}`, name: `Bot ${i + 1}`, team: `Баг ${Math.floor(i / 3) + 1}`, builtIn: false, status: 'idle', updatedAt: 0, arrived: true, reported: true }))
    return {
      ...s,
      bots: [...s.bots, ...more].map((b) => ({
        ...b,
        arrived: params.has('onboarding') ? ['lead', 'researcher'].includes(b.id) : connect ? b.arrived || connected(b.id) : true,
        updatedAt: Date.now(),
        reported: b.reported || connected(b.id),
        grokId: connected(b.id) || (b.id === 'lead' && connect !== 'nolead') ? `demo-${b.id}` : undefined,
      })),
      connectStartedAt: connect === 'retry' ? Date.now() - 360_000 : undefined,
      card: params.has('onboarding') ? { sell: 'Арьсан цүнх', channel: 'FB/IG хуудас', country: 'Монгол' } : { sell: 'Арьсан цүнх', channel: 'FB/IG хуудас', country: 'Монгол', revenueUsd: 4200, goal: 'Сард 30 захиалга', customer: '25-35 насны ээжүүд' },
      onboarding: params.has('onboarding') ? 'asking' : 'done',
    }
  })
  useEffect(() => {
    const t0 = Date.now() - 30_000
    const speed = Number(params.get('speed') ?? 20)
    if (params.has('onboarding') || params.has('connect')) return
    // A report never drops a saved Grok id in the real office, so the simulated day keeps them (and the team stays connected).
    const keepGrokId = (s: Snapshot, e: LiveEvent): LiveEvent => (e.type === 'bot' ? { ...e, bot: { ...e.bot, grokId: s.bots.find((b) => b.id === e.bot.id)?.grokId } } : e)
    const timers = simulateDay(5).map((step) => window.setTimeout(() => setSnapshot((s) => applyEvent(s, keepGrokId(s, shiftEvent(step.event, t0)))), step.atMs / speed))
    return () => timers.forEach(clearTimeout)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const api = useMemo<OfficeApi>(
    () => ({
      snapshot,
      connection: params.has('login') ? 'login' : 'live',
      simulated: false,
      send: async (bot, text, replyTo) => {
        const msg: ChatMessage = { id: `m-${Math.random()}`, bot, from: 'member', text, at: Date.now(), state: 'sent', ...(replyTo ? { replyTo } : {}) }
        setSnapshot((s) => applyEvent(s, { type: 'message', message: msg }))
      },
      retry: async () => {},
      removeBot: async (id) => (setSnapshot((s) => applyEvent(s, { type: 'bot-removed', id })), true),
      saveFacts: async () => {},
      startOnboarding: async () => {},
      startConnect: async () => setSnapshot((s) => applyEvent(s, { type: 'connect', startedAt: Date.now() })),
      login: async () => 'wrong',
      logout: async () => {},
      startSimulation: () => {},
      stopSimulation: () => {},
    }),
    [snapshot], // eslint-disable-line react-hooks/exhaustive-deps
  )
  return <OfficeUI api={api} />
}
