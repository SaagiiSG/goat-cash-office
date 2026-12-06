import { Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { botInfo } from '@shared/bots'
import type { Card, Snapshot } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { mn } from '@/i18n/mn'
import { BotAvatar } from './BotAvatar'
import { STEPS, missingSteps, parseUsd } from './cardFields'

export interface OnboardingProps {
  snapshot: Snapshot
  onSave: (facts: Partial<Card>) => Promise<void> | void
  onStart: () => void
  /** How long to wait for the Lead to post what it remembers before asking. */
  leadWaitMs?: number
}

/** The Lead's business-card questions, one at a time; bots read the answers. (Bots arrive by checking in, in ConnectTeam.) */
export function Onboarding({ snapshot, onSave, onStart, leadWaitMs = 45_000 }: OnboardingProps) {
  const started = useRef(false)
  const [waiting, setWaiting] = useState(leadWaitMs > 0)
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const missing = missingSteps(snapshot.card)
  const knowsSomething = Object.keys(snapshot.card).length > 0

  useEffect(() => {
    if (snapshot.onboarding === 'new' && !started.current) {
      started.current = true
      onStart()
    }
  }, [snapshot.onboarding, onStart])

  useEffect(() => {
    if (!waiting) return
    if (knowsSomething) return setWaiting(false)
    const t = window.setTimeout(() => setWaiting(false), leadWaitMs)
    return () => window.clearTimeout(t)
  }, [waiting, knowsSomething, leadWaitMs])

  if (missing.length === 0) return null
  const step = missing[0]
  const lead = botInfo('lead')
  const number = STEPS.indexOf(step) + 1

  const submit = async () => {
    const facts: Partial<Card> = {}
    for (const f of step.fields) {
      const raw = (values[f.key] ?? '').trim()
      if (f.kind === 'usd') {
        const n = parseUsd(raw)
        if (n === null) return setError(mn.onboarding.notNumber)
        ;(facts as Record<string, unknown>)[f.key] = n
      } else {
        if (!raw) return setError(mn.onboarding.required)
        ;(facts as Record<string, unknown>)[f.key] = raw
      }
    }
    setError(null)
    setBusy(true)
    await onSave(facts)
    setBusy(false)
    setValues({})
  }

  return (
    <section aria-label={mn.card.title} className="flex min-h-0 flex-1 flex-col p-4">
      <div className="flex items-center gap-3">
        <BotAvatar id="lead" status="working" />
        <div>
          <div className="font-semibold leading-tight">{lead.nameMn}</div>
          <div className="text-xs text-muted-foreground tabular-nums">{mn.onboarding.progress(number, STEPS.length)}</div>
        </div>
      </div>
      <p className="mt-4 text-[15px] font-medium">{mn.onboarding.hello}</p>
      <p className="mt-1 text-sm text-muted-foreground">{mn.onboarding.intro}</p>
      {waiting ? (
        <div className="mt-6">
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
            {mn.onboarding.checking}
          </p>
          <Button type="button" variant="ghost" size="sm" className="mt-2 -ml-2" onClick={() => setWaiting(false)}>
            {mn.onboarding.skipWait}
          </Button>
        </div>
      ) : (
        <form
          className="mt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {step.fields.map((f, i) => (
            <div key={f.key}>
              <label htmlFor={`fact-${f.key}`} className="text-sm font-medium">
                {f.label}
              </label>
              <Input
                id={`fact-${f.key}`}
                value={values[f.key] ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
                inputMode={f.kind === 'usd' ? 'decimal' : 'text'}
                autoFocus={i === 0}
                className="mt-1.5 h-10 bg-card"
              />
              {f.options && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {f.options.map((o) => (
                    <Button key={o} type="button" size="sm" variant="outline" className="rounded-full bg-card" onClick={() => setValues((v) => ({ ...v, [f.key]: o }))}>
                      {o}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          ))}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <BotAvatar id={step.bot} size="sm" />
              {botInfo(step.bot).nameMn}
            </span>
            <Button type="submit" disabled={busy}>
              {mn.onboarding.next}
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}
