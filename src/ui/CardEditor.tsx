import { useEffect, useState } from 'react'
import type { Card } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { mn } from '@/i18n/mn'
import { FIELDS, parseUsd } from './cardFields'

/** Edit the business card any time after onboarding. */
export function CardEditor({ open, card, onSave, onOpenChange }: { open: boolean; card: Card; onSave: (facts: Partial<Card>) => Promise<void> | void; onOpenChange: (open: boolean) => void }) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) setValues(Object.fromEntries(Object.values(FIELDS).map((f) => [f.key, card[f.key] === undefined ? '' : String(card[f.key])])))
  }, [open, card])
  const save = async () => {
    const facts: Partial<Card> = {}
    for (const f of Object.values(FIELDS)) {
      const raw = (values[f.key] ?? '').trim()
      if (f.kind === 'usd') {
        if (raw === '') continue
        const n = parseUsd(raw)
        if (n === null) return setError(`${f.label}: ${mn.onboarding.notNumber}`)
        ;(facts as Record<string, unknown>)[f.key] = n
      } else (facts as Record<string, unknown>)[f.key] = raw
    }
    setError(null)
    await onSave(facts)
    onOpenChange(false)
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-[min(420px,92vw)] flex-col gap-0 p-0 sm:max-w-none">
        <SheetHeader className="border-b border-border p-5">
          <SheetTitle>{mn.card.title}</SheetTitle>
          <SheetDescription>{mn.card.description}</SheetDescription>
        </SheetHeader>
        <form
          className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          {Object.values(FIELDS).map((f) => (
            <div key={f.key}>
              <label htmlFor={`edit-${f.key}`} className="text-sm font-medium">
                {f.label}
              </label>
              <Input id={`edit-${f.key}`} value={values[f.key] ?? ''} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} placeholder={f.placeholder} inputMode={f.kind === 'usd' ? 'decimal' : 'text'} className="mt-1.5 h-10" />
            </div>
          ))}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full">
            {mn.card.save}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}
