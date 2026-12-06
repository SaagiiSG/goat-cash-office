import { Film, Play } from 'lucide-react'
import { botInfo } from '@shared/bots'
import type { BotId, Snapshot, Task } from '@shared/protocol'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from '@/components/ui/command'
import { mn } from '@/i18n/mn'
import { BotAvatar } from './BotAvatar'

export interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  snapshot: Snapshot
  onBot: (id: BotId) => void
  onTask: (t: Task) => void
  onFilm: () => void
  onSimulate: () => void
  simulated: boolean
}

/** ⌘K, like Grok: jump to any bot, task or result. */
export function CommandPalette(p: CommandPaletteProps) {
  const run = (fn: () => void) => () => {
    p.onOpenChange(false)
    fn()
  }
  return (
    <CommandDialog open={p.open} onOpenChange={p.onOpenChange} title={mn.search.button} description={mn.search.placeholder}>
      <CommandInput placeholder={mn.search.placeholder} />
      <CommandList>
        <CommandEmpty>{mn.search.empty}</CommandEmpty>
        <CommandGroup heading={mn.search.bots}>
          {p.snapshot.bots.map((s, i) => {
            const b = botInfo(s.id, s)
            return (
              <CommandItem key={b.id} value={`${b.nameMn} ${b.nameEn} ${b.roleMn} ${b.team}`} onSelect={run(() => p.onBot(b.id))}>
                <BotAvatar id={b.id} size="sm" />
                <span className="truncate">{b.nameMn}</span>
                <span className="truncate text-muted-foreground">{b.roleMn}</span>
                {i < 9 && <CommandShortcut>⌘{i + 1}</CommandShortcut>}
              </CommandItem>
            )
          })}
        </CommandGroup>
        {p.snapshot.tasks.length > 0 && (
          <CommandGroup heading={mn.search.tasks}>
            {p.snapshot.tasks.slice(0, 40).map((t) => (
              <CommandItem key={t.id} value={`${t.title} ${botInfo(t.bot, p.snapshot.bots.find((x) => x.id === t.bot)).nameMn} ${t.id}`} onSelect={run(() => p.onTask(t))}>
                <BotAvatar id={t.bot} size="sm" />
                <span className="truncate">{t.title}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading={mn.search.actions}>
          <CommandItem value={mn.film.on} onSelect={run(p.onFilm)}>
            <Film className="size-4" />
            {mn.film.on}
          </CommandItem>
          <CommandItem value={mn.menu.simulate} onSelect={run(p.onSimulate)}>
            <Play className="size-4" />
            {p.simulated ? mn.menu.stopSimulate : mn.menu.simulate}
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
