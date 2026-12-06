import { BUILT_IN } from '@shared/bots'
import type { BotId, Snapshot } from '@shared/protocol'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { displayStatus } from '@/state/derive'
import { BotAvatar } from './BotAvatar'

/** Left sidebar, Grok-style: every bot with its status and last line; a row opens that bot's chat. */
export function TeamList({ snapshot, now, active, onOpen }: { snapshot: Snapshot; now: number; active: BotId | null; onOpen: (id: BotId) => void }) {
  return (
    <section aria-label={mn.team.title} className="shrink-0 border-b border-border pb-2">
      <h2 className="px-4 pt-4 pb-1 text-sm font-semibold">{mn.team.title}</h2>
      <ul className="px-2">
        {BUILT_IN.map((b) => {
          const state = snapshot.bots.find((x) => x.id === b.id)
          const d = state ? displayStatus(state, now) : 'idle'
          const line = !state?.arrived ? mn.team.notArrived : state.lastText || b.roleMn
          return (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => onOpen(b.id)}
                aria-current={active === b.id || undefined}
                className={cn('flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors duration-150 hover:bg-secondary/80', active === b.id && 'bg-secondary', !state?.arrived && 'opacity-60')}
              >
                <BotAvatar id={b.id} status={d} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{b.nameMn}</span>
                    <span className={cn('shrink-0 text-xs', d === 'waiting' ? 'text-status-waiting-fg' : d === 'error' ? 'text-status-error-fg' : d === 'working' ? 'text-status-live-fg' : 'text-muted-foreground')}>{mn.status[d]}</span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{line}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
