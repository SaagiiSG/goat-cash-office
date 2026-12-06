import { useEffect } from 'react'
import type { BotId } from '@shared/protocol'

export interface ShortcutHandlers {
  search: () => void
  bot: (id: BotId) => void
  togglePanels: () => void
  escape: () => void
}

/** Grok's keys: ⌘K search, ⌘1–9 jump to the nth bot, ⌘B hide panels, Esc closes the top layer (then leaves seat view). */
export function useShortcuts(h: ShortcutHandlers, botIds: string[]) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return // a dialog or menu already used this key (base-ui prevents the Esc that closes it)
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        h.search()
      } else if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        h.togglePanels()
      } else if (mod && /^[1-9]$/.test(e.key)) {
        const id = botIds[Number(e.key) - 1]
        if (!id) return
        e.preventDefault()
        h.bot(id)
      } else if (e.key === 'Escape') h.escape()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [h, botIds])
}
