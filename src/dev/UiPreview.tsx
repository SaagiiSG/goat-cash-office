import { useEffect, useMemo, useState } from 'react'
import { MAX_BOTS } from '@shared/bots'
import type { BotState, ChatMessage, Snapshot } from '@shared/protocol'
import { applyEvent, emptySnapshot } from '@/state/reducer'
import { shiftEvent, simulateDay } from '@/state/simulate'
import type { OfficeApi } from '@/state/useOffice'
import { OfficeUI } from '@/ui/OfficeUI'

// Dev-only: the full interface over a simulated day, no login. Open /?ui (add &login to see the login screen, &seat=<room id> to start seated,
// &bots=N for N bots in all, as in OfficePreview).
export function UiPreview() {
  const params = new URLSearchParams(location.search)
  const [snapshot, setSnapshot] = useState<Snapshot>(() => {
    const s = emptySnapshot()
    const extra = Math.min(MAX_BOTS, Math.max(8, Number(params.get('bots')) || 8)) - 8
    const more = Array.from({ length: extra }, (_, i): BotState => ({ id: `sim-${i + 1}`, name: `Bot ${i + 1}`, team: `Баг ${Math.floor(i / 3) + 1}`, builtIn: false, status: 'idle', updatedAt: 0, arrived: true, reported: true }))
    return {
      ...s,
      bots: [...s.bots, ...more].map((b) => ({ ...b, arrived: params.has('onboarding') ? ['lead', 'researcher'].includes(b.id) : true, updatedAt: Date.now() })),
      card: params.has('onboarding') ? { sell: 'Арьсан цүнх', channel: 'FB/IG хуудас', country: 'Монгол' } : { sell: 'Арьсан цүнх', channel: 'FB/IG хуудас', country: 'Монгол', revenueUsd: 4200, goal: 'Сард 30 захиалга', customer: '25-35 насны ээжүүд' },
      onboarding: params.has('onboarding') ? 'asking' : 'done',
    }
  })
  useEffect(() => {
    const t0 = Date.now() - 30_000
    const speed = Number(params.get('speed') ?? 20)
    if (params.has('onboarding')) return
    const timers = simulateDay(5).map((step) => window.setTimeout(() => setSnapshot((s) => applyEvent(s, shiftEvent(step.event, t0))), step.atMs / speed))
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
      login: async () => 'wrong',
      logout: async () => {},
      startSimulation: () => {},
      stopSimulation: () => {},
    }),
    [snapshot], // eslint-disable-line react-hooks/exhaustive-deps
  )
  return <OfficeUI api={api} />
}
