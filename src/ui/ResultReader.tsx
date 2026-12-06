import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { botInfo } from '@shared/bots'
import type { BotState, Task } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { mn } from '@/i18n/mn'
import { BotAvatar } from './BotAvatar'
import { renderMarkdown } from './markdown'

/** A finished task's full result, readable and copyable without leaving the office. */
export function ResultReader({ task, bots, onClose }: { task: Task | null; bots: BotState[]; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    if (!task?.result) return
    await navigator.clipboard.writeText(task.result)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }
  return (
    <Sheet open={task !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="left" className="flex w-[min(560px,92vw)] flex-col gap-0 p-0 sm:max-w-none">
        {task && (
          <>
            <SheetHeader className="border-b border-border p-5">
              <div className="flex items-center gap-2.5">
                <BotAvatar id={task.bot} size="sm" />
                <SheetDescription className="text-sm font-medium">{botInfo(task.bot, bots.find((b) => b.id === task.bot)).nameMn}</SheetDescription>
              </div>
              <SheetTitle className="mt-2 text-lg leading-snug text-balance [overflow-wrap:anywhere]">{task.title}</SheetTitle>
            </SheetHeader>
            <ScrollArea className="min-h-0 flex-1">
              <div className="max-w-[68ch] px-5 py-3 text-[15px]">{task.result ? renderMarkdown(task.result) : <p className="my-2 text-muted-foreground">{mn.done.noResult}</p>}</div>
            </ScrollArea>
            {task.result && (
              <div className="border-t border-border p-4">
                <Button type="button" variant="secondary" onClick={copy}>
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  {copied ? mn.done.copied : mn.done.copy}
                </Button>
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
