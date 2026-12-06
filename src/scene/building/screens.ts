import { teamKey } from '@shared/bots'
import type { Snapshot } from '@shared/protocol'
import { mn } from '@/i18n/mn'
import type { Meeting } from '@/scene/motion/placement'
import type { RoomPlan } from './layout'

/** The text on a room's wall screen (spec §8): a wing lists its bots, the meeting room its meeting or "free". */
export function screenLines(room: RoomPlan, snapshot: Snapshot, meetings: Meeting[]): string[] {
  const name = (id: string) => snapshot.bots.find((b) => b.id === id)?.name ?? id
  if (room.kind === 'meeting') {
    const m = meetings.find((x) => x.roomId === room.id)
    if (!m) return [mn.building.free]
    const title = snapshot.tasks.find((t) => t.id === m.key)?.title
    return [...(title ? [title] : []), m.botIds.map(name).join(', ')]
  }
  if (room.kind !== 'wing') return []
  return snapshot.bots
    .filter((b) => room.teamKeys.includes(teamKey(b.team)))
    .map((b) => {
      const t = snapshot.tasks.find((x) => x.id === b.taskId && x.status !== 'done')
      return [b.name, ...(t ? [t.title, ...(t.step ? [t.step] : [])] : [mn.status[b.status]])].join(' · ')
    })
}
