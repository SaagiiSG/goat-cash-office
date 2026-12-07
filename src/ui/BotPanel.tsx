import { Armchair, ArrowUp, CircleDot, ExternalLink, Info, UserMinus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { botInfo, teamKey } from '@shared/bots'
import type { BotId, ChatMessage, FeedItem, Snapshot, Task } from '@shared/protocol'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { displayStatus, talkInGrok } from '@/state/derive'
import { BotAvatar } from './BotAvatar'
import { Composer } from './Composer'
import { grokPromptUrl } from './grokLink'

export interface BotPanelProps {
  snapshot: Snapshot
  bot: BotId
  now: number
  /** The layout's team → wing room; "Багтай суух" shows only when the bot's team has a wing. */
  roomOfTeam: Record<string, string>
  /** Talks to the bot: through its office inbox, or its Grok chat if it has none (an answer carries its question id). */
  onTalk: (bot: BotId, text: string, questionId?: string) => void
  onSit: (roomId: string) => void
  /** Left out while a simulation runs: a simulated bot's id may be a real bot's, and removing deletes it for real. */
  onRemove?: (bot: BotId) => void
  onRetry: (messageId: string) => void
  onClose: () => void
}

type Entry = { kind: 'msg'; at: number; msg: ChatMessage } | { kind: 'step'; at: number; item: FeedItem }

/** A waiting question with its answers. Without `onOpenBot` (inside the bot's own panel) it leaves out the bot's name. */
export function WaitingCard({ task, grokId, onAnswer, onOpenBot }: { task: Task; grokId?: string; onAnswer: (bot: BotId, text: string, questionId: string) => void; onOpenBot?: (id: BotId) => void }) {
  const [reply, setReply] = useState('')
  const [answered, setAnswered] = useState<string | null>(null)
  const q = task.question!
  const info = botInfo(task.bot)
  // One answer per question: a double tap would start the bot twice. A new question id unlocks the card.
  const locked = answered === q.id
  const send = (text: string) => {
    if (locked || !text.trim()) return
    setAnswered(q.id)
    onAnswer(task.bot, text.trim(), q.id)
    setReply('')
  }
  return (
    <li className="rounded-xl border border-status-waiting/40 bg-waiting-tint p-3">
      {onOpenBot && (
        <button type="button" onClick={() => onOpenBot(task.bot)} className="mb-2 flex items-center gap-2.5 text-left">
          <BotAvatar id={task.bot} status="waiting" size="sm" />
          <span className="text-sm font-semibold">{info.nameMn}</span>
        </button>
      )}
      <p className="text-[15px] leading-snug [overflow-wrap:anywhere]">{q.text}</p>
      {q.approveInGrok && grokId ? (
        <div className="mt-2.5">
          <a href={grokPromptUrl(grokId, mn.now.grokApproval(q.text, task.id))} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: 'sm' }), 'rounded-full')}>
            <ExternalLink aria-hidden />
            {mn.now.openInGrok}
          </a>
          <p className="mt-1.5 text-xs text-muted-foreground">{mn.now.openInGrokHint}</p>
        </div>
      ) : q.approveInGrok ? (
        <p className="mt-2.5 flex items-start gap-2 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {mn.now.approveInGrok}
        </p>
      ) : (
        <>
          {q.options && q.options.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {q.options.map((o) => (
                <Button key={o} type="button" size="sm" variant="outline" className="rounded-full bg-card" disabled={locked} onClick={() => send(o)}>
                  {o}
                </Button>
              ))}
            </div>
          )}
          <form
            className="mt-2.5 flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              send(reply)
            }}
          >
            <Input value={reply} onChange={(e) => setReply(e.target.value)} disabled={locked} placeholder={locked ? mn.now.answered : mn.now.answerPlaceholder} aria-label={mn.now.answerPlaceholder} className="h-8 bg-card" />
            <Button type="submit" size="icon-sm" variant="secondary" disabled={locked || !reply.trim()} aria-label={mn.now.send}>
              <ArrowUp className="size-3.5" />
            </Button>
          </form>
        </>
      )}
    </li>
  )
}

function RemoveButton({ name, onConfirm }: { name: string; onConfirm: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button type="button" size="sm" variant="ghost" className="rounded-full text-muted-foreground" />}>
        <UserMinus aria-hidden />
        {mn.panel.remove}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{mn.panel.removeTitle}</AlertDialogTitle>
          <AlertDialogDescription>{mn.panel.removeBody(name)}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{mn.panel.cancel}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              setOpen(false)
              onConfirm()
            }}
          >
            {mn.panel.removeConfirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** One bot, opened (spec §9): who it is, what it's on, its question, its thread of steps and messages, and talking to it. */
export function BotPanel({ snapshot, bot, now, roomOfTeam, onTalk, onSit, onRemove, onRetry, onClose }: BotPanelProps) {
  const state = snapshot.bots.find((b) => b.id === bot)
  const info = botInfo(bot, state)
  const d = state ? displayStatus(state, now) : 'idle'
  const room = state && roomOfTeam[teamKey(state.team)]
  const mineTasks = snapshot.tasks.filter((t) => t.bot === bot && t.status !== 'done')
  const task = mineTasks.reduce<Task | undefined>((a, t) => (!a || t.updatedAt >= a.updatedAt ? t : a), undefined)
  const questions = mineTasks.filter((t) => t.status === 'waiting' && t.question)

  const mine = (m: ChatMessage) => m.bot === bot || m.from === bot || (bot === 'lead' && m.bot === 'team')
  // A teammate may answer for this bot (the Lead often does); the answer belongs where the member asked.
  const asked = new Set(snapshot.messages.filter((m) => m.from === 'member' && mine(m)).map((m) => m.id))
  const entries: Entry[] = [
    ...snapshot.messages.filter((m) => mine(m) || (m.replyTo !== undefined && asked.has(m.replyTo))).map((msg) => ({ kind: 'msg' as const, at: msg.at, msg })),
    // a waiting question shows once, as its card above the thread
    ...snapshot.feed.filter((f) => f.bot === bot && f.kind !== 'reply' && f.kind !== 'waiting' && f.text).map((item) => ({ kind: 'step' as const, at: item.at, item })),
  ].sort((a, b) => a.at - b.at)
  const lastMember = [...entries].reverse().find((e) => e.kind === 'msg' && e.msg.from === 'member')
  const awaiting = lastMember?.kind === 'msg' && lastMember.msg.state === 'sent' && !entries.some((e) => e.kind === 'msg' && e.msg.from !== 'member' && e.at > lastMember.at)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Block body on purpose: Chrome's scrollIntoView returns a Promise, and React would call a returned value as cleanup.
    end.current?.scrollIntoView?.({ block: 'end' })
  }, [entries.length])

  return (
    <section aria-label={info.nameMn} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-start gap-3 px-4 pt-4">
        <BotAvatar id={bot} status={d} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate leading-tight font-semibold">{info.nameMn}</h2>
          <p className="mt-0.5 flex min-w-0 gap-1 text-xs">
            <span className="truncate text-muted-foreground">{info.team}</span>
            <span className="text-muted-foreground" aria-hidden>·</span>
            <span className={cn('shrink-0', d === 'waiting' ? 'text-status-waiting-fg' : d === 'error' ? 'text-status-error-fg' : 'text-muted-foreground')}>{mn.status[d]}</span>
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon-sm" className="-mt-1 -mr-1.5 text-muted-foreground" onClick={onClose} aria-label={mn.panel.close}>
          <X />
        </Button>
      </div>
      {info.roleMn && <p className="line-clamp-2 px-4 pt-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{info.roleMn}</p>}
      <div className="flex flex-wrap gap-1.5 px-4 pt-3 pb-3">
        {room && (
          <Button type="button" size="sm" variant="secondary" className="rounded-full" onClick={() => onSit(room)}>
            <Armchair aria-hidden />
            {mn.panel.sit}
          </Button>
        )}
        {state && bot !== 'lead' && onRemove && <RemoveButton name={info.nameMn} onConfirm={() => onRemove(bot)} />}
      </div>
      <ScrollArea className="min-h-0 flex-1 border-t border-border">
        <div className="space-y-2 px-4 py-3">
          {task && (
            <div className="mb-3 rounded-xl bg-secondary/60 p-3">
              <p className="text-xs text-muted-foreground">
                {mn.panel.task}
                {task.step && <span className="tabular-nums"> · {mn.now.step(task.step)}</span>}
              </p>
              <p className="mt-0.5 line-clamp-3 text-sm leading-snug font-medium [overflow-wrap:anywhere]">{task.title}</p>
            </div>
          )}
          {questions.length > 0 && (
            <ul className="mb-3 space-y-2">
              {questions.map((t) => (
                <WaitingCard key={t.id} task={t} grokId={state?.grokId} onAnswer={onTalk} />
              ))}
            </ul>
          )}
          {entries.length === 0 && !task && <p className="py-6 text-center text-sm text-muted-foreground">{mn.chat.empty(info.nameMn)}</p>}
          {entries.map((e) =>
            e.kind === 'step' ? (
              <div key={`s${e.item.id}`} className="flex items-start gap-2 text-xs text-muted-foreground">
                <CircleDot className="mt-0.5 size-3 shrink-0" aria-hidden />
                <span className="[overflow-wrap:anywhere]">{e.item.text}</span>
              </div>
            ) : (
              <div key={e.msg.id} className={cn('flex flex-col', e.msg.from === 'member' ? 'items-end' : 'items-start')}>
                {e.msg.from !== 'member' && e.msg.from !== bot && <span className="mb-0.5 px-1 text-xs text-muted-foreground">{botInfo(e.msg.from, snapshot.bots.find((b) => b.id === e.msg.from)).nameMn}</span>}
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
        <Composer placeholder={mn.chat.placeholder(info.nameMn, !!talkInGrok(snapshot, bot))} bot={bot} onSend={(b, text) => onTalk(b as BotId, text)} autoFocus />
      </div>
    </section>
  )
}
