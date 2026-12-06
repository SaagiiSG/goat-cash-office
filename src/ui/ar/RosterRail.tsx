import { PanelLeftClose, Users } from 'lucide-react'
import { useId } from 'react'
import { botInfo } from '@shared/bots'
import type { BotId, Snapshot } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { displayStatus, teamsOf } from '@/state/derive'
import { BotAvatar } from '../BotAvatar'

/** Where the free area starts when the rail is open: its 16 px margin, 108 px width and a 16 px gap. */
export const RAIL_EDGE = 140

export interface RosterProps {
  snapshot: Snapshot
  now: number
  active: BotId | null
  onOpen: (id: BotId) => void
}

/**
 * Every bot, grouped under its team (built-in teams first). The rail shows avatars with status rings and names on hover;
 * `rows` (the phone tab) writes each name and last line out. Every bot is a plain button, so the keyboard reaches all.
 */
export function Roster({ snapshot, now, active, onOpen, rows }: RosterProps & { rows?: boolean }) {
  const uid = useId()
  return teamsOf(snapshot.bots).map((t, i) => (
    <div key={t.key} role="group" aria-labelledby={`${uid}-${i}`} className={rows ? 'pt-2 first:pt-0' : 'pt-3 first:pt-1'}>
      <h3 id={`${uid}-${i}`} title={t.name} className={cn('truncate font-semibold text-muted-foreground', rows ? 'px-2.5 pb-1 text-xs' : 'px-1 pb-1.5 text-[11px]')}>
        {t.name}
      </h3>
      <ul className={rows ? 'space-y-0.5' : 'grid grid-cols-2 gap-1'}>
        {t.bots.map((b) => {
          const d = displayStatus(b, now)
          const label = `${b.name} · ${b.arrived ? mn.status[d] : mn.team.notArrived}`
          const cls = cn('transition-colors duration-150 hover:bg-white/10', active === b.id && 'bg-white/15', !b.arrived && 'opacity-50')
          return (
            <li key={b.id}>
              {rows ? (
                <button type="button" onClick={() => onOpen(b.id)} aria-current={active === b.id || undefined} className={cn(cls, 'flex min-h-11 w-full items-center gap-3 rounded-xl p-2.5 text-left')}>
                  <BotAvatar id={b.id} status={d} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{b.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{b.arrived ? b.lastText || botInfo(b.id, b).roleMn : mn.team.notArrived}</span>
                  </span>
                  <span className={cn('shrink-0 text-xs', d === 'waiting' ? 'text-status-waiting-fg' : d === 'error' ? 'text-status-error-fg' : 'text-muted-foreground')}>{mn.status[d]}</span>
                </button>
              ) : (
                <Tooltip>
                  <TooltipTrigger render={<button type="button" onClick={() => onOpen(b.id)} aria-label={label} aria-current={active === b.id || undefined} className={cn(cls, 'grid size-11 place-items-center rounded-full')} />}>
                    <BotAvatar id={b.id} status={d} />
                  </TooltipTrigger>
                  <TooltipContent side="right" className="flex-col items-start gap-0.5">
                    <span className="font-semibold">{label}</span>
                    {b.arrived && b.lastText && <span className="line-clamp-2 max-w-56 [overflow-wrap:anywhere]">{b.lastText}</span>}
                  </TooltipContent>
                </Tooltip>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  ))
}

/** The slim glass rail on the left (spec §9); it keeps every bot reachable without the 3D and collapses to one button. */
export function RosterRail({ open, onToggle, className, ...p }: RosterProps & { open: boolean; onToggle: () => void; className?: string }) {
  if (!open)
    return (
      <Button type="button" variant="ghost" size="icon-lg" className={cn('dark glass absolute top-20 left-4 z-10 size-11 rounded-full', className)} onClick={onToggle} aria-label={mn.team.expand} aria-expanded={false}>
        <Users />
      </Button>
    )
  return (
    <section aria-label={mn.team.title} className={cn('dark glass absolute top-20 left-4 z-10 flex max-h-[calc(100%-7rem)] w-[108px] flex-col rounded-2xl', className)}>
      <div className="flex items-center justify-between pt-2 pr-1.5 pl-3">
        <span className="text-xs font-semibold">{mn.team.title}</span>
        <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={onToggle} aria-label={mn.team.collapse} aria-expanded>
          <PanelLeftClose />
        </Button>
      </div>
      <div className="min-h-0 overflow-y-auto px-2 pb-2.5">
        <Roster {...p} />
      </div>
    </section>
  )
}
