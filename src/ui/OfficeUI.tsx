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
import { useCoarsePointer } from '@/lib/useCoarsePointer'
import { useIsPhone } from '@/lib/useIsPhone'
import { pickQuality } from '@/scene/quality'
import { useLayout } from '@/scene/building/useLayout'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { PhoneSheet } from './PhoneSheet'
import type { TimeOfDay } from '@/scene/OfficeScene'
import { connectRoles, counts, hallCustomers, talkInGrok } from '@/state/derive'
import type { OfficeApi } from '@/state/useOffice'
import { DoneTray } from './ar/DoneTray'
import { RAIL_EDGE, RosterRail } from './ar/RosterRail'
import { TetherLine } from './ar/TetherLine'
import { WaitingStack } from './ar/WaitingStack'
import { BotPanel } from './BotPanel'
import { CardEditor } from './CardEditor'
import { missingSteps } from './cardFields'
import { CommandPalette } from './CommandPalette'
import { CustomerPanel } from './CustomerPanel'
import { Composer } from './Composer'
import { ConnectTeam } from './ConnectTeam'
import { grokPromptUrl } from './grokLink'
import { Login } from './Login'
import { NoWebGL } from './NoWebGL'
import { Onboarding } from './Onboarding'
import { ResultReader } from './ResultReader'
import { useShortcuts } from './shortcuts'
import { TopBar } from './TopBar'
import { WalkJoystick } from './WalkJoystick'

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
  const touch = useCoarsePointer()
  const winH = useWindowHeight()
  const quality = useMemo(
    () => pickQuality({ width: window.innerWidth, dpr: window.devicePixelRatio, cores: navigator.hardwareConcurrency || undefined, reducedMotion }),
    [phone, reducedMotion], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const sheetH = Math.round(winH * 0.55)
  // dev-only: /?ui&bot=<id> starts with that bot's panel open, &time=day|evening|night fixes the light, for screenshots
  const dev = import.meta.env.DEV ? new URLSearchParams(location.search) : null
  const [chatBot, setChatBot] = useState<BotId | null>(() => dev?.get('bot') ?? null)
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [reader, setReader] = useState<Task | null>(null)
  const [palette, setPalette] = useState(false)
  const [film, setFilm] = useState(false)
  const [locked, setLocked] = useState(false)
  const [panels, setPanels] = useState(true)
  const [rail, setRail] = useState(true)
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(() => (dev?.get('time') as TimeOfDay | null) ?? 'now')
  const [editCard, setEditCard] = useState(false)
  // dev-only: /?ui&seat=<room id> starts seated, &walk[=x,z,yaw,pitch] starts walking, for screenshots of the real interface
  const [seatRoomId, setSeatRoomId] = useState<string | null>(() => dev?.get('seat') ?? null)
  const [walking, setWalking] = useState(() => !!dev?.has('walk'))
  const snapshot = api.snapshot
  const layout = useLayout(snapshot?.bots ?? NO_BOTS)
  // Seat view ends when its room goes (its team left); only rooms with a table for the member can be entered.
  const seatable = (id: string) => !!layout.rooms.find((r) => r.id === id)?.memberView
  if (seatRoomId && !seatable(seatRoomId)) setSeatRoomId(null)
  // One panel at a time: a bot opening closes the customer's, and so does the customer leaving the office.
  const customers = snapshot ? hallCustomers(snapshot) : []
  const customerIndex = customers.findIndex((c) => c.id === customerId)
  if (customerId && (chatBot || customerIndex < 0)) setCustomerId(null)
  // Seat view, film and walking take turns: starting one ends the others.
  const sitAt = (id: string) => {
    if (!film && seatable(id)) setSeatRoomId((cur) => (cur === id ? null : id))
  }
  // The panel's "sit" only ever sits; on a phone its sheet covers the seat view, so it closes.
  const sitFromPanel = (id: string) => {
    if (film || !seatable(id)) return
    setSeatRoomId(id)
    setWalking(false)
    if (phone) setChatBot(null)
  }
  const startFilm = useCallback(() => {
    setFilm(true)
    setSeatRoomId(null)
    setWalking(false)
  }, [])
  const toggleWalk = () => {
    setWalking((v) => !v)
    setSeatRoomId(null)
  }

  const waiting = snapshot ? counts(snapshot, now).waiting : 0
  useEffect(() => {
    document.title = waiting > 0 ? `(${waiting}) ${mn.appName}` : mn.appName
  }, [waiting])

  const openBot = useCallback((id: BotId) => {
    setChatBot((cur) => (cur === id ? null : id))
    setReader(null)
  }, [])
  const openCustomer = useCallback((id: string) => {
    setCustomerId((cur) => (cur === id ? null : id))
    setChatBot(null)
    setReader(null)
  }, [])
  // Talking happens in the office: a bot with an inbox (the team: the Lead's) gets the message there and answers in its
  // panel thread. Grok opens only for a bot without an inbox that has a Grok link, with the text typed in; a bot with
  // neither still gets the office chat. Permission cards open Grok from the question card itself.
  const talk = useCallback((b: BotId | 'team', t: string, questionId?: string) => {
    const grokId = snapshot && talkInGrok(snapshot, b)
    if (!grokId) return void api.send(b, t, questionId)
    // bots pick their own question ids, so two bots on a shared task can pick the same one
    const question = questionId ? snapshot?.tasks.find((x) => x.bot === b && x.question?.id === questionId)?.question?.text : undefined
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
        if (customerId) return setCustomerId(null)
        if (walking) return setWalking(false)
        setSeatRoomId(null)
      },
    }),
    [palette, reader, film, chatBot, customerId, walking],
  )
  const botIds = useMemo(() => snapshot?.bots.map((b) => b.id) ?? [], [snapshot?.bots])
  useShortcuts(shortcuts, botIds)

  if (api.connection === 'login') return <Login onLogin={api.login} />
  if (!snapshot) return <div className="fixed inset-0 bg-background" aria-busy="true" />

  const showPanels = panels && !film
  // Setup comes in order: connect the GOAT team first (not while a simulation plays), then any card facts still missing.
  const connecting = !api.simulated && connectRoles(snapshot).some((r) => !r.connected)
  const onboarding = snapshot.onboarding !== 'done' && missingSteps(snapshot.card).length > 0
  const connectStep = connecting ? <ConnectTeam snapshot={snapshot} onStart={api.startConnect} /> : null
  const setup = connectStep ?? (onboarding ? <Onboarding snapshot={snapshot} onSave={api.saveFacts} onStart={() => void api.startOnboarding()} /> : null)
  const aside = chatBot !== null || customerIndex >= 0 || setup !== null
  // The free area the overview frames: between the rail and the panel (or a margin as wide as the rail), under the top
  // bar, above the message box and the done handle. It doesn't follow the waiting stack, so a bot starting to wait never
  // moves the camera.
  const edge = rail ? RAIL_EDGE : 0
  const insets = phone ? { left: 0, right: 0, top: 64, bottom: sheetH } : showPanels ? { left: edge, right: aside ? 372 : edge, top: 72, bottom: 108 } : { left: 0, right: 0, top: 72, bottom: 0 }
  const fade = !showPanels && 'pointer-events-none opacity-0'
  // R24: no removing while a simulation runs; its bots may share a real bot's id.
  const botPanel = chatBot && <BotPanel snapshot={snapshot} bot={chatBot} now={now} roomOfTeam={layout.roomOfTeam} onTalk={talk} onSit={sitFromPanel} onRemove={api.simulated ? undefined : removeBot} onRetry={(id) => void api.retry(id)} onClose={() => setChatBot(null)} />
  // No ask during a simulation (its customers are made up, and the real Researcher would replace the real list) or
  // without a Researcher (the message would go nowhere).
  const canAsk = !api.simulated && snapshot.bots.some((b) => b.id === 'researcher')
  const customerPanel = customerIndex >= 0 && (
    <CustomerPanel customer={customers[customerIndex]} index={customerIndex} bots={snapshot.bots} now={now} onTalk={canAsk ? sendAndOpen : undefined} onClose={() => setCustomerId(null)} />
  )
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
                walking={walking}
                locked={locked}
                reducedMotion={reducedMotion}
                insets={insets}
                seatRoomId={seatRoomId}
                onBotClick={openBot}
                // no door targets while walking: a tap in a doorway, or on a bot seen through one, isn't a sit
                onDoorClick={walking ? undefined : sitAt}
                customer={customerId ?? undefined}
                onSelectCustomer={openCustomer}
              />
            </Suspense>
          </SceneBoundary>
        ) : (
          <NoWebGL />
        )}
      </div>

      {film && (
        <Button type="button" variant="secondary" size="sm" className="dark glass absolute top-4 right-4 z-30 rounded-full" onClick={() => setFilm(false)}>
          <X className="size-4" />
          {mn.film.off}
        </Button>
      )}

      {seatRoomId && !film && (
        <Button type="button" variant="secondary" size="lg" className={cn('dark glass absolute z-20 rounded-full', phone ? 'top-16 left-4' : 'top-20')} style={phone ? undefined : { left: showPanels ? (rail ? RAIL_EDGE : 76) : 16 }} onClick={() => setSeatRoomId(null)}>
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
          walking={walking}
          onWalk={webgl ? toggleWalk : undefined}
          onSearch={() => setPalette(true)}
          onSimulate={() => (api.simulated ? api.stopSimulation() : api.startSimulation())}
          onHidePanels={() => setPanels((v) => !v)}
          onLogout={() => void api.logout()}
          onEditCard={() => setEditCard(true)}
        />
      )}

      {api.connection === 'offline' && !film && (
        <p role="status" className="dark glass absolute top-18 left-1/2 z-20 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs">
          {mn.offline}
        </p>
      )}

      {/* Walking pauses while a panel covers the office: a phone's sheet, or a wider touch screen's side panel. There the stick
          sits bottom-right, clear of the roster rail; below 816 px the 560 px message box leaves no room beside it, so it
          rises above the box (the free area's 108 px bottom inset + 16). */}
      {webgl && walking && (phone
        ? chatBot === null && customerIndex < 0 && <WalkJoystick className="left-4" bottom={sheetH + 16} />
        : touch && !aside && <WalkJoystick className="right-4 bottom-4 max-[815px]:bottom-31" />)}

      {phone && !film && (
        <PhoneSheet
          snapshot={snapshot}
          now={now}
          heightPx={sheetH}
          active={chatBot}
          onOpenBot={(id) => setChatBot(id)}
          onOpenTask={openTask}
          onSend={sendAndOpen}
          // On a phone the connect step is a tab, so waiting questions and done work stay one tap away.
          connect={connectStep ?? undefined}
          top={connectStep ? undefined : (setup ?? undefined)}
        />
      )}
      {phone && (
        <Sheet
          open={chatBot !== null || customerIndex >= 0}
          onOpenChange={(open) => {
            if (open) return
            setChatBot(null)
            setCustomerId(null)
          }}
        >
          <SheetContent side="bottom" showCloseButton={false} className="dark glass flex data-[side=bottom]:h-[92dvh] flex-col gap-0 rounded-t-3xl border-b-0 p-0">
            <SheetTitle className="sr-only">{chatBot ? botInfo(chatBot, snapshot.bots.find((b) => b.id === chatBot)).nameMn : customers[customerIndex]?.name}</SheetTitle>
            {botPanel || customerPanel}
          </SheetContent>
        </Sheet>
      )}

      {!phone && (
        <>
          <RosterRail snapshot={snapshot} now={now} active={chatBot} onOpen={openBot} open={rail} onToggle={() => setRail((v) => !v)} className={cn('transition-[opacity,translate] duration-200 ease-out', fade && [fade, '-translate-x-4'])} />
          {/* p-5: room inside the scroll box for the chips' glow, which it would otherwise clip to a visible rectangle */}
          <WaitingStack snapshot={snapshot} now={now} onOpen={openBot} className={cn('absolute top-15 z-10 max-h-[calc(100%-11rem)] w-[296px] overflow-y-auto p-5 transition-[opacity,right] duration-200 ease-out', aside ? 'right-[348px]' : '-right-1', fade)} />
          {showPanels && chatBot && <TetherLine bot={chatBot} panel={panelRef} free={insets} />}
          {aside && (
            // hidden (⌘B, film) rather than unmounted, so a half-typed message survives
            <aside ref={panelRef} className={cn('dark glass absolute top-20 right-4 bottom-24 z-10 flex w-[340px] flex-col rounded-2xl transition-[opacity,translate] duration-200 ease-out motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-4 motion-safe:duration-200', fade && [fade, 'translate-x-4'])}>
              {botPanel || customerPanel || setup}
            </aside>
          )}
          <div className={cn('dark glass absolute bottom-10 left-1/2 z-10 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl p-1.5 transition-opacity duration-200', fade)}>
            <Composer placeholder={mn.composer.placeholder(!!talkInGrok(snapshot, 'team'))} bots={snapshot.bots} onSend={sendAndOpen} />
          </div>
          <DoneTray snapshot={snapshot} now={now} onOpen={setReader} className={cn('absolute bottom-0 left-1/2 z-10 -translate-x-1/2 transition-opacity duration-200', fade)} />
        </>
      )}

      <ResultReader task={reader} bots={snapshot.bots} onClose={() => setReader(null)} />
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
