import { ChevronLeft, CircleDot } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { botInfo } from '@shared/bots'
import type { BotId, ChatMessage, FeedItem, Snapshot } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { displayStatus } from '@/state/derive'
import { BotAvatar } from './BotAvatar'
import { Composer } from './Composer'

export interface BotChatProps {
  snapshot: Snapshot
  bot: BotId
  now: number
  onSend: (bot: BotId, text: string) => void
  onRetry: (id: string) => void
  onBack: () => void
}

type Entry = { kind: 'msg'; at: number; msg: ChatMessage } | { kind: 'step'; at: number; item: FeedItem }

/** One bot's conversation, Grok-style: its work steps and your messages in one thread. */
export function BotChat({ snapshot, bot, now, onSend, onRetry, onBack }: BotChatProps) {
  const state = snapshot.bots.find((b) => b.id === bot)
  const info = botInfo(bot, state)
  const d = state ? displayStatus(state, now) : 'idle'
  const mine = (m: ChatMessage) => m.bot === bot || m.from === bot || (bot === 'lead' && m.bot === 'team')
  // A teammate may answer for this bot (the Lead often does); the answer belongs where the member asked.
  const asked = new Set(snapshot.messages.filter((m) => m.from === 'member' && mine(m)).map((m) => m.id))
  const entries: Entry[] = [
    ...snapshot.messages.filter((m) => mine(m) || (m.replyTo !== undefined && asked.has(m.replyTo))).map((msg) => ({ kind: 'msg' as const, at: msg.at, msg })),
    ...snapshot.feed.filter((f) => f.bot === bot && f.kind !== 'reply' && f.text).map((item) => ({ kind: 'step' as const, at: item.at, item })),
  ].sort((a, b) => a.at - b.at)
  const lastMember = [...entries].reverse().find((e) => e.kind === 'msg' && e.msg.from === 'member')
  const awaiting = lastMember?.kind === 'msg' && lastMember.msg.state === 'sent' && !entries.some((e) => e.kind === 'msg' && e.msg.from !== 'member' && e.at > lastMember.at)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Block body on purpose: Chrome's scrollIntoView returns a Promise, and React would call a returned value as cleanup.
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [entries.length])

  return (
    <section aria-label={info.nameMn} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 px-2 pt-2">
        <Button type="button" variant="ghost" size="sm" onClick={onBack} className="text-muted-foreground">
          <ChevronLeft className="size-4" />
          {mn.chat.back}
        </Button>
      </div>
      <div className="flex items-center gap-3 border-b border-border px-4 pt-1 pb-3">
        <BotAvatar id={bot} status={d} />
        <div className="min-w-0">
          <div className="font-semibold leading-tight">{info.nameMn}</div>
          <div className={cn('text-xs', d === 'waiting' ? 'text-status-waiting-fg' : d === 'error' ? 'text-status-error-fg' : 'text-muted-foreground')}>{mn.status[d]}</div>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-2 px-4 py-3">
          {entries.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{mn.chat.empty(info.nameMn)}</p>}
          {entries.map((e) =>
            e.kind === 'step' ? (
              <div key={`s${e.item.id}`} className="flex items-start gap-2 text-xs text-muted-foreground">
                <CircleDot className="mt-0.5 size-3 shrink-0" aria-hidden />
                <span className="[overflow-wrap:anywhere]">{e.item.text}</span>
              </div>
            ) : (
              <div key={e.msg.id} className={cn('flex flex-col', e.msg.from === 'member' ? 'items-end' : 'items-start')}>
                {e.msg.from !== 'member' && e.msg.from !== bot && <span className="mb-0.5 px-1 text-xs text-muted-foreground">{botInfo(e.msg.from).nameMn}</span>}
                <div
                  className={cn(
                    'max-w-[88%] rounded-2xl px-3 py-2 text-[15px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere]',
                    e.msg.from === 'member' ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-secondary text-secondary-foreground',
                    e.msg.state === 'failed' && 'opacity-70',
                  )}
                >
                  {e.msg.text}
                </div>
                {e.msg.state === 'failed' && (
                  <div className="mt-1 flex items-center gap-2 text-xs text-status-error-fg">
                    {mn.chat.failed}
                    <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => onRetry(e.msg.id)}>
                      {mn.chat.retry}
                    </Button>
                  </div>
                )}
              </div>
            ),
          )}
          {awaiting && <p className="text-xs text-muted-foreground motion-safe:animate-pulse">{info.nameMn} {mn.chat.reading}</p>}
          <div ref={end} />
        </div>
      </ScrollArea>
      <div className="border-t border-border p-2">
        <Composer placeholder={mn.chat.placeholder(info.nameMn)} bot={bot} onSend={(b, text) => onSend(b as BotId, text)} autoFocus />
      </div>
    </section>
  )
}
