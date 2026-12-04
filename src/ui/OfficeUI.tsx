import { X } from 'lucide-react'
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { BotId, Task } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { useReducedMotion } from '@/lib/useReducedMotion'
import { hasWebGL } from '@/lib/webgl'
import type { TimeOfDay } from '@/scene/OfficeScene'
import { counts } from '@/state/derive'
import type { OfficeApi } from '@/state/useOffice'
import { BotChat } from './BotChat'
import { CardEditor } from './CardEditor'
import { missingSteps } from './cardFields'
import { CommandPalette } from './CommandPalette'
import { Composer } from './Composer'
import { DonePanel } from './DonePanel'
import { Login } from './Login'
import { NowPanel } from './NowPanel'
import { NoWebGL } from './NoWebGL'
import { Onboarding } from './Onboarding'
import { ResultReader } from './ResultReader'
import { useShortcuts } from './shortcuts'
import { TopBar } from './TopBar'

const OfficeScene = lazy(() => import('@/scene/OfficeScene').then((m) => ({ default: m.OfficeScene })))

/** If WebGL dies at runtime, fall back to the calm background instead of a blank screen. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <NoWebGL /> : this.props.children
  }
}

function useNow(ms = 15_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}

export function OfficeUI({ api }: { api: OfficeApi }) {
  const now = useNow()
  const reducedMotion = useReducedMotion()
  const webgl = useMemo(() => hasWebGL(), [])
  const [chatBot, setChatBot] = useState<BotId | null>(null)
  const [reader, setReader] = useState<Task | null>(null)
  const [palette, setPalette] = useState(false)
  const [film, setFilm] = useState(false)
  const [locked, setLocked] = useState(false)
  const [panels, setPanels] = useState(true)
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('now')
  const [editCard, setEditCard] = useState(false)
  const snapshot = api.snapshot

  const waiting = snapshot ? counts(snapshot, now).waiting : 0
  useEffect(() => {
    document.title = waiting > 0 ? `(${waiting}) ${mn.appName}` : mn.appName
  }, [waiting])

  const openBot = useCallback((id: BotId) => {
    setChatBot((cur) => (cur === id ? null : id))
    setReader(null)
  }, [])
  const openTask = useCallback((t: Task) => (t.status === 'done' ? setReader(t) : setChatBot(t.bot)), [])
  const shortcuts = useMemo(
    () => ({
      search: () => setPalette(true),
      bot: (id: BotId) => setChatBot(id),
      togglePanels: () => setPanels((v) => !v),
      escape: () => {
        if (palette) return setPalette(false)
        if (reader) return setReader(null)
        if (film) return setFilm(false)
        setChatBot(null)
      },
    }),
    [palette, reader, film],
  )
  useShortcuts(shortcuts)

  if (api.connection === 'login') return <Login onLogin={api.login} />
  if (!snapshot) return <div className="fixed inset-0 bg-background" aria-busy="true" />

  const showPanels = panels && !film
  return (
    <div className="fixed inset-0 overflow-hidden bg-background text-foreground">
      <div className={cn('absolute inset-0 transition-[clip-path] duration-500 ease-out', film && '[clip-path:inset(0_calc(50%-28.125vh)_0_calc(50%-28.125vh))]')}>
        {webgl ? (
          <SceneBoundary>
            <Suspense fallback={null}>
              <OfficeScene
                snapshot={snapshot}
                timeOfDay={timeOfDay}
                quality="high"
                focus={chatBot ?? undefined}
                filmMode={film}
                locked={locked}
                reducedMotion={reducedMotion}
                insets={showPanels ? { left: 332, right: 372, top: 72, bottom: 92 } : { left: 0, right: 0, top: 72, bottom: 0 }}
                onBotClick={openBot}
              />
            </Suspense>
          </SceneBoundary>
        ) : (
          <NoWebGL />
        )}
      </div>

      {film && (
        <Button type="button" variant="secondary" size="sm" className="panel absolute top-4 right-4 z-30 rounded-full" onClick={() => setFilm(false)}>
          <X className="size-4" />
          {mn.film.off}
        </Button>
      )}

      {!film && (
        <TopBar
          snapshot={snapshot}
          now={now}
          connection={api.connection}
          simulated={api.simulated}
          timeOfDay={timeOfDay}
          onTimeOfDay={setTimeOfDay}
          locked={locked}
          onToggleLock={() => setLocked((v) => !v)}
          onFilm={() => setFilm(true)}
          onSearch={() => setPalette(true)}
          onSimulate={() => (api.simulated ? api.stopSimulation() : api.startSimulation())}
          onHidePanels={() => setPanels((v) => !v)}
          onLogout={() => void api.logout()}
          onEditCard={() => setEditCard(true)}
        />
      )}

      {api.connection === 'offline' && !film && (
        <p role="status" className="panel absolute top-18 left-1/2 z-20 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs">
          {mn.offline}
        </p>
      )}

      <aside
        className={cn(
          'panel absolute top-20 bottom-24 left-4 z-10 flex w-[300px] flex-col rounded-2xl transition-[opacity,translate] duration-200 ease-out',
          !showPanels && 'pointer-events-none -translate-x-4 opacity-0',
        )}
      >
        <DonePanel snapshot={snapshot} now={now} onOpen={setReader} />
      </aside>

      <aside
        className={cn(
          'panel absolute top-20 right-4 bottom-24 z-10 flex w-[340px] flex-col rounded-2xl transition-[opacity,translate] duration-200 ease-out',
          !showPanels && 'pointer-events-none translate-x-4 opacity-0',
        )}
      >
        {snapshot.onboarding !== 'done' && missingSteps(snapshot.card).length > 0 && !chatBot ? (
          <Onboarding snapshot={snapshot} onSave={api.saveFacts} onStart={() => void api.startOnboarding()} />
        ) : chatBot ? (
          <BotChat snapshot={snapshot} bot={chatBot} now={now} onSend={(b, t) => void api.send(b, t)} onRetry={(id) => void api.retry(id)} onBack={() => setChatBot(null)} />
        ) : (
          <NowPanel snapshot={snapshot} now={now} onAnswer={(b, t, q) => void api.send(b, t, q)} onOpenBot={openBot} />
        )}
      </aside>

      <div className={cn('panel absolute bottom-5 left-1/2 z-10 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl p-1.5 transition-opacity duration-200', !showPanels && 'pointer-events-none opacity-0')}>
        <Composer placeholder={mn.composer.placeholder} onSend={(b, t) => void api.send(b, t)} />
      </div>

      <ResultReader task={reader} onClose={() => setReader(null)} />
      <CardEditor open={editCard} card={snapshot.card} onSave={api.saveFacts} onOpenChange={setEditCard} />
      <CommandPalette
        open={palette}
        onOpenChange={setPalette}
        snapshot={snapshot}
        onBot={(id) => setChatBot(id)}
        onTask={openTask}
        onFilm={() => setFilm(true)}
        onSimulate={() => (api.simulated ? api.stopSimulation() : api.startSimulation())}
        simulated={api.simulated}
      />
    </div>
  )
}
