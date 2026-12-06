import { ChevronDown, ChevronUp } from 'lucide-react'
import { useState } from 'react'
import type { Snapshot, Task } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { DonePanel } from '../DonePanel'

/** The handle at the bottom ("Дууссан · N") pulls up finished work by day; a result opens in the reader. */
export function DoneTray({ snapshot, now, onOpen, className }: { snapshot: Snapshot; now: number; onOpen: (t: Task) => void; className?: string }) {
  const [open, setOpen] = useState(false)
  // R25: the handle counts today's finished work; the tray lists every day.
  const today = new Date(new Date(now).toDateString()).getTime()
  const n = snapshot.tasks.filter((t) => t.status === 'done' && t.updatedAt >= today).length
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button type="button" variant="ghost" className={cn('dark glass h-8 rounded-t-xl rounded-b-none border-b-0 px-4 text-xs font-semibold', className)} />}>
        {mn.done.title} · <span className="tabular-nums">{n}</span>
        <ChevronUp aria-hidden />
      </SheetTrigger>
      <SheetContent side="bottom" showCloseButton={false} className="dark glass mx-auto w-full data-[side=bottom]:h-[min(60vh,560px)] max-w-xl gap-0 rounded-t-2xl p-0">
        <div className="flex items-center justify-between pt-3 pr-2.5 pl-4">
          <SheetTitle className="text-sm font-semibold">{mn.done.title}</SheetTitle>
          <SheetClose render={<Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={mn.panel.close} />}>
            <ChevronDown />
          </SheetClose>
        </div>
        <DonePanel
          snapshot={snapshot}
          now={now}
          onOpen={(t) => {
            setOpen(false)
            onOpen(t)
          }}
        />
      </SheetContent>
    </Sheet>
  )
}
