import { ArrowUp } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import type { BotId, BotState } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { parseMention } from './mention'

export interface ComposerProps {
  placeholder: string
  onSend: (bot: BotId | 'team', text: string) => void
  /** When set, everything goes to this bot (a bot's own chat). */
  bot?: BotId
  /** The bots @ can name; defaults to none. */
  bots?: BotState[]
  className?: string
  autoFocus?: boolean
}

/** Same habits as Grok: Enter sends, Shift+Enter adds a line, @ picks a bot. */
export function Composer({ placeholder, onSend, bot, bots = [], className, autoFocus }: ComposerProps) {
  const [text, setText] = useState('')
  const submit = () => {
    if (!text.trim()) return
    const target = bot ? { bot, text: text.trim() } : parseMention(text, bots)
    if (!target.text) return
    onSend(target.bot, target.text)
    setText('')
  }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }
  return (
    <div className={cn('flex items-end gap-2', className)}>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={placeholder}
        rows={1}
        autoFocus={autoFocus}
        className="max-h-36 min-h-10 resize-none border-0 bg-transparent px-3 py-2.5 text-[15px] shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      <Button type="button" size="icon" className="mb-0.5 shrink-0 rounded-full" onClick={submit} disabled={!text.trim()} aria-label={mn.composer.send}>
        <ArrowUp className="size-4" strokeWidth={2.25} />
      </Button>
    </div>
  )
}
