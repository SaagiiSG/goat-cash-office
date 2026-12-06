import type { BotId, Snapshot } from '@shared/protocol'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { displayStatus } from '@/state/derive'
import { BotAvatar } from '../BotAvatar'

/** Waiting matters most (spec §9): one compact glass chip per waiting bot, with its question; a chip opens that bot's panel. */
export function WaitingStack({ snapshot, now, onOpen, className }: { snapshot: Snapshot; now: number; onOpen: (id: BotId) => void; className?: string }) {
  const waiting = snapshot.bots.filter((b) => displayStatus(b, now) === 'waiting')
  if (waiting.length === 0) return null
  return (
    <section aria-label={mn.waiting.title} className={cn('flex flex-col gap-2', className)}>
      {waiting.map((b) => {
        const q = snapshot.tasks.find((t) => t.bot === b.id && t.status === 'waiting' && t.question)?.question
        return (
          <button
            key={b.id}
            type="button"
            onClick={() => onOpen(b.id)}
            className="dark glass flex w-full shrink-0 items-center gap-2.5 rounded-2xl py-2 pr-3 pl-2.5 text-left transition-[translate] duration-150 [--glass-border:var(--status-waiting)] hover:-translate-x-0.5"
          >
            <BotAvatar id={b.id} status="waiting" size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm leading-tight font-semibold">{b.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{q?.text ?? mn.status.waiting}</span>
            </span>
          </button>
        )
      })}
    </section>
  )
}
