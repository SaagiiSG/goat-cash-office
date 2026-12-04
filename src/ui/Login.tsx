import { LockKeyhole } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { mn } from '@/i18n/mn'

export type LoginResult = 'ok' | 'wrong' | 'locked'

export function Login({ onLogin }: { onLogin: (password: string) => Promise<LoginResult> }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div className="fixed inset-0 grid place-items-center bg-[radial-gradient(120%_90%_at_50%_20%,oklch(0.95_0.02_80),oklch(0.8_0.05_65))] p-4 dark:bg-[radial-gradient(120%_90%_at_50%_20%,oklch(0.28_0.02_60),oklch(0.15_0.012_60))]">
      <form
        aria-label={mn.login.submit}
        className="panel w-full max-w-sm rounded-2xl p-6"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!password) return
          setBusy(true)
          const r = await onLogin(password)
          setBusy(false)
          setError(r === 'wrong' ? mn.login.wrong : r === 'locked' ? mn.login.locked : null)
        }}
      >
        <span className="inline-grid size-10 place-items-center rounded-full bg-secondary">
          <LockKeyhole className="size-5" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">{mn.login.title}</h1>
        <label htmlFor="office-password" className="mt-5 block text-sm font-medium">
          {mn.login.password}
        </label>
        <Input id="office-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5 h-10" aria-invalid={error ? true : undefined} />
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="mt-4 h-10 w-full" disabled={!password || busy}>
          {mn.login.submit}
        </Button>
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">{mn.login.hint}</p>
      </form>
    </div>
  )
}
