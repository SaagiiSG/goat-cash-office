import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import type { DisplayStatus } from '@/scene/bot/HelmetBot'
import { dotLift, useTagPlace, useTagShift } from './screenPositions'

const DOT_BG: Record<DisplayStatus, string> = {
  working: 'bg-status-working',
  idle: 'bg-status-idle',
  waiting: 'bg-[var(--glass-text)]', // the ink, on the solid waiting fill
  error: 'bg-status-error',
  stale: 'bg-status-idle',
}

export interface BotTagProps {
  id: string
  name: string
  status: DisplayStatus
  lastText?: string
  /** This bot's panel is open. */
  selected?: boolean
  /** The pointer is on the bot in 3D. */
  hover?: boolean
  onClick: () => void
}

/**
 * A bot's glass name tag (spec §9): status dot and name, the last reported line on hover. Its bottom centre sits on the
 * anchor; declutter may lift it (a thin stem keeps it tied to its bot) or shrink it to its status dot. It stays out of
 * the Tab order: the roster and search reach every bot by keyboard.
 */
export function BotTag({ id, name, status, lastText, selected, hover, onClick }: BotTagProps) {
  const place = useTagPlace(id)
  const shift = useTagShift(id)
  const lift = place < 0 ? dotLift(place) : place
  const dot = place < 0 && !hover && !selected
  return (
    <div className="dark group absolute bottom-0 left-0 flex -translate-x-1/2 flex-col items-center">
      {lastText && (
        // out of the flow: a wider line must not re-centre the pill away from the pointer
        <div className={cn('absolute bottom-full left-1/2 mb-1 -translate-x-1/2', hover ? 'block' : 'hidden group-hover:block group-focus-within:block')}>
          <p className="glass line-clamp-2 w-max max-w-60 rounded-lg px-2.5 py-1.5 text-xs leading-snug [overflow-wrap:anywhere]">{lastText}</p>
        </div>
      )}
      <button
        type="button"
        tabIndex={-1}
        onClick={onClick}
        aria-label={`${name} · ${mn.status[status]}`}
        // slid in from a screen side by declutter; the stem below stays on the bot
        style={shift ? { transform: `translateX(${shift}px)` } : undefined}
        className={cn(
          'glass pointer-events-auto flex items-center gap-1.5 rounded-full text-xs leading-4 font-medium whitespace-nowrap',
          dot ? 'p-1 group-hover:px-2 group-hover:py-1 group-focus-within:px-2 group-focus-within:py-1' : 'px-2 py-1',
          // the one solid pill: among dark glass tags it reads at a glance, however far the camera
          status === 'waiting' && '[--glass-bg:var(--status-waiting)] [--glass-border:var(--status-waiting)] [--glass-text:var(--status-waiting-ink)]',
          status === 'error' && '[--glass-border:var(--status-error)]',
          selected && '[--glass-border:var(--glass-text)]',
        )}
      >
        <span className={cn('size-2 shrink-0 rounded-full', DOT_BG[status])} aria-hidden />
        <span className={cn('max-w-36 truncate', dot && 'hidden group-hover:inline group-focus-within:inline')}>{name}</span>
        {status === 'waiting' && <span className="shrink-0">· {mn.ar.waiting}</span>}
      </button>
      {lift > 0 && <span className="w-px bg-[var(--glass-border)]" style={{ height: lift }} aria-hidden />}
    </div>
  )
}
