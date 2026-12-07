import { MessageCircleQuestionMark, UserRound, X } from 'lucide-react'
import { botInfo } from '@shared/bots'
import type { BotId, BotState } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { mn } from '@/i18n/mn'
import { customerStyle } from '@/scene/customerLook'
import type { HallCustomer } from '@/state/derive'

const FIELDS = ['who', 'wants', 'blocks', 'where', 'hook'] as const

export interface CustomerPanelProps {
  customer: HallCustomer
  /** Its place in the hall's list: the badge wears the avatar's colour. */
  index: number
  bots: BotState[]
  now: number
  /** The same talk the bot panel uses: "Судлаачаас асуух" sends the Researcher the ask. Left out, there is no ask. */
  onTalk?: (bot: BotId, text: string) => void
  onClose: () => void
}

/** One customer from the hall, opened: who they are, what they want, what stops them, where they are, what pulls them in. */
export function CustomerPanel({ customer, index, bots, now, onTalk, onClose }: CustomerPanelProps) {
  const style = customerStyle(`${customer.name} ${customer.who ?? ''}`, index)
  const missing = FIELDS.filter((f) => !customer[f]?.trim())
  const author = customer.by && botInfo(customer.by, bots.find((b) => b.id === customer.by)).nameMn
  // the card-only main asks for every profile; a bot's profile with gaps asks for its own
  const ask = customer.by ? mn.customers.askText(customer.name, missing.map((f) => mn.customers[f])) : mn.customers.askText()
  return (
    <section aria-label={customer.name} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-start gap-3 px-4 pt-4">
        <span className="inline-grid size-9 shrink-0 place-items-center rounded-full text-white ring-2 ring-border ring-offset-2 ring-offset-transparent" style={{ backgroundColor: style.body }} aria-hidden>
          <UserRound className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="leading-tight font-semibold [overflow-wrap:anywhere]">{customer.name}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{customer.main ? mn.customerTag : mn.customers.kind}</p>
        </div>
        <Button type="button" variant="ghost" size="icon-sm" className="-mt-1 -mr-1.5 text-muted-foreground" onClick={onClose} aria-label={mn.panel.close}>
          <X />
        </Button>
      </div>
      <p className="px-4 pt-2 pb-3 text-xs text-muted-foreground">{author ? `${author} · ${mn.customers.ago(now - (customer.updatedAt ?? now))}` : mn.customers.fromCard}</p>
      <ScrollArea className="min-h-0 flex-1 border-t border-border">
        <dl className="space-y-3 px-4 py-3">
          {FIELDS.map((f) => (
            <div key={f}>
              <dt className="text-xs text-muted-foreground">{mn.customers[f]}</dt>
              {customer[f]?.trim() ? (
                <dd className="mt-0.5 text-[15px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere]">{customer[f]}</dd>
              ) : (
                <dd className="mt-0.5 text-sm text-muted-foreground/80 italic">{mn.customers.empty}</dd>
              )}
            </div>
          ))}
        </dl>
      </ScrollArea>
      {onTalk && missing.length > 0 && (
        <div className="border-t border-border p-3">
          <Button type="button" size="sm" variant="secondary" className="rounded-full" onClick={() => onTalk('researcher', ask)}>
            <MessageCircleQuestionMark aria-hidden />
            {mn.customers.ask}
          </Button>
          <p className="mt-1.5 text-xs text-muted-foreground">{mn.customers.askHint}</p>
        </div>
      )}
    </section>
  )
}
