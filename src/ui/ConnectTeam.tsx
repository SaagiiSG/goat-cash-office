import { Check, Copy, ExternalLink, RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { botInfo } from '@shared/bots'
import type { Snapshot } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { connectRoles } from '@/state/derive'
import { BotAvatar } from './BotAvatar'
import { grokPromptUrl } from './grokLink'

const RETRY_MS = 300_000

/** True once 5 minutes have passed since the last connect click. A timer runs only while that moment is still ahead. */
function useRetryDue(startedAt: number | undefined): boolean {
  const [now, setNow] = useState(() => Date.now())
  const due = startedAt !== undefined && now >= startedAt + RETRY_MS
  useEffect(() => {
    if (startedAt === undefined || due) return
    const t = window.setTimeout(() => setNow(Date.now()), startedAt + RETRY_MS - Date.now())
    return () => window.clearTimeout(t)
  }, [startedAt, due, now]) // `now` re-arms the timer if it fired a moment early
  return due
}

/** Step 1 for a new office: one button opens the Lead's Grok chat to connect the GOAT team, and each role shows as it checks in. */
export function ConnectTeam({ snapshot, onStart }: { snapshot: Snapshot; onStart: () => Promise<void> }) {
  const roles = connectRoles(snapshot)
  const due = useRetryDue(snapshot.connectStartedAt)
  const [shown, setShown] = useState<string>(mn.connect.trigger)
  const [copied, setCopied] = useState(false)
  const leadGrokId = snapshot.bots.find((b) => b.id === 'lead')?.grokId
  const done = roles.filter((r) => r.connected).length
  if (done === roles.length) return null

  const copy = async (text: string) => {
    setShown(text)
    setCopied(false)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // no clipboard here, or it refused: the text stays on screen to select by hand
    }
  }
  const ask = (text: string, restartClock = true) => {
    // Grok opens inside the click, before anything awaits: popup blockers drop a tab opened later.
    if (leadGrokId) window.open(grokPromptUrl(leadGrokId, text), '_blank', 'noopener')
    else void copy(text)
    if (restartClock) onStart().catch(() => {}) // Grok is open already; a lost click time only means no retry button later
  }

  return (
    <section aria-label={mn.connect.title} className="flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <div className="p-4">
          <div className="flex items-center gap-3">
            <BotAvatar id="lead" status="working" />
            <div>
              <div className="leading-tight font-semibold">{botInfo('lead', snapshot.bots.find((b) => b.id === 'lead')).nameMn}</div>
              <div className="text-xs text-muted-foreground">{mn.connect.step}</div>
            </div>
          </div>
          <h2 className="mt-4 text-base font-semibold">{mn.connect.title}</h2>
          <p className="mt-1 text-sm text-pretty text-muted-foreground">{leadGrokId ? mn.connect.body : mn.connect.noLead}</p>
          {leadGrokId ? (
            <Button type="button" size="lg" className="mt-4 w-full rounded-full" onClick={() => ask(mn.connect.trigger)}>
              <ExternalLink aria-hidden />
              {mn.connect.start}
            </Button>
          ) : (
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-secondary/60 py-1.5 pr-1.5 pl-3">
              {/* a hand copy (Cmd+C) counts as the click too, so the retry still comes 5 minutes later */}
              <span onCopy={() => void onStart().catch(() => {})} className="min-w-0 flex-1 text-sm font-medium select-all [overflow-wrap:anywhere]">
                {shown}
              </span>
              <Button type="button" size="sm" variant="secondary" className="rounded-full" onClick={() => ask(shown)}>
                {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                {copied ? mn.connect.copied : mn.connect.copy}
              </Button>
            </div>
          )}
          <p role="status" className="mt-6 text-xs font-medium text-muted-foreground tabular-nums">
            {mn.connect.count(done, roles.length)}
          </p>
          <ul className="mt-2 space-y-1">
            {roles.map(({ id, connected }) => {
              const bot = snapshot.bots.find((b) => b.id === id)
              const name = botInfo(id, bot).nameMn
              return (
                <li key={id} className="flex min-h-9 items-center gap-2.5">
                  <BotAvatar id={id} size="sm" className={cn(connected ? 'ring-status-live' : 'opacity-50')} />
                  <span className={cn('min-w-0 flex-1 truncate text-sm font-medium', !connected && 'text-muted-foreground')}>{name}</span>
                  {connected ? (
                    <span className="flex items-center gap-1 text-xs text-status-live-fg">
                      <Check className="size-3.5" aria-hidden />
                      {mn.connect.connected}
                    </span>
                  ) : due ? (
                    <Button type="button" size="sm" variant="secondary" className="rounded-full" aria-label={mn.connect.retryLabel(name)} onClick={() => ask(mn.connect.triggerFor(id), false)}>
                      <RotateCw aria-hidden />
                      {mn.connect.retry}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">{bot?.reported && bot.grokId ? mn.connect.noInbox : mn.connect.pending}</span>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </ScrollArea>
    </section>
  )
}
