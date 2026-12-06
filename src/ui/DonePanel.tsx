import { ArrowRight } from 'lucide-react'
import { botInfo } from '@shared/bots'
import type { Snapshot, Task } from '@shared/protocol'
import { ScrollArea } from '@/components/ui/scroll-area'
import { mn } from '@/i18n/mn'
import { BotAvatar } from './BotAvatar'

const startOfDay = (t: number) => new Date(new Date(t).toDateString()).getTime()
const hhmm = (t: number) => new Date(t).toLocaleTimeString('mn-MN', { hour: '2-digit', minute: '2-digit', hour12: false })

function groups(tasks: Task[], now: number): [string, Task[]][] {
  const today = startOfDay(now)
  const yesterday = today - 86_400_000
  const out: Record<string, Task[]> = {}
  for (const t of tasks) {
    const label = t.updatedAt >= today ? mn.done.today : t.updatedAt >= yesterday ? mn.done.yesterday : mn.done.earlier
    ;(out[label] ??= []).push(t)
  }
  return [mn.done.today, mn.done.yesterday, mn.done.earlier].filter((l) => out[l]).map((l) => [l, out[l]])
}

/** Finished work, newest first, grouped by day; the done tray and the phone's tab hold it and give it its title. */
export function DonePanel({ snapshot, now, onOpen }: { snapshot: Snapshot; now: number; onOpen: (t: Task) => void }) {
  const done = snapshot.tasks.filter((t) => t.status === 'done').sort((a, b) => b.updatedAt - a.updatedAt)
  const name = (id: string) => botInfo(id, snapshot.bots.find((b) => b.id === id)).nameMn
  return (
    <section aria-label={mn.done.title} className="flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <div className="px-3 pb-4">
          {done.length === 0 && <p className="px-1 py-2 text-sm text-muted-foreground">{mn.done.empty}</p>}
          {groups(done, now).map(([label, items]) => (
            <div key={label}>
              <h3 className="px-1 pt-3 pb-1 text-xs font-semibold text-muted-foreground">{label}</h3>
              <ul className="space-y-0.5">
                {items.map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => onOpen(t)} className="flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-colors duration-150 hover:bg-secondary/80">
                      <BotAvatar id={t.bot} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">{name(t.bot)}</span>
                          <span className="tabular-nums">{hhmm(t.updatedAt)}</span>
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-sm leading-snug [overflow-wrap:anywhere]">{t.title}</span>
                        {t.handoffTo && (
                          <span className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <ArrowRight className="size-3" aria-hidden />
                            {mn.done.handoff(name(t.handoffTo))}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </ScrollArea>
    </section>
  )
}
