import { AlertTriangle, ArrowUp, ExternalLink, Info } from 'lucide-react'
import { useState } from 'react'
import { BUILT_IN, botInfo } from '@shared/bots'
import type { BotId, Snapshot, Task } from '@shared/protocol'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { displayStatus } from '@/state/derive'
import { BotAvatar } from './BotAvatar'
import { grokPromptUrl } from './grokLink'

export interface NowPanelProps {
  snapshot: Snapshot
  now: number
  onAnswer: (bot: BotId, text: string, questionId: string) => void
  onOpenBot: (id: BotId) => void
  /** The desktop shows the team in the left sidebar instead. */
  showTeam?: boolean
}

function WaitingCard({ task, grokId, onAnswer, onOpenBot }: { task: Task; grokId?: string; onAnswer: NowPanelProps['onAnswer']; onOpenBot: NowPanelProps['onOpenBot'] }) {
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
      <button type="button" onClick={() => onOpenBot(task.bot)} className="flex items-center gap-2.5 text-left">
        <BotAvatar id={task.bot} status="waiting" size="sm" />
        <span className="text-sm font-semibold">{info.nameMn}</span>
      </button>
      <p className="mt-2 text-[15px] leading-snug [overflow-wrap:anywhere]">{q.text}</p>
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

function TaskRow({ task, onOpenBot }: { task: Task; onOpenBot: NowPanelProps['onOpenBot'] }) {
  const info = botInfo(task.bot)
  const error = task.status === 'error'
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpenBot(task.bot)}
        className={`flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left transition-colors duration-150 hover:bg-secondary/80 ${error ? 'border border-status-error/40 bg-error-tint' : ''}`}
      >
        <BotAvatar id={task.bot} status={error ? 'error' : 'working'} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-1.5 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{info.nameMn}</span>
            {task.step && <span className="tabular-nums">· {mn.now.step(task.step)}</span>}
          </span>
          <span className="mt-0.5 line-clamp-2 block text-sm leading-snug [overflow-wrap:anywhere]">{task.title}</span>
          {error && (
            <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-status-error-fg">
              <AlertTriangle className="size-3.5" aria-hidden />
              {mn.now.fix}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

/** Right panel: who's on the team, what waits on the member, what's in progress. */
export function NowPanel({ snapshot, now, onAnswer, onOpenBot, showTeam = true }: NowPanelProps) {
  const waiting = snapshot.tasks.filter((t) => t.status === 'waiting' && t.question)
  const ongoing = snapshot.tasks.filter((t) => t.status === 'active' || t.status === 'error')
  return (
    <section aria-label={mn.now.title} className="flex min-h-0 flex-1 flex-col">
      {showTeam && <div className="flex items-center gap-2 px-4 pt-4 pb-3" role="list" aria-label={mn.now.team}>
        {BUILT_IN.map((b) => {
          const state = snapshot.bots.find((x) => x.id === b.id)
          if (!state?.arrived) return null
          const d = displayStatus(state, now)
          return (
            <Tooltip key={b.id}>
              <TooltipTrigger render={<button type="button" role="listitem" onClick={() => onOpenBot(b.id)} aria-label={`${b.nameMn} · ${mn.status[d]}`} className="rounded-full" />}>
                <BotAvatar id={b.id} status={d} size="sm" />
              </TooltipTrigger>
              <TooltipContent>
                {b.nameMn} · {mn.status[d]}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>}
      <ScrollArea className={cn('min-h-0 flex-1', !showTeam && 'pt-3')}>
        <div className="px-3 pb-4">
          {waiting.length > 0 && (
            <>
              <h3 className="px-1 pt-1 pb-2 text-xs font-semibold text-status-waiting-fg">
                {mn.now.waiting} · <span className="tabular-nums">{waiting.length}</span>
              </h3>
              <ul className="space-y-2">
                {waiting.map((t) => (
                  <WaitingCard key={t.id} task={t} grokId={snapshot.bots.find((b) => b.id === t.bot)?.grokId} onAnswer={onAnswer} onOpenBot={onOpenBot} />
                ))}
              </ul>
            </>
          )}
          <h3 className="px-1 pt-4 pb-1.5 text-xs font-semibold text-muted-foreground">
            {mn.now.ongoing} · <span className="tabular-nums">{ongoing.length}</span>
          </h3>
          {ongoing.length ? (
            <ul className="space-y-0.5">
              {ongoing.map((t) => (
                <TaskRow key={t.id} task={t} onOpenBot={onOpenBot} />
              ))}
            </ul>
          ) : (
            <p className="px-1 py-2 text-sm text-muted-foreground">{mn.now.empty}</p>
          )}
        </div>
      </ScrollArea>
    </section>
  )
}
