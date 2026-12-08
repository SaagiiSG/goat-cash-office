import { Clock, Ellipsis, Film, Footprints, Moon, Search, Sun, Sunset } from 'lucide-react'
import type { Snapshot } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import type { TimeOfDay } from '@/scene/OfficeScene'
import { counts } from '@/state/derive'
import type { Connection } from '@/state/useOffice'

export interface TopBarProps {
  snapshot: Snapshot
  now: number
  connection: Connection
  simulated: boolean
  timeOfDay: TimeOfDay
  onTimeOfDay: (t: TimeOfDay) => void
  locked: boolean
  onToggleLock: () => void
  onFilm: () => void
  walking: boolean
  /** Without it (no WebGL, so nothing to walk in) there's no walk button. */
  onWalk?: () => void
  onSearch: () => void
  onSimulate: () => void
  onHidePanels: () => void
  onEditCard: () => void
  onLogout: () => void
}

const TIMES: { value: TimeOfDay; icon: typeof Sun; label: string }[] = [
  { value: 'now', icon: Clock, label: mn.time.now },
  { value: 'day', icon: Sun, label: mn.time.day },
  { value: 'evening', icon: Sunset, label: mn.time.evening },
  { value: 'night', icon: Moon, label: mn.time.night },
]

function Dot({ className }: { className: string }) {
  return <span className={cn('size-2 rounded-full', className)} aria-hidden />
}

export function TopBar(p: TopBarProps) {
  const c = counts(p.snapshot, p.now)
  const state = p.simulated ? 'simulation' : p.connection === 'live' ? 'live' : p.connection === 'offline' ? 'offline' : 'connecting'
  return (
    <header className="pointer-events-none absolute inset-x-4 top-4 z-20 flex items-start justify-between gap-3">
      <div className="dark glass pointer-events-auto flex h-11 items-center gap-3 rounded-full pr-2 pl-4">
        <span className="font-semibold tracking-tight">{mn.appName}</span>
        <span
          className={cn(
            'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold',
            state === 'live' && 'bg-status-live/15 text-status-live-fg',
            state === 'simulation' && 'bg-status-waiting/15 text-status-waiting-fg',
            state === 'offline' && 'bg-status-error/15 text-status-error-fg',
            state === 'connecting' && 'bg-secondary text-muted-foreground',
          )}
        >
          <Dot className={cn(state === 'live' ? 'bg-status-live motion-safe:animate-pulse' : state === 'simulation' ? 'bg-status-waiting' : state === 'offline' ? 'bg-status-error' : 'bg-status-idle')} />
          {mn.connection[state]}
        </span>
        <span className="hidden h-6 items-center rounded-full bg-secondary px-2.5 text-[11px] font-semibold tabular-nums sm:inline-flex">{p.snapshot.tier}</span>
        <span className="hidden items-center gap-3 border-l border-border pl-3 text-xs text-muted-foreground lg:flex">
          <span className="inline-flex items-center gap-1.5">
            <Dot className="bg-status-working" />
            <b className="font-semibold text-foreground tabular-nums">{c.working}</b> {mn.counts.working}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Dot className="bg-status-waiting" />
            <b className="font-semibold text-foreground tabular-nums">{c.waiting}</b> {mn.counts.waiting}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Dot className="bg-status-idle" />
            <b className="font-semibold text-foreground tabular-nums">{c.idle}</b> {mn.counts.idle}
          </span>
        </span>
      </div>
      {/* a phone has room for three 28 px icons beside the office name and its longest status (СИМУЛЯЦИ): film goes in the menu */}
      <div className="dark glass pointer-events-auto flex h-11 items-center gap-1 rounded-full px-1.5">
        <Button type="button" variant="ghost" size="sm" className="rounded-full text-muted-foreground max-md:w-7 max-md:px-0" onClick={p.onSearch}>
          <Search className="size-4" />
          <span className="hidden md:inline">{mn.search.button}</span>
          <Kbd className="hidden md:inline-flex">⌘K</Kbd>
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" className="rounded-full max-md:hidden" onClick={p.onFilm} aria-label={mn.film.on}>
          <Film className="size-4" />
        </Button>
        {/* filled while walking */}
        {p.onWalk && (
          <Button
            type="button"
            variant={p.walking ? 'secondary' : 'ghost'}
            size="sm"
            className="rounded-full max-md:w-7 max-md:px-0"
            onClick={(e) => {
              if (e.detail) e.currentTarget.blur() // a pointer click (detail 0 is the keyboard, which keeps focus): Space would stop the walk
              p.onWalk?.()
            }}
            aria-label={p.walking ? mn.walk.off : mn.walk.on}
          >
            <Footprints className="size-4" />
            <span className="hidden md:inline">{p.walking ? mn.walk.off : mn.walk.on}</span>
          </Button>
        )}
        <ToggleGroup
          value={[p.timeOfDay]}
          onValueChange={(v) => v[0] && p.onTimeOfDay(v[0] as TimeOfDay)}
          aria-label={mn.time.label}
          className="hidden sm:flex"
          size="sm"
        >
          {TIMES.map((t) => (
            <ToggleGroupItem key={t.value} value={t.value} aria-label={t.label} className="rounded-full">
              <t.icon className="size-4" />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" className="rounded-full" aria-label={mn.menu.label} />}>
            <Ellipsis className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            <DropdownMenuItem className="md:hidden" onClick={p.onFilm}>
              <Film />
              {mn.film.on}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={p.onEditCard}>{mn.card.edit}</DropdownMenuItem>
            <DropdownMenuItem onClick={p.onToggleLock}>{p.locked ? mn.menu.unlock : mn.menu.lock}</DropdownMenuItem>
            <DropdownMenuItem onClick={p.onSimulate}>{p.simulated ? mn.menu.stopSimulate : mn.menu.simulate}</DropdownMenuItem>
            <DropdownMenuItem onClick={p.onHidePanels}>
              {mn.menu.hidePanels}
              <Kbd className="ml-auto">⌘B</Kbd>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={p.onLogout}>{mn.menu.logout}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
