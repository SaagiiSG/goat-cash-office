import type { BotState, BotStatus, Snapshot } from '@shared/protocol'

export const STALE_MS = 600_000

export function displayStatus(b: BotState, now: number): BotStatus | 'stale' {
  return b.status === 'working' && now - b.updatedAt > STALE_MS ? 'stale' : b.status
}

export function counts(s: Snapshot, now: number): { working: number; waiting: number; idle: number } {
  const c = { working: 0, waiting: 0, idle: 0 }
  for (const b of s.bots) {
    const d = displayStatus(b, now)
    if (d === 'working' || d === 'stale') c.working++
    else if (d === 'waiting') c.waiting++
    else if (d === 'idle') c.idle++
  }
  return c
}
