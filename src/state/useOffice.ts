import { useCallback, useEffect, useRef, useState } from 'react'
import type { BotId, Card, ChatMessage, LiveEvent, Snapshot } from '@shared/protocol'
import { applyEvent, emptySnapshot } from './reducer'
import { shiftEvent, simulateDay } from './simulate'

export type Connection = 'connecting' | 'live' | 'offline' | 'login'

export interface OfficeApi {
  snapshot: Snapshot | null
  connection: Connection
  simulated: boolean
  send(bot: BotId | 'team', text: string, replyTo?: string): Promise<void>
  retry(id: string): Promise<void>
  /** true once the office has removed the bot; false on a refused request or a network error. */
  removeBot(id: string): Promise<boolean>
  saveFacts(f: Partial<Card>): Promise<void>
  startOnboarding(): Promise<void>
  /** Saves the connect click, so the per-role retry shows 5 minutes later on every device. */
  startConnect(): Promise<void>
  login(password: string): Promise<'ok' | 'wrong' | 'locked'>
  logout(): Promise<void>
  startSimulation(): void
  stopSimulation(): void
}

const json = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

export function useOffice(): OfficeApi {
  const [real, setReal] = useState<Snapshot | null>(null)
  const [sim, setSim] = useState<Snapshot | null>(null)
  const [connection, setConnection] = useState<Connection>('connecting')
  const [attempt, setAttempt] = useState(0)
  const timers = useRef<number[]>([])

  const apply = useCallback((e: LiveEvent) => setReal((s) => applyEvent(s ?? emptySnapshot(), e)), [])

  useEffect(() => {
    let closed = false
    let retryTimer: number | undefined
    const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/live`)
    ws.onopen = () => setConnection('live')
    ws.onmessage = (m) => apply(JSON.parse(m.data as string) as LiveEvent)
    ws.onclose = async () => {
      if (closed) return
      // A browser WebSocket can't see the 401, so ask a member-only route whether we're logged in.
      const probe = await fetch('/api/card').catch(() => null)
      if (probe?.status === 401) return setConnection('login')
      setConnection('offline')
      retryTimer = window.setTimeout(() => setAttempt((a) => a + 1), Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)))
    }
    return () => {
      closed = true
      window.clearTimeout(retryTimer)
      ws.close()
    }
  }, [attempt, apply])

  const send = useCallback(async (bot: BotId | 'team', text: string, replyTo?: string) => {
    const res = await fetch('/api/chat', json({ bot, text, ...(replyTo ? { replyTo } : {}) }))
    if (res.ok) apply({ type: 'message', message: (await res.json()) as ChatMessage })
  }, [apply])

  const retry = useCallback(async (id: string) => {
    const res = await fetch('/api/chat/retry', json({ id }))
    if (res.ok) apply({ type: 'message', message: (await res.json()) as ChatMessage })
  }, [apply])

  const removeBot = useCallback(async (id: string) => {
    const res = await fetch(`/api/bots/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => null)
    if (res?.ok) apply({ type: 'bot-removed', id })
    return !!res?.ok
  }, [apply])

  const saveFacts = useCallback(async (facts: Partial<Card>) => {
    const res = await fetch('/api/card', { ...json({ facts }), method: 'PUT' })
    if (res.ok) {
      const { card, tier } = (await res.json()) as Pick<Snapshot, 'card' | 'tier'>
      apply({ type: 'card', card, tier })
    }
  }, [apply])

  const startOnboarding = useCallback(async () => {
    await fetch('/api/onboarding/start', json({}))
  }, [])

  const startConnect = useCallback(async () => {
    const res = await fetch('/api/connect/start', json({})).catch(() => null)
    if (res?.ok) apply({ type: 'connect', startedAt: ((await res.json()) as { startedAt: number }).startedAt })
  }, [apply])

  const login = useCallback(async (password: string) => {
    const res = await fetch('/api/login', json({ password }))
    if (res.ok) {
      setConnection('connecting')
      setAttempt((a) => a + 1)
      return 'ok' as const
    }
    return res.status === 429 ? ('locked' as const) : ('wrong' as const)
  }, [])

  const logout = useCallback(async () => {
    await fetch('/api/logout', { method: 'POST' })
    setConnection('login')
  }, [])

  const stopSimulation = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
    setSim(null)
  }, [])

  const startSimulation = useCallback(() => {
    stopSimulation()
    const t0 = Date.now()
    setSim(real ?? emptySnapshot())
    for (const step of simulateDay(t0 % 1000)) {
      timers.current.push(window.setTimeout(() => setSim((s) => (s ? applyEvent(s, shiftEvent(step.event, t0)) : s)), step.atMs))
    }
  }, [real, stopSimulation])

  useEffect(() => stopSimulation, [stopSimulation])

  // Real events keep landing in `real` while a simulation plays, so nothing is lost when it stops.
  return { snapshot: sim ?? real, connection, simulated: sim !== null, send, retry, removeBot, saveFacts, startOnboarding, startConnect, login, logout, startSimulation, stopSimulation }
}
