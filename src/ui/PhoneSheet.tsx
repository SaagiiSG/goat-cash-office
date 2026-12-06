import type { BotId, Snapshot, Task } from '@shared/protocol'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { mn } from '@/i18n/mn'
import { counts } from '@/state/derive'
import { Roster } from './ar/RosterRail'
import { WaitingStack } from './ar/WaitingStack'
import { Composer } from './Composer'
import { DonePanel } from './DonePanel'

export interface PhoneSheetProps {
  snapshot: Snapshot
  now: number
  heightPx: number
  active: BotId | null
  onOpenBot: (id: BotId) => void
  onOpenTask: (t: Task) => void
  onSend: (bot: BotId | 'team', text: string) => void
  top?: React.ReactNode
}

/** Phones: the office (with its tags) stays on top; the roster, the waiting bots and the done work share one sheet's tabs. */
export function PhoneSheet({ snapshot, now, heightPx, active, onOpenBot, onOpenTask, onSend, top }: PhoneSheetProps) {
  const c = counts(snapshot, now)
  return (
    <div className="dark glass absolute inset-x-0 bottom-0 z-10 flex flex-col rounded-t-3xl border-b-0 pb-[env(safe-area-inset-bottom)]" style={{ height: heightPx }}>
      <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-foreground/20" aria-hidden />
      {top ?? (
        <Tabs defaultValue={c.waiting > 0 ? 'waiting' : 'team'} className="flex min-h-0 flex-1 flex-col gap-0">
          <TabsList className="mx-3 mt-2 grid h-10 w-[calc(100%-1.5rem)] grid-cols-[1fr_auto_1fr]">
            <TabsTrigger value="team" className="h-8">
              {mn.team.title}
            </TabsTrigger>
            <TabsTrigger value="waiting" className="h-8">
              {mn.waiting.title}
              {c.waiting > 0 && <span className="rounded-full bg-status-waiting px-1.5 text-[11px] leading-4 font-semibold text-black tabular-nums">{c.waiting}</span>}
            </TabsTrigger>
            <TabsTrigger value="done" className="h-8">
              {mn.done.title}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="team" className="min-h-0 flex-1">
            <ScrollArea className="h-full">
              <div className="p-3">
                <Roster snapshot={snapshot} now={now} active={active} onOpen={onOpenBot} rows />
              </div>
            </ScrollArea>
          </TabsContent>
          <TabsContent value="waiting" className="min-h-0 flex-1">
            <ScrollArea className="h-full">
              <WaitingStack snapshot={snapshot} now={now} onOpen={onOpenBot} className="p-3" />
              {c.waiting === 0 && <p className="p-4 text-sm text-muted-foreground">{mn.waiting.empty}</p>}
            </ScrollArea>
          </TabsContent>
          <TabsContent value="done" className="flex min-h-0 flex-1 flex-col">
            <DonePanel snapshot={snapshot} now={now} onOpen={onOpenTask} />
          </TabsContent>
        </Tabs>
      )}
      <div className="border-t border-border p-2">
        <Composer placeholder={mn.composer.placeholder} bots={snapshot.bots} onSend={onSend} />
      </div>
    </div>
  )
}
