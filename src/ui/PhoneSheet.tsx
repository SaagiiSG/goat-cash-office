import { BUILT_IN } from '@shared/bots'
import type { BotId, Snapshot, Task } from '@shared/protocol'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { mn } from '@/i18n/mn'
import { counts, displayStatus } from '@/state/derive'
import { BotAvatar } from './BotAvatar'
import { Composer } from './Composer'
import { DonePanel } from './DonePanel'
import { NowPanel } from './NowPanel'

export interface PhoneSheetProps {
  snapshot: Snapshot
  now: number
  heightPx: number
  onAnswer: (bot: BotId, text: string, questionId: string) => void
  onOpenBot: (id: BotId) => void
  onOpenTask: (t: Task) => void
  onSend: (bot: BotId | 'team', text: string) => void
  top?: React.ReactNode
}

/** Phones: the office stays on top, everything else lives in one sheet with Grok-like tabs. */
export function PhoneSheet({ snapshot, now, heightPx, onAnswer, onOpenBot, onOpenTask, onSend, top }: PhoneSheetProps) {
  const c = counts(snapshot, now)
  const active = snapshot.tasks.filter((t) => t.status !== 'done').length
  return (
    <div className="panel absolute inset-x-0 bottom-0 z-10 flex flex-col rounded-t-3xl pb-[env(safe-area-inset-bottom)]" style={{ height: heightPx }}>
      <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-foreground/20" aria-hidden />
      {top ?? (
        <Tabs defaultValue="now" className="flex min-h-0 flex-1 flex-col gap-0">
          <TabsList className="mx-3 mt-2 grid h-10 w-[calc(100%-1.5rem)] grid-cols-3">
            <TabsTrigger value="now" className="h-8">
              {mn.now.title} · <span className="tabular-nums">{active}</span>
            </TabsTrigger>
            <TabsTrigger value="done" className="h-8">
              {mn.done.title}
            </TabsTrigger>
            <TabsTrigger value="team" className="h-8">
              {mn.now.team}
              {c.waiting > 0 && <span className="ml-1 size-2 rounded-full bg-status-waiting" aria-label={`${c.waiting} ${mn.counts.waiting}`} />}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="now" className="flex min-h-0 flex-1 flex-col">
            <NowPanel snapshot={snapshot} now={now} onAnswer={onAnswer} onOpenBot={onOpenBot} />
          </TabsContent>
          <TabsContent value="done" className="flex min-h-0 flex-1 flex-col">
            <DonePanel snapshot={snapshot} now={now} onOpen={onOpenTask} />
          </TabsContent>
          <TabsContent value="team" className="min-h-0 flex-1">
            <ScrollArea className="h-full">
              <ul className="space-y-0.5 p-3">
                {BUILT_IN.map((b) => {
                  const s = snapshot.bots.find((x) => x.id === b.id)
                  if (!s?.arrived) return null
                  const d = displayStatus(s, now)
                  return (
                    <li key={b.id}>
                      <button type="button" onClick={() => onOpenBot(b.id)} className="flex min-h-11 w-full items-center gap-3 rounded-xl p-2.5 text-left hover:bg-secondary/80">
                        <BotAvatar id={b.id} status={d} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{b.nameMn}</span>
                          <span className="block truncate text-xs text-muted-foreground">{b.roleMn}</span>
                        </span>
                        <span className="text-xs text-muted-foreground">{mn.status[d]}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </ScrollArea>
          </TabsContent>
        </Tabs>
      )}
      <div className="border-t border-border p-2">
        <Composer placeholder={mn.composer.placeholder} bots={snapshot.bots} onSend={onSend} />
      </div>
    </div>
  )
}
