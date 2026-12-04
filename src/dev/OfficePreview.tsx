import { useState } from 'react'
import type { BotStatus, Snapshot } from '@shared/protocol'
import { OfficeScene, type TimeOfDay } from '@/scene/OfficeScene'
import { emptySnapshot } from '@/state/reducer'

// Dev-only: the office with every bot arrived. Open /?office&time=night&q=low
const STATUS: BotStatus[] = ['working', 'idle', 'working', 'waiting', 'working', 'idle', 'error']

export function OfficePreview() {
  const params = new URLSearchParams(location.search)
  const [snapshot] = useState<Snapshot>(() => {
    const s = emptySnapshot()
    return {
      ...s,
      bots: s.bots.map((b, i) => ({ ...b, arrived: true, status: STATUS[i], updatedAt: Date.now() })),
      card: { sell: 'Арьсан цүнх', channel: 'FB/IG хуудас', country: 'Монгол', revenueUsd: 4200, goal: 'Сард 30 захиалга' },
    }
  })
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <OfficeScene
        snapshot={snapshot}
        timeOfDay={(params.get('time') as TimeOfDay) ?? 'day'}
        quality={params.get('q') === 'low' ? 'low' : 'high'}
        onBotClick={(id) => console.log('clicked', id)}
      />
    </div>
  )
}
