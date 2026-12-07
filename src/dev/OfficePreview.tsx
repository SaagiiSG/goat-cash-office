import { useEffect, useState } from 'react'
import type { BotId, BotState, Snapshot } from '@shared/protocol'
import { OfficeScene, type TimeOfDay } from '@/scene/OfficeScene'
import { useLayout } from '@/scene/building/useLayout'
import { useReducedMotion } from '@/lib/useReducedMotion'
import { MAX_BOTS } from '@shared/bots'
import { applyEvent, emptySnapshot } from '@/state/reducer'
import { shiftEvent, simulateDay } from '@/state/simulate'

// Dev-only: the office running the simulated day. Open /?office&time=night&q=low&focus=offer&film&seat=N (a room id or slot)
// ?mix=id,id holds a still office instead of the day: those bots wait, the rest take turns working and idle.
export function OfficePreview() {
  const params = new URLSearchParams(location.search)
  const reducedMotion = useReducedMotion()
  const [focus, setFocus] = useState<BotId | undefined>((params.get('focus') as BotId) ?? undefined)
  const mix = params.get('mix')?.split(',')
  const [snapshot, setSnapshot] = useState<Snapshot>(() => {
    const s = emptySnapshot()
    // ?bots=N (8-24) in all, counting the `sales` bot the simulated day adds: N-8 extra simulated bots, three to a team.
    const extra = Math.min(MAX_BOTS, Math.max(8, Number(params.get('bots')) || 8)) - 8
    const more = Array.from({ length: extra }, (_, i): BotState => ({ id: `sim-${i + 1}`, name: `Bot ${i + 1}`, team: `Баг ${Math.floor(i / 3) + 1}`, builtIn: false, status: 'idle', updatedAt: 0, arrived: true, reported: true }))
    return {
      ...s,
      bots: [...s.bots, ...more].map((b, i) => ({ ...b, arrived: true, updatedAt: Date.now(), ...(mix && { status: mix.includes(b.id) ? 'waiting' : i % 2 ? 'idle' : 'working' }) })),
      card: { sell: 'Арьсан цүнх', channel: 'FB/IG хуудас', country: 'Монгол', revenueUsd: 4200, goal: 'Сард 30 захиалга', customer: '25-35 насны ээжүүд' },
    }
  })
  const layout = useLayout(snapshot.bots)
  const [seat, setSeat] = useState(params.get('seat'))
  const seatRoomId = layout.rooms.find((r) => r.memberView && (r.id === seat || r.slot === seat))?.id ?? null
  useEffect(() => {
    if (mix) return
    const t0 = Date.now()
    const speed = Number(params.get('speed') ?? 1)
    const timers = simulateDay(3).map((step) => window.setTimeout(() => setSnapshot((s) => applyEvent(s, shiftEvent(step.event, t0))), step.atMs / speed))
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <OfficeScene
        snapshot={snapshot}
        layout={layout}
        timeOfDay={(params.get('time') as TimeOfDay) ?? 'day'}
        quality={params.get('q') === 'low' ? 'low' : 'high'}
        focus={focus}
        filmMode={params.has('film')}
        locked={false}
        reducedMotion={reducedMotion}
        seatRoomId={seatRoomId}
        onBotClick={(id) => setFocus((f) => (f === id ? undefined : id))}
        onDoorClick={(id) => setSeat((s) => (s === id ? null : id))}
        onSelectCustomer={() => {}}
      />
    </div>
  )
}
