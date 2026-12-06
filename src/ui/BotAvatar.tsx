import { Bot, Clapperboard, Compass, FlaskConical, HeartHandshake, Search, Tag, TrendingUp, UserRound, type LucideIcon } from 'lucide-react'
import { accentFor, isBuiltIn } from '@shared/bots'
import type { BotId } from '@shared/protocol'
import type { DisplayStatus } from '@/scene/bot/HelmetBot'
import { cn } from '@/lib/utils'

export const BOT_ICON: Record<string, LucideIcon> = {
  lead: Compass,
  coach: HeartHandshake,
  researcher: Search,
  offer: Tag,
  creative: Clapperboard,
  media: TrendingUp,
  analyst: FlaskConical,
  customer: UserRound,
}

const RING: Record<DisplayStatus, string> = {
  working: 'ring-status-working',
  idle: 'ring-status-idle',
  waiting: 'ring-status-waiting motion-safe:animate-pulse',
  error: 'ring-status-error',
  stale: 'ring-status-idle opacity-70',
}

/** A bot's round badge: its job icon inside a ring in the same colour as its eyes in the office. */
export function BotAvatar({ id, status, size = 'md', className }: { id: BotId | 'customer'; status?: DisplayStatus; size?: 'sm' | 'md'; className?: string }) {
  const Icon = BOT_ICON[id] ?? Bot
  // A bot that joined by reporting has no job icon: the generic bot, in a colour picked from its id.
  const accent = id !== 'customer' && !isBuiltIn(id) ? accentFor(id) : undefined
  return (
    <span
      style={accent ? { color: accent } : undefined}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full bg-secondary text-foreground ring-2 ring-offset-2 ring-offset-transparent',
        size === 'sm' ? 'size-7' : 'size-9',
        status ? RING[status] : 'ring-border',
        id === 'customer' && 'bg-[oklch(0.62_0.17_355)] text-white',
        className,
      )}
    >
      <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} strokeWidth={2} aria-hidden />
    </span>
  )
}
