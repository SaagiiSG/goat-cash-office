import { useEffect } from 'react'
import { BUILT_IN } from '@shared/bots'
import type { BotId } from '@shared/protocol'

export interface ShortcutHandlers {
  search: () => void
  bot: (id: BotId) => void
  togglePanels: () => void
  escape: () => void
}

/** Grok's keys: ⌘K search, ⌘1–7 jump to a bot, ⌘B hide panels, Esc closes. */
export function useShortcuts(h: ShortcutHandlers) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        h.search()
      } else if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        h.togglePanels()
      } else if (mod && /^[1-7]$/.test(e.key)) {
        e.preventDefault()
        h.bot(BUILT_IN[Number(e.key) - 1].id)
      } else if (e.key === 'Escape') h.escape()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [h])
}
