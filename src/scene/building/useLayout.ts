import { useMemo } from 'react'
import type { BotState } from '@shared/protocol'
import { teamsOf } from '@/state/derive'
import { buildLayout, type Layout } from './layout'

/** What the building depends on: the bots in order and their teams. Status, tasks and arrival don't move walls. */
export const layoutKey = (bots: BotState[]): string => JSON.stringify(bots.map((b) => [b.id, b.team]))

/** The building for these bots, rebuilt only when a bot joins, leaves or changes team. */
export function useLayout(bots: BotState[]): Layout {
  const key = layoutKey(bots)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` holds everything buildLayout reads from bots
  return useMemo(() => buildLayout(teamsOf(bots).map((t) => ({ key: t.key, name: t.name, botIds: t.bots.map((b) => b.id) }))), [key])
}
