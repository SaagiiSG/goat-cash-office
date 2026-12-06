import { ArrowLeft, X } from 'lucide-react'
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { botInfo } from '@shared/bots'
import type { BotId, Task } from '@shared/protocol'
import { Button } from '@/components/ui/button'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { useReducedMotion } from '@/lib/useReducedMotion'
import { hasWebGL } from '@/lib/webgl'
import { useIsPhone } from '@/lib/useIsPhone'
import { pickQuality } from '@/scene/quality'
import { useLayout } from '@/scene/building/useLayout'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { PhoneSheet } from './PhoneSheet'
import type { TimeOfDay } from '@/scene/OfficeScene'
import { counts } from '@/state/derive'
import type { OfficeApi } from '@/state/useOffice'
import { TetherLine } from './ar/TetherLine'
import { BotPanel } from './BotPanel'
import { CardEditor } from './CardEditor'
import { missingSteps } from './cardFields'
import { CommandPalette } from './CommandPalette'
import { Composer } from './Composer'
import { DonePanel } from './DonePanel'
import { grokPromptUrl } from './grokLink'
import { TeamList } from './TeamList'
import { Login } from './Login'
import { NowPanel } from './NowPanel'
import { NoWebGL } from './NoWebGL'
import { Onboarding } from './Onboarding'
import { ResultReader } from './ResultReader'
import { useShortcuts } from './shortcuts'
import { TopBar } from './TopBar'

const NO_BOTS: never[] = []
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

function useWindowHeight() {
  const [h, setH] = useState(() => window.innerHeight)
  useEffect(() => {
    const on = () => setH(window.innerHeight)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return h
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
  const phone = useIsPhone()
  const winH = useWindowHeight()
  const quality = useMemo(
    () => pickQuality({ width: window.innerWidth, dpr: window.devicePixelRatio, cores: navigator.hardwareConcurrency || undefined, reducedMotion }),
    [phone, reducedMotion], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const sheetH = Math.round(winH * 0.55)
  // dev-only: /?ui&bot=<id> starts with that bot's panel open, &time=day|evening|night fixes the light, for screenshots
  const dev = import.meta.env.DEV ? new URLSearchParams(location.search) : null
  const [chatBot, setChatBot] = useState<BotId | null>(() => dev?.get('bot') ?? null)
  const [reader, setReader] = useState<Task | null>(null)
  const [palette, setPalette] = useState(false)
  const [film, setFilm] = useState(false)
  const [locked, setLocked] = useState(false)
  const [panels, setPanels] = useState(true)
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(() => (dev?.get('time') as TimeOfDay | null) ?? 'now')
  const [editCard, setEditCard] = useState(false)
  // dev-only: /?ui&seat=<room id> starts seated, for screenshots of the real interface
  const [seatRoomId, setSeatRoomId] = useState<string | null>(() => dev?.get('seat') ?? null)
  const snapshot = api.snapshot
  const layout = useLayout(snapshot?.bots ?? NO_BOTS)
  // Seat view ends when its room goes (its team left); only rooms with a table for the member can be entered.
  const seatable = (id: string) => !!layout.rooms.find((r) => r.id === id)?.memberView
  if (seatRoomId && !seatable(seatRoomId)) setSeatRoomId(null)
  const sitAt = (id: string) => {
    if (!film && seatable(id)) setSeatRoomId((cur) => (cur === id ? null : id))
  }
  const startFilm = useCallback(() => {
    setFilm(true)
    setSeatRoomId(null)
  }, [])

  const waiting = snapshot ? counts(snapshot, now).waiting : 0
  useEffect(() => {
    document.title = waiting > 0 ? `(${waiting}) ${mn.appName}` : mn.appName
  }, [waiting])

  const openBot = useCallback((id: BotId) => {
    setChatBot((cur) => (cur === id ? null : id))
    setReader(null)
  }, [])
  // Talking happens in Grok: the bot's own chat opens with the text typed in, so every Grok tool and approval works
  // there, and the bot's reports show here. A bot without a saved Grok link still gets the old office chat.
  const talk = useCallback((b: BotId | 'team', t: string, questionId?: string) => {
    const grokId = snapshot?.bots.find((x) => x.id === (b === 'team' ? 'lead' : b))?.grokId
    if (!grokId) return void api.send(b, t, questionId)
    const question = questionId ? snapshot?.tasks.find((x) => x.question?.id === questionId)?.question?.text : undefined
    window.open(grokPromptUrl(grokId, question ? mn.now.grokAnswer(question, t) : t), '_blank', 'noopener')
  }, [api, snapshot])
  // The Lead answers for the team, so a team message opens the Lead's panel.
  const sendAndOpen = useCallback((b: BotId | 'team', t: string) => {
    talk(b, t)
    setChatBot(b === 'team' ? 'lead' : b)
  }, [talk])
  const removeBot = async (id: BotId) => {
    if (await api.removeBot(id)) setChatBot((cur) => (cur === id ? null : cur))
    else toast.error(mn.panel.removeFailed)
  }
  const panelRef = useRef<HTMLElement>(null)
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
        if (chatBot) return setChatBot(null)
        setSeatRoomId(null)
      },
    }),
    [palette, reader, film, chatBot],
  )
  const botIds = useMemo(() => snapshot?.bots.map((b) => b.id) ?? [], [snapshot?.bots])
  useShortcuts(shortcuts, botIds)

  if (api.connection === 'login') return <Login onLogin={api.login} />
  if (!snapshot) return <div className="fixed inset-0 bg-background" aria-busy="true" />

  const showPanels = panels && !film
  const insets = phone ? { left: 0, right: 0, top: 64, bottom: sheetH } : showPanels ? { left: 332, right: 372, top: 72, bottom: 92 } : { left: 0, right: 0, top: 72, bottom: 0 }
  return (
    <div className="fixed inset-0 overflow-hidden bg-background text-foreground">
      <div className={cn('absolute inset-0 isolate transition-[clip-path] duration-500 ease-out', film && '[clip-path:inset(0_calc(50%-28.125vh)_0_calc(50%-28.125vh))]')}>
        {webgl ? (
          <SceneBoundary>
            <Suspense fallback={null}>
              <OfficeScene
                snapshot={snapshot}
                layout={layout}
                timeOfDay={timeOfDay}
                quality={quality.level}
                focus={chatBot ?? undefined}
                filmMode={film}
                locked={locked}
                reducedMotion={reducedMotion}
                insets={insets}
                seatRoomId={seatRoomId}
                onBotClick={openBot}
                onDoorClick={sitAt}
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

      {seatRoomId && !film && (
        <Button type="button" variant="secondary" size="lg" className={cn('panel absolute z-20 rounded-full', phone ? 'top-16 left-4' : showPanels ? 'top-20 left-[332px]' : 'top-20 left-4')} onClick={() => setSeatRoomId(null)}>
          <ArrowLeft className="size-4" />
          {mn.seat.back}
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
          onFilm={startFilm}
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

      {phone && !film && (
        <PhoneSheet
          snapshot={snapshot}
          now={now}
          heightPx={sheetH}
          onAnswer={talk}
          onOpenBot={(id) => setChatBot(id)}
          onOpenTask={openTask}
          onSend={sendAndOpen}
          top={snapshot.onboarding !== 'done' && missingSteps(snapshot.card).length > 0 ? <Onboarding snapshot={snapshot} onSave={api.saveFacts} onStart={() => void api.startOnboarding()} /> : undefined}
        />
      )}
      {phone && (
        <Sheet open={chatBot !== null} onOpenChange={(open) => !open && setChatBot(null)}>
          <SheetContent side="bottom" showCloseButton={false} className="flex h-[92dvh] flex-col gap-0 rounded-t-3xl p-0">
            <SheetTitle className="sr-only">{chatBot && botInfo(chatBot, snapshot.bots.find((b) => b.id === chatBot)).nameMn}</SheetTitle>
            {chatBot && <BotPanel snapshot={snapshot} bot={chatBot} now={now} roomOfTeam={layout.roomOfTeam} onTalk={talk} onSit={sitAt} onRemove={removeBot} onRetry={(id) => void api.retry(id)} onClose={() => setChatBot(null)} />}
          </SheetContent>
        </Sheet>
      )}

      {!phone && <aside
        className={cn(
          'panel absolute top-20 bottom-24 left-4 z-10 flex w-[300px] flex-col rounded-2xl transition-[opacity,translate] duration-200 ease-out',
          !showPanels && 'pointer-events-none -translate-x-4 opacity-0',
        )}
      >
        <TeamList snapshot={snapshot} now={now} active={chatBot} onOpen={openBot} />
        <DonePanel snapshot={snapshot} now={now} onOpen={setReader} />
      </aside>}

      {!phone && showPanels && chatBot && <TetherLine bot={chatBot} panel={panelRef} free={insets} />}
      {!phone && <aside
        ref={panelRef}
        className={cn(
          chatBot ? 'dark glass' : 'panel',
          'absolute top-20 right-4 bottom-24 z-10 flex w-[340px] flex-col rounded-2xl transition-[opacity,translate] duration-200 ease-out',
          !showPanels && 'pointer-events-none translate-x-4 opacity-0',
        )}
      >
        {snapshot.onboarding !== 'done' && missingSteps(snapshot.card).length > 0 && !chatBot ? (
          <Onboarding snapshot={snapshot} onSave={api.saveFacts} onStart={() => void api.startOnboarding()} />
        ) : chatBot ? (
          <BotPanel snapshot={snapshot} bot={chatBot} now={now} roomOfTeam={layout.roomOfTeam} onTalk={talk} onSit={sitAt} onRemove={removeBot} onRetry={(id) => void api.retry(id)} onClose={() => setChatBot(null)} />
        ) : (
          <NowPanel snapshot={snapshot} now={now} onAnswer={talk} onOpenBot={openBot} showTeam={false} />
        )}
      </aside>}

      {!phone && <div className={cn('panel absolute bottom-5 left-1/2 z-10 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl p-1.5 transition-opacity duration-200', !showPanels && 'pointer-events-none opacity-0')}>
        <Composer placeholder={mn.composer.placeholder} bots={snapshot.bots} onSend={sendAndOpen} />
      </div>}

      <ResultReader task={reader} onClose={() => setReader(null)} />
      <CardEditor open={editCard} card={snapshot.card} onSave={api.saveFacts} onOpenChange={setEditCard} />
      <CommandPalette
        open={palette}
        onOpenChange={setPalette}
        snapshot={snapshot}
        onBot={(id) => setChatBot(id)}
        onTask={openTask}
        onFilm={startFilm}
        onSimulate={() => (api.simulated ? api.stopSimulation() : api.startSimulation())}
        simulated={api.simulated}
      />
    </div>
  )
}
