import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BotState, Snapshot, Task } from '@shared/protocol'
import { accentFor } from '@shared/bots'
import { parseMention } from '@/ui/mention'
import { BotAvatar } from '@/ui/BotAvatar'
import { Composer } from '@/ui/Composer'
import { WaitingCard } from '@/ui/BotPanel'
import { DonePanel } from '@/ui/DonePanel'
import { TooltipProvider } from '@/components/ui/tooltip'
import { OfficeUI } from '@/ui/OfficeUI'
import { renderMarkdown } from '@/ui/markdown'
import { grokPromptUrl } from '@/ui/grokLink'
import { mn } from '@/i18n/mn'
import { emptySnapshot } from '@/state/reducer'
import type { OfficeApi } from '@/state/useOffice'
import type { OfficeSceneProps } from '@/scene/OfficeScene'

// jsdom has no WebGL. Off by default (the real answer); a test turns it on and gets this stand-in for the 3D scene,
// whose buttons are the room doors, so seat view is entered through the real door-click path. Like Building, it has no
// door targets without a door handler.
const webgl = vi.hoisted(() => ({ on: false }))
vi.mock('@/lib/webgl', () => ({ hasWebGL: () => webgl.on }))
vi.mock('@/scene/OfficeScene', () => ({
  OfficeScene: ({ layout, seatRoomId, walking, onDoorClick }: OfficeSceneProps) => (
    <div data-testid="scene" data-seat={seatRoomId ?? ''} data-walk={walking ? 'on' : ''}>
      {onDoorClick && layout.rooms.map((r) => (
        <button key={r.id} type="button" onClick={() => onDoorClick(r.id)}>
          {`door ${r.id}`}
        </button>
      ))}
    </div>
  ),
}))

const sales: BotState = { id: 'sales', name: 'Борлуулагч', team: 'Борлуулалт', builtIn: false, status: 'idle', updatedAt: 0, arrived: true, reported: true }
const task = (over: Partial<Task>): Task => ({ id: 't-1', bot: 'offer', title: 'Bundle', status: 'active', startedAt: 0, updatedAt: 0, ...over })
// Every bot inside and connected (reported, Grok id saved, office inbox set), so the connect step stays out of these tests.
const withBots = (s: Snapshot, over: Partial<Record<BotState['id'], Partial<BotState>>>): Snapshot => ({
  ...s,
  bots: s.bots.map((b) => ({ ...b, arrived: true, reported: true, grokId: `g-${b.id}`, inbox: true, ...(over[b.id] ?? {}) })),
})
const fakeApi = (over: Partial<OfficeApi> = {}): OfficeApi => ({
  snapshot: emptySnapshot(),
  connection: 'live',
  simulated: false,
  send: vi.fn(async () => {}),
  retry: vi.fn(async () => {}),
  removeBot: vi.fn(async () => true),
  saveFacts: vi.fn(async () => {}),
  startOnboarding: vi.fn(async () => {}),
  startConnect: vi.fn(async () => {}),
  login: vi.fn(async () => 'ok' as const),
  logout: vi.fn(async () => {}),
  startSimulation: vi.fn(),
  stopSimulation: vi.fn(),
  ...over,
})

// A bottom Sheet sets `data-[side=bottom]:h-auto`, which beats a bare height class; only the same variant bounds it.
const expectBottomSheetHeight = (el: HTMLElement, h: string) => {
  const classes = el.className.split(/\s+/)
  expect(classes).toContain(`data-[side=bottom]:${h}`)
  expect(classes).not.toContain(h)
}

describe('parseMention', () => {
  it('sends to the mentioned bot by id or Mongolian name, else to the team', () => {
    const { bots } = emptySnapshot()
    expect(parseMention('@researcher hi', bots)).toEqual({ bot: 'researcher', text: 'hi' })
    expect(parseMention('@Судлаач өрсөлдөгчөө шалга', bots)).toEqual({ bot: 'researcher', text: 'өрсөлдөгчөө шалга' })
    expect(parseMention('hello', bots)).toEqual({ bot: 'team', text: 'hello' })
  })

  it('finds a bot that joined by reporting, by name or id, ignoring case and spaces', () => {
    const bots = [...emptySnapshot().bots, { id: 'sales', name: 'Борлуулагч', team: 'Борлуулалт', builtIn: false, status: 'idle' as const, updatedAt: 0, arrived: true, reported: true }]
    expect(parseMention('@Борлуулагч hi', bots)).toEqual({ bot: 'sales', text: 'hi' })
    expect(parseMention('@SALES hi', bots)).toEqual({ bot: 'sales', text: 'hi' })
    expect(parseMention('@media-buyer hi', bots)).toEqual({ bot: 'team', text: '@media-buyer hi' })
  })
})

describe('BotAvatar', () => {
  it('shows the generic bot icon in the id-picked accent for a bot without a job icon', () => {
    const { container } = render(<BotAvatar id="sales" />)
    expect(container.querySelector('svg.lucide-bot')).not.toBeNull()
    expect(container.firstElementChild).toHaveStyle({ color: accentFor('sales') })
  })
})

describe('Composer', () => {
  it('sends on Enter and adds a new line on Shift+Enter', async () => {
    const onSend = vi.fn()
    render(<Composer placeholder="Багтаа бичих" onSend={onSend} />)
    const box = screen.getByPlaceholderText('Багтаа бичих')
    await userEvent.type(box, 'мөр 1{Shift>}{Enter}{/Shift}мөр 2')
    expect((box as HTMLTextAreaElement).value).toBe('мөр 1\nмөр 2')
    expect(onSend).not.toHaveBeenCalled()
    await userEvent.type(box, '{Enter}')
    expect(onSend).toHaveBeenCalledWith('team', 'мөр 1\nмөр 2')
  })
})

describe('WaitingCard', () => {
  const card = (q: Task['question'], grokId?: string, onAnswer = vi.fn()) => <ul><WaitingCard task={task({ status: 'waiting', question: q })} grokId={grokId} onAnswer={onAnswer} onOpenBot={() => {}} /></ul>

  it('shows one button per answer option and sends the chosen one to the asking bot', async () => {
    const onAnswer = vi.fn()
    render(card({ id: 'q-1', text: 'Үнийг өөрчлөх үү?', options: ['A', 'B'] }, undefined, onAnswer))
    await userEvent.click(screen.getByRole('button', { name: 'B' }))
    expect(onAnswer).toHaveBeenCalledWith('offer', 'B', 'q-1')
  })

  it('sends an answer once even when the button is pressed twice, until the bot asks something new', async () => {
    const onAnswer = vi.fn()
    const { rerender } = render(card({ id: 'q-1', text: 'Линк аль нь?', options: ['A', 'B'] }, undefined, onAnswer))
    await userEvent.click(screen.getByRole('button', { name: 'A' }))
    await userEvent.click(screen.getByRole('button', { name: 'A' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    rerender(card({ id: 'q-2', text: 'Хэзээ үргэлжлүүлэх вэ?', options: ['Үргэлжлүүл'] }, undefined, onAnswer))
    await userEvent.click(screen.getByRole('button', { name: 'Үргэлжлүүл' }))
    expect(onAnswer).toHaveBeenLastCalledWith('offer', 'Үргэлжлүүл', 'q-2')
  })

  it('points Grok approval cards to Grok instead of showing answer buttons', () => {
    render(card({ id: 'q-2', text: 'Зар эхлүүлэх үү?', approveInGrok: true }))
    expect(screen.getByText(/Grok апп дээр зөвшөөрнө үү/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'A' })).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it("opens the bot's own Grok chat with the approval typed in, once the office knows its Grok id", () => {
    render(<ul><WaitingCard task={task({ id: 't-dm', status: 'waiting', question: { id: 'q-dm', text: 'Odko-д DM илгээх үү?', approveInGrok: true } })} grokId="2ad8d2db" onAnswer={() => {}} /></ul>)
    const link = screen.getByRole('link', { name: 'Grok-д зөвшөөрөх' })
    const url = new URL(link.getAttribute('href')!)
    expect(url.origin + url.pathname).toBe('https://cursor.com/grok-bot/link/v1/prompt')
    expect(url.searchParams.get('id')).toBe('2ad8d2db')
    expect(url.searchParams.get('text')).toContain('Odko-д DM илгээх үү?')
    expect(url.searchParams.get('text')).toContain('t-dm')
    expect(link).toHaveAttribute('target', '_blank')
  })
})

describe('DonePanel', () => {
  it('clamps long Mongolian titles and lets unbroken words wrap', () => {
    const long = 'Монгол '.repeat(45) + 'а'.repeat(40)
    render(<DonePanel snapshot={{ ...emptySnapshot(), tasks: [task({ title: long, status: 'done' })] }} now={0} onOpen={() => {}} />)
    const title = screen.getByText(long)
    expect(title.className).toContain('line-clamp-2')
    expect(title.className).toContain('[overflow-wrap:anywhere]')
  })
})

describe('grokPromptUrl', () => {
  const asApp = (web: string) => `grokbot://app/v1/prompt?${new URL(web).search.slice(1)}`

  it("keeps a long Mongolian message on one line and inside Grok's link limits", () => {
    const web = grokPromptUrl('abc', 'нэг\nхоёр ' + 'а'.repeat(1200))
    const text = new URL(web).searchParams.get('text')!
    expect(text.startsWith('нэг хоёр а')).toBe(true)
    expect(text.length).toBeLessThanOrEqual(1000)
    expect(asApp(web).length).toBeLessThanOrEqual(2048)
  })

  it('does not break on a broken emoji in the text', () => {
    expect(() => grokPromptUrl('abc', 'ok \uD83D then ' + '😀'.repeat(400))).not.toThrow()
  })
})

describe('renderMarkdown', () => {
  it('renders headings and lists without injecting HTML', () => {
    const { container } = render(<div>{renderMarkdown('## Гарчиг\n\n- нэг\n- <b>хоёр</b>\n\n**тод** үг')}</div>)
    expect(container.querySelector('h3')?.textContent).toBe('Гарчиг')
    expect(container.querySelectorAll('li')).toHaveLength(2)
    expect(container.querySelector('b')).toBeNull()
    expect(container.textContent).toContain('<b>хоёр</b>')
    expect(container.querySelector('strong')?.textContent).toBe('тод')
  })
})

describe('OfficeUI', () => {
  it('jumps to the 8th bot with Cmd+8 when the office has 8 bots', async () => {
    const base = withBots({ ...emptySnapshot(), onboarding: 'done' }, {})
    const bots = [...base.bots, sales]
    render(<OfficeUI api={fakeApi({ snapshot: { ...base, bots } })} />)
    await userEvent.keyboard('{Meta>}8{/Meta}')
    expect(screen.getByRole('region', { name: 'Борлуулагч' })).toBeInTheDocument()
  })

  afterEach(() => vi.restoreAllMocks())

  it("opens the Lead's own Grok chat with a team message typed in, when the Lead has a Grok link but no office inbox", async () => {
    const send = vi.fn(async () => {})
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    render(<OfficeUI api={fakeApi({ send, snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, { lead: { grokId: 'a3305028', inbox: false } }) })} />)
    await userEvent.type(screen.getByPlaceholderText('Багтаа бичих… @ ботоо сонгоно, Grok дээр нээгдэнэ'), 'hello{Enter}')
    expect(send).not.toHaveBeenCalled()
    const url = new URL(open.mock.calls[0][0] as string)
    expect(url.searchParams.get('id')).toBe('a3305028')
    expect(url.searchParams.get('text')).toBe('hello')
    expect(screen.getByRole('region', { name: 'Удирдагч' })).toBeInTheDocument()
  })

  it("answers a waiting question in the Grok chat of a bot without an inbox, together with the question it asked", async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const snap = withBots({ ...emptySnapshot(), onboarding: 'done', tasks: [task({ status: 'waiting', question: { id: 'q-1', text: 'Үнийг өөрчлөх үү?', options: ['A', 'B'] } })] }, { offer: { status: 'waiting', grokId: '2ad8d2db', inbox: false } })
    render(<OfficeUI api={fakeApi({ snapshot: snap })} />)
    await userEvent.click(within(screen.getByRole('region', { name: 'Хүлээж байна' })).getByRole('button', { name: /Offer/ }))
    await userEvent.click(screen.getByRole('button', { name: 'B' }))
    const url = new URL(open.mock.calls[0][0] as string)
    expect(url.searchParams.get('id')).toBe('2ad8d2db')
    expect(url.searchParams.get('text')).toContain('Үнийг өөрчлөх үү?')
    expect(url.searchParams.get('text')).toMatch(/B$/)
  })

  it("quotes this bot's own question when another bot picked the same question id", async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const tasks = [
      task({ id: 't-m', bot: 'media', status: 'waiting', question: { id: 'shared-price', text: 'Төсвийг нэмэх үү?' } }),
      task({ id: 'offer:t-m', bot: 'offer', status: 'waiting', question: { id: 'shared-price', text: 'Үнийг өөрчлөх үү?', options: ['A', 'B'] } }),
    ]
    render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done', tasks }, { media: { status: 'waiting' }, offer: { status: 'waiting', grokId: '2ad8d2db', inbox: false } }) })} />)
    await userEvent.click(within(screen.getByRole('region', { name: 'Хүлээж байна' })).getByRole('button', { name: /Offer/ }))
    await userEvent.click(screen.getByRole('button', { name: 'B' }))
    const text = new URL(open.mock.calls[0][0] as string).searchParams.get('text')
    expect(text).toContain('Үнийг өөрчлөх үү?')
    expect(text).not.toContain('Төсвийг')
  })

  it('keeps the roster, waiting stack, done tray and message box working when WebGL is unavailable', async () => {
    const snap = withBots({ ...emptySnapshot(), onboarding: 'done', tasks: [task({ status: 'waiting', question: { id: 'q-1', text: 'Үнийг өөрчлөх үү?' } })] }, { offer: { status: 'waiting' } })
    render(<OfficeUI api={fakeApi({ snapshot: snap })} />)
    expect(screen.getByText(/3D оффисыг харуулж чадсангүй/)).toBeInTheDocument()
    expect(screen.queryByTestId('scene')).toBeNull()
    await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Судлаач/ }))
    expect(screen.getByRole('region', { name: 'Судлаач' })).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('region', { name: 'Хүлээж байна' })).getByRole('button', { name: /Offer/ }))
    expect(screen.getByRole('region', { name: 'Offer' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Дууссан · 0' }))
    expect(await screen.findByRole('dialog', { name: /Дууссан/ })).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Багтаа бичих/)).toBeInTheDocument()
  })

  it("still sends through the office chat for a bot with neither an inbox nor a Grok link, and opens the Lead's panel", async () => {
    const send = vi.fn(async () => {})
    render(<OfficeUI api={fakeApi({ send, snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, { lead: { grokId: undefined, inbox: false } }) })} />)
    await userEvent.type(screen.getByPlaceholderText(/Багтаа бичих/), 'hello{Enter}')
    expect(send.mock.calls[0].slice(0, 2)).toEqual(['team', 'hello'])
    expect(screen.getByRole('region', { name: 'Удирдагч' })).toBeInTheDocument()
  })

  describe('a bot with an office inbox', () => {
    const coachPanel = async () => userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Дасгалжуулагч/ }))

    it('gets messages from its panel through the office, never Grok, and says the answer comes here', async () => {
      const send = vi.fn(async () => {})
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      render(<OfficeUI api={fakeApi({ send, snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, { coach: { grokId: 'c01d69c1', inbox: true } }) })} />)
      await coachPanel()
      await userEvent.type(screen.getByPlaceholderText('Дасгалжуулагч-д бичих… хариу энд ирнэ'), 'hi{Enter}')
      expect(send).toHaveBeenCalledWith('coach', 'hi', undefined)
      expect(open).not.toHaveBeenCalled()
    })

    it("opens Grok from its panel when it has a Grok link but no inbox, and says so", async () => {
      const send = vi.fn(async () => {})
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      render(<OfficeUI api={fakeApi({ send, snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, { coach: { grokId: 'c01d69c1', inbox: false } }) })} />)
      await coachPanel()
      await userEvent.type(screen.getByPlaceholderText('Дасгалжуулагч-д бичих… Grok дээр нээгдэнэ'), 'hi{Enter}')
      expect(send).not.toHaveBeenCalled()
      expect(open).toHaveBeenCalledWith(grokPromptUrl('c01d69c1', 'hi'), '_blank', 'noopener')
    })

    it("takes team messages through the Lead's inbox, and the team box says the answer comes here", async () => {
      const send = vi.fn(async () => {})
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      render(<OfficeUI api={fakeApi({ send, snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, { lead: { grokId: 'a3305028', inbox: true } }) })} />)
      await userEvent.type(screen.getByPlaceholderText('Багтаа бичих… @ ботоо сонгоно, хариу энд ирнэ'), 'hello{Enter}')
      expect(send).toHaveBeenCalledWith('team', 'hello', undefined)
      expect(open).not.toHaveBeenCalled()
      expect(screen.getByRole('region', { name: 'Удирдагч' })).toBeInTheDocument()
    })

    const asking = (question: NonNullable<Task['question']>) =>
      withBots({ ...emptySnapshot(), onboarding: 'done', tasks: [task({ id: 't-q', status: 'waiting', question })] }, { offer: { status: 'waiting', grokId: '2ad8d2db', inbox: true } })
    const offerPanel = async () => userEvent.click(within(screen.getByRole('region', { name: 'Хүлээж байна' })).getByRole('button', { name: /Offer/ }))

    it('takes a question answered with an option button through the office, with the question id', async () => {
      const send = vi.fn(async () => {})
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      render(<OfficeUI api={fakeApi({ send, snapshot: asking({ id: 'q-1', text: 'Үнийг өөрчлөх үү?', options: ['A', 'B'] }) })} />)
      await offerPanel()
      await userEvent.click(screen.getByRole('button', { name: 'B' }))
      expect(send).toHaveBeenCalledWith('offer', 'B', 'q-1')
      expect(open).not.toHaveBeenCalled()
    })

    it("takes a question answered in the card's text box through the office, with the question id", async () => {
      const send = vi.fn(async () => {})
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      render(<OfficeUI api={fakeApi({ send, snapshot: asking({ id: 'q-1', text: 'Үнийг өөрчлөх үү?', options: ['A', 'B'] }) })} />)
      await offerPanel()
      await userEvent.type(screen.getByRole('textbox', { name: 'Хариугаа бичих…' }), '20% хямдрал{Enter}')
      expect(send).toHaveBeenCalledWith('offer', '20% хямдрал', 'q-1')
      expect(open).not.toHaveBeenCalled()
    })

    it('still sends a permission card to Grok with the approval typed in, and offers no office answer', async () => {
      const send = vi.fn(async () => {})
      render(<OfficeUI api={fakeApi({ send, snapshot: asking({ id: 'q-dm', text: 'Odko-д DM илгээх үү?', approveInGrok: true }) })} />)
      await offerPanel()
      const link = screen.getByRole('link', { name: 'Grok-д зөвшөөрөх' })
      expect(link).toHaveAttribute('href', grokPromptUrl('2ad8d2db', mn.now.grokApproval('Odko-д DM илгээх үү?', 't-q')))
      expect(link).toHaveAttribute('target', '_blank')
      expect(screen.queryByRole('textbox', { name: 'Хариугаа бичих…' })).toBeNull()
      expect(send).not.toHaveBeenCalled()
    })
  })

  describe('roster rail', () => {
    const withSales = (team = 'Борлуулалт') => {
      const base = withBots({ ...emptySnapshot(), onboarding: 'done' }, { researcher: { status: 'working', updatedAt: Date.now(), lastText: '5 бүтээгдэхүүн шалгаж байна' } })
      return { ...base, bots: [...base.bots, { ...sales, team }] }
    }
    const roster = () => screen.getByRole('region', { name: 'Баг' })

    it('lists every bot under its team heading, and a bot opens its panel', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: withSales() })} />)
      const teams = { Стратеги: 2, 'Зах зээл': 2, Зар: 3, Борлуулалт: 1 }
      for (const [name, n] of Object.entries(teams)) {
        const group = within(roster()).getByRole('group', { name })
        expect(within(group).getByRole('heading', { name })).toBeInTheDocument()
        expect(within(group).getAllByRole('button')).toHaveLength(n)
      }
      await userEvent.click(within(within(roster()).getByRole('group', { name: 'Борлуулалт' })).getByRole('button', { name: /Борлуулагч/ }))
      expect(screen.getByRole('region', { name: 'Борлуулагч' })).toBeInTheDocument()
    })

    it("names a bot, its status and its last line on hover", async () => {
      render(<TooltipProvider><OfficeUI api={fakeApi({ snapshot: withSales() })} /></TooltipProvider>)
      await userEvent.hover(within(roster()).getByRole('button', { name: 'Судлаач · Ажиллаж байна' }))
      expect(await screen.findByText('5 бүтээгдэхүүн шалгаж байна')).toBeInTheDocument()
    })

    it('opens a bot from the keyboard', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: withSales() })} />)
      within(roster()).getByRole('button', { name: /Борлуулагч/ }).focus()
      await userEvent.keyboard('{Enter}')
      expect(screen.getByRole('region', { name: 'Борлуулагч' })).toBeInTheDocument()
    })

    it('collapses and opens again', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: withSales() })} />)
      await userEvent.click(within(roster()).getByRole('button', { name: 'Багийг хураах' }))
      expect(screen.queryByRole('region', { name: 'Баг' })).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Багийг харуулах' }))
      expect(within(roster()).getByRole('button', { name: /Борлуулагч/ })).toBeInTheDocument()
    })

    it('truncates a 30-character team name in its heading', () => {
      const team = 'Борлуулалт ба харилцагчийн баг'
      expect(team).toHaveLength(30)
      render(<OfficeUI api={fakeApi({ snapshot: withSales(team) })} />)
      expect(within(roster()).getByRole('heading', { name: team }).className).toContain('truncate')
    })

    it('hides "Оффисоос хасах" while a simulation runs, so removing a simulated bot never deletes a real one', async () => {
      const removeBot = vi.fn(async () => true)
      render(<OfficeUI api={fakeApi({ simulated: true, removeBot, snapshot: withSales() })} />)
      await userEvent.click(within(roster()).getByRole('button', { name: /Борлуулагч/ }))
      expect(screen.getByRole('region', { name: 'Борлуулагч' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Оффисоос хасах' })).toBeNull()
    })
  })

  it('stacks one chip per waiting bot at the top, and a chip opens that bot', async () => {
    const snap = withBots({ ...emptySnapshot(), onboarding: 'done', tasks: [task({ status: 'waiting', question: { id: 'q-1', text: 'Үнийг өөрчлөх үү?' } })] }, { offer: { status: 'waiting' }, media: { status: 'waiting' } })
    render(<OfficeUI api={fakeApi({ snapshot: snap })} />)
    const stack = screen.getByRole('region', { name: 'Хүлээж байна' })
    expect(within(stack).getAllByRole('button')).toHaveLength(2)
    expect(within(stack).getByText('Үнийг өөрчлөх үү?')).toBeInTheDocument()
    await userEvent.click(within(stack).getByRole('button', { name: /Зар байршуулагч/ }))
    expect(screen.getByRole('region', { name: 'Зар байршуулагч' })).toBeInTheDocument()
  })

  it('lists finished work in the done tray, and a result opens the reader', async () => {
    const done = task({ id: 't-d', bot: 'sales', status: 'done', title: 'Hook 10 ширхэг', result: '## Hook-ууд\n\n- нэг', updatedAt: Date.now() })
    const base = withBots({ ...emptySnapshot(), onboarding: 'done', tasks: [done, task({ id: 't-a' })] }, {})
    render(<OfficeUI api={fakeApi({ snapshot: { ...base, bots: [...base.bots, sales] } })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Дууссан · 1' }))
    const tray = await screen.findByRole('dialog', { name: /Дууссан/ })
    expectBottomSheetHeight(tray, 'h-[min(60vh,560px)]')
    expect(within(tray).getByText('Өнөөдөр')).toBeInTheDocument()
    expect(within(tray).getByText('Борлуулагч')).toBeInTheDocument() // a non-GOAT bot by its name, not its id
    await userEvent.click(within(tray).getByRole('button', { name: /Hook 10 ширхэг/ }))
    const reader = await screen.findByRole('dialog', { name: 'Hook 10 ширхэг' })
    expect(within(reader).getByRole('heading', { name: 'Hook-ууд' })).toBeInTheDocument()
    expect(within(reader).getByText('Борлуулагч')).toBeInTheDocument()
  })

  it('keeps a half-typed message in the bot panel while the panels are hidden with Cmd+B', async () => {
    render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, {}) })} />)
    await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Судлаач/ }))
    await userEvent.type(screen.getByPlaceholderText(/Судлаач-д бичих/), 'үнийг')
    await userEvent.keyboard('{Meta>}b{/Meta}{Meta>}b{/Meta}')
    expect(screen.getByPlaceholderText(/Судлаач-д бичих/)).toHaveValue('үнийг')
  })

  it("counts today's finished work on the done handle, and lists every day in the tray", async () => {
    const today = new Date(new Date().toDateString()).getTime()
    const tasks = [task({ id: 't-1', status: 'done', title: 'Өнөөдрийнх', updatedAt: Date.now() }), task({ id: 't-2', status: 'done', title: 'Өчигдрийнх', updatedAt: today - 3_600_000 })]
    render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done', tasks }, {}) })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Дууссан · 1' }))
    const tray = await screen.findByRole('dialog', { name: /Дууссан/ })
    expect(within(tray).getByText('Өнөөдрийнх')).toBeInTheDocument()
    expect(within(tray).getByText('Өчигдрийнх')).toBeInTheDocument()
  })

  it('shows the onboarding card beside the office until the business card is filled', () => {
    render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'asking' }, {}) })} />)
    expect(screen.getByRole('region', { name: 'Business card' })).toBeInTheDocument()
  })

  describe('on a phone', () => {
    beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(max-width: 767px)', addEventListener() {}, removeEventListener() {} })))
    afterEach(() => vi.unstubAllGlobals())

    it('puts the team, the waiting bots and the done work in the sheet tabs, and a bot opens as the sheet', async () => {
      const snap = withBots({ ...emptySnapshot(), onboarding: 'done', tasks: [task({ status: 'waiting', question: { id: 'q-1', text: 'Үнийг өөрчлөх үү?' } })] }, { offer: { status: 'waiting' }, researcher: { lastText: '5 бүтээгдэхүүн шалгаж байна' } })
      render(<OfficeUI api={fakeApi({ snapshot: snap })} />)
      expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Баг', expect.stringMatching(/^Хүлээж байна/), 'Дууссан'])
      await userEvent.click(screen.getByRole('tab', { name: 'Баг' }))
      expect(screen.getByText('5 бүтээгдэхүүн шалгаж байна')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('tab', { name: /Хүлээж байна/ }))
      await userEvent.click(within(screen.getByRole('region', { name: 'Хүлээж байна' })).getByRole('button', { name: /Offer/ }))
      const sheet = await screen.findByRole('dialog')
      expect(within(sheet).getByRole('region', { name: 'Offer' })).toBeInTheDocument()
      expectBottomSheetHeight(sheet, 'h-[92dvh]')
    })

    it('sitting with the team from the bot sheet closes the sheet, so the seat view shows', async () => {
      webgl.on = true
      try {
        render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, {}) })} />)
        const scene = await screen.findByTestId('scene')
        await userEvent.click(screen.getByRole('tab', { name: 'Баг' }))
        await userEvent.click(within(screen.getByRole('tabpanel')).getByRole('button', { name: /Судлаач/ }))
        await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Багтай суух' }))
        expect(scene.dataset.seat).toBe('wing:зах зээл')
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      } finally {
        webgl.on = false
      }
    })

    it('keeps the top bar to Search, Walk and the menu as 28 px icons, so the office name never wraps; film mode is in the menu', async () => {
      webgl.on = true // the walk button needs a scene to walk in
      try {
        render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, {}) })} />)
        await screen.findByTestId('scene')
        for (const name of ['Хайх', 'Алхах']) expect(screen.getByRole('button', { name: new RegExp(name) }).className.split(/\s+/)).toEqual(expect.arrayContaining(['max-md:w-7', 'max-md:px-0']))
        expect(screen.getByRole('button', { name: 'Кино горим 9:16' }).className.split(/\s+/)).toContain('max-md:hidden')
        await userEvent.click(screen.getByRole('button', { name: 'Цэс' }))
        const film = await screen.findByRole('menuitem', { name: 'Кино горим 9:16' })
        expect(film.querySelector('svg.lucide-film')).not.toBeNull() // the bar's icon comes along
        await userEvent.click(film)
        expect(screen.getByRole('button', { name: 'Кино горимоос гарах' })).toBeInTheDocument()
      } finally {
        webgl.on = false
      }
    })

    it('shows the joystick only while walking, bottom-left above the sheet, and takes it away while a panel is open', async () => {
      webgl.on = true
      try {
        render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, {}) })} />)
        await screen.findByTestId('scene')
        const joystick = () => screen.queryByRole('group', { name: 'Алхах жолоо' })
        expect(joystick()).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Алхах' }))
        const pad = joystick()!
        expect(pad).toBeInTheDocument()
        expect(parseFloat(pad.style.bottom)).toBeGreaterThan(Math.round(window.innerHeight * 0.55)) // clear of the sheet and its handle
        expect(pad.className).toContain('left-4')
        await userEvent.click(screen.getByRole('tab', { name: 'Баг' }))
        await userEvent.click(within(screen.getByRole('tabpanel')).getByRole('button', { name: /Судлаач/ }))
        expect(await screen.findByRole('dialog')).toBeInTheDocument()
        expect(joystick()).toBeNull() // walking pauses under the panel
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        expect(joystick()).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Гарах' }))
        expect(joystick()).toBeNull()
      } finally {
        webgl.on = false
      }
    })
  })

  describe('removing a bot from its panel', () => {
    const removeSales = async (ok: boolean) => {
      const removeBot = vi.fn(async () => ok)
      const base = withBots({ ...emptySnapshot(), onboarding: 'done' }, {})
      render(<OfficeUI api={fakeApi({ removeBot, snapshot: { ...base, bots: [...base.bots, sales] } })} />)
      await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Борлуулагч/ }))
      await userEvent.click(screen.getByRole('button', { name: 'Оффисоос хасах' }))
      await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Хасах' }))
      expect(removeBot).toHaveBeenCalledWith('sales')
    }

    it('closes the panel once the office has removed the bot', async () => {
      const error = vi.spyOn(toast, 'error')
      await removeSales(true)
      expect(screen.queryByRole('region', { name: 'Борлуулагч' })).toBeNull()
      expect(error).not.toHaveBeenCalled()
    })

    it('keeps the panel open and says so when the removal fails', async () => {
      const error = vi.spyOn(toast, 'error').mockReturnValue(0)
      await removeSales(false)
      expect(screen.getByRole('region', { name: 'Борлуулагч' })).toBeInTheDocument()
      expect(error).toHaveBeenCalledWith('Ботыг хасаж чадсангүй. Дахин оролдоно уу.')
    })
  })

  it('shows how many bots wait in the tab title', () => {
    render(<OfficeUI api={fakeApi({ snapshot: withBots(emptySnapshot(), { offer: { status: 'waiting' }, media: { status: 'waiting' } }) })} />)
    expect(document.title).toBe('(2) GOAT оффис')
  })

  it('sits at a team table from its door, and Esc closes the bot panel before it leaves the seat', async () => {
    webgl.on = true
    try {
      render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, {}) })} />)
      const scene = await screen.findByTestId('scene')
      await userEvent.click(within(scene).getByRole('button', { name: 'door studio' })) // no table there: nothing happens
      expect(screen.queryByRole('button', { name: 'Буцах' })).toBeNull()
      const wing = within(scene).getAllByRole('button', { name: /^door wing:/ })[0]
      await userEvent.click(wing)
      expect(screen.getByRole('button', { name: 'Буцах' })).toBeInTheDocument()
      expect(scene.dataset.seat).toBe(wing.textContent!.slice('door '.length)) // the scene gathers that team

      await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Судлаач/ }))
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('region', { name: 'Судлаач' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Буцах' })).toBeInTheDocument()
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('button', { name: 'Буцах' })).toBeNull()
      expect(scene.dataset.seat).toBe('')

      await userEvent.click(within(scene).getByRole('button', { name: 'door meeting' }))
      await userEvent.click(screen.getByRole('button', { name: 'Буцах' }))
      expect(screen.queryByRole('button', { name: 'Буцах' })).toBeNull()
    } finally {
      webgl.on = false
    }
  })

  describe('seat view guards', () => {
    const goat = () => withBots({ ...emptySnapshot(), onboarding: 'done' }, {})
    const sitAtZar = async () => {
      const scene = await screen.findByTestId('scene')
      await userEvent.click(within(scene).getByRole('button', { name: 'door wing:зар' }))
      expect(scene.dataset.seat).toBe('wing:зар')
      return scene
    }
    beforeEach(() => void (webgl.on = true))
    afterEach(() => void (webgl.on = false))

    it('an Esc a dialog or menu already handled leaves the bot panel and the seat alone', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
      await sitAtZar()
      await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Судлаач/ }))
      const handled = (e: KeyboardEvent) => e.preventDefault() // what base-ui's dismiss does when Esc closes its popup
      document.addEventListener('keydown', handled, true)
      try {
        await userEvent.keyboard('{Escape}')
      } finally {
        document.removeEventListener('keydown', handled, true)
      }
      expect(screen.getByRole('region', { name: 'Судлаач' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Буцах' })).toBeInTheDocument()
    })

    it('film mode leaves the seat, and door clicks do nothing while it runs', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
      const scene = await sitAtZar()
      await userEvent.click(screen.getByRole('button', { name: 'Кино горим 9:16' }))
      expect(scene.dataset.seat).toBe('')
      await userEvent.click(within(scene).getByRole('button', { name: 'door meeting' }))
      expect(scene.dataset.seat).toBe('')
      await userEvent.keyboard('{Escape}') // ends film
      expect(screen.getByRole('button', { name: 'Кино горим 9:16' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Буцах' })).toBeNull()
      expect(scene.dataset.seat).toBe('')
    })

    it("sits at the open bot's team table from its panel", async () => {
      render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
      const scene = await screen.findByTestId('scene')
      await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Судлаач/ }))
      await userEvent.click(within(screen.getByRole('region', { name: 'Судлаач' })).getByRole('button', { name: 'Багтай суух' }))
      expect(scene.dataset.seat).toBe('wing:зах зээл')
    })

    it("the panel's sit button never stands a seated member up", async () => {
      render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
      const scene = await sitAtZar()
      await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Креатив/ }))
      await userEvent.click(within(screen.getByRole('region', { name: 'Креатив' })).getByRole('button', { name: 'Багтай суух' }))
      expect(scene.dataset.seat).toBe('wing:зар')
      expect(screen.getByRole('region', { name: 'Креатив' })).toBeInTheDocument() // on a desktop the panel stays beside the seat view
    })

    it('seat view ends when the seated team leaves the office', async () => {
      const snap = goat()
      const { rerender } = render(<OfficeUI api={fakeApi({ snapshot: snap })} />)
      const scene = await sitAtZar()
      rerender(<OfficeUI api={fakeApi({ snapshot: { ...snap, bots: snap.bots.filter((b) => b.team !== 'Зар') } })} />)
      expect(screen.queryByRole('button', { name: 'Буцах' })).toBeNull()
      expect(scene.dataset.seat).toBe('')
      expect(within(scene).queryByRole('button', { name: 'door wing:зар' })).toBeNull()
    })
  })

  describe('walk mode', () => {
    const goat = () => withBots({ ...emptySnapshot(), onboarding: 'done' }, {})
    const walk = () => userEvent.click(screen.getByRole('button', { name: 'Алхах' }))
    beforeEach(() => void (webgl.on = true))
    afterEach(() => void (webgl.on = false))

    it('the top-bar button starts walking and turns into Гарах, which stops it; no joystick on a desktop', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
      const scene = await screen.findByTestId('scene')
      expect(scene.dataset.walk).toBe('')
      await walk()
      expect(scene.dataset.walk).toBe('on')
      expect(screen.queryByRole('button', { name: 'Алхах' })).toBeNull()
      expect(screen.queryByRole('group', { name: 'Алхах жолоо' })).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Гарах' }))
      expect(scene.dataset.walk).toBe('')
      expect(screen.getByRole('button', { name: 'Алхах' })).toBeInTheDocument()
    })

    it('while walking the doors take no taps, so a tap in a doorway (or on a bot seen through one) never sits or stops the walk', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
      const scene = await screen.findByTestId('scene')
      expect(within(scene).getAllByRole('button', { name: /^door / }).length).toBeGreaterThan(0)
      await walk()
      expect(within(scene).queryAllByRole('button', { name: /^door / })).toEqual([])
      await userEvent.click(screen.getByRole('button', { name: 'Гарах' }))
      expect(within(scene).getAllByRole('button', { name: /^door / }).length).toBeGreaterThan(0)
    })

    it('Esc closes an open panel first, then stops walking', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
      const scene = await screen.findByTestId('scene')
      await walk()
      await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Судлаач/ }))
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('region', { name: 'Судлаач' })).toBeNull()
      expect(scene.dataset.walk).toBe('on')
      await userEvent.keyboard('{Escape}')
      expect(scene.dataset.walk).toBe('')
    })

    it('walking leaves the seat view; sitting at a table or starting film mode stops walking', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
      const scene = await screen.findByTestId('scene')
      await userEvent.click(within(scene).getByRole('button', { name: 'door wing:зар' }))
      await walk()
      expect([scene.dataset.seat, scene.dataset.walk]).toEqual(['', 'on'])
      await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Креатив/ }))
      await userEvent.click(within(screen.getByRole('region', { name: 'Креатив' })).getByRole('button', { name: 'Багтай суух' }))
      expect([scene.dataset.seat, scene.dataset.walk]).toEqual(['wing:зар', ''])
      await walk()
      await userEvent.click(screen.getByRole('button', { name: 'Кино горим 9:16' }))
      expect(scene.dataset.walk).toBe('')
      await userEvent.keyboard('{Escape}') // ends film, back to the overview
      expect(screen.getByRole('button', { name: 'Алхах' })).toBeInTheDocument()
      expect(scene.dataset.walk).toBe('')
    })

    it('a click on the walk button leaves no focus on it, so Space never stops the walk; from the keyboard it keeps focus', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
      const scene = await screen.findByTestId('scene')
      await walk()
      expect(document.activeElement).not.toBe(screen.getByRole('button', { name: 'Гарах' }))
      await userEvent.keyboard(' ')
      expect(scene.dataset.walk).toBe('on')
      screen.getByRole('button', { name: 'Гарах' }).focus()
      await userEvent.keyboard('{Enter}')
      expect(scene.dataset.walk).toBe('')
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Алхах' }))
    })

    describe('on a touch screen wide enough for the desktop layout (a tablet, a phone turned sideways)', () => {
      beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(any-pointer: coarse)', addEventListener() {}, removeEventListener() {} })))
      afterEach(() => vi.unstubAllGlobals())

      it('gives the joystick bottom-right, clear of the roster rail and the message box, and takes it away while a side panel is open', async () => {
        render(<OfficeUI api={fakeApi({ snapshot: goat() })} />)
        await screen.findByTestId('scene')
        const joystick = () => screen.queryByRole('group', { name: 'Алхах жолоо' })
        expect(joystick()).toBeNull()
        await walk()
        const classes = joystick()!.className.split(/\s+/)
        expect(classes).toEqual(expect.arrayContaining(['right-4', 'bottom-4']))
        expect(classes).not.toContain('left-4')
        await userEvent.click(within(screen.getByRole('region', { name: 'Баг' })).getByRole('button', { name: /Судлаач/ }))
        expect(joystick()).toBeNull() // the panel takes the right side
        await userEvent.keyboard('{Escape}')
        expect(joystick()).toBeInTheDocument()
      })
    })
  })

  describe('without WebGL', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
      window.history.replaceState(null, '', '/')
    })

    it('offers no walk button, and no joystick even when a link starts walking', () => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(max-width: 767px)', addEventListener() {}, removeEventListener() {} }))
      window.history.replaceState(null, '', '/?walk')
      render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, {}) })} />)
      expect(screen.queryByRole('button', { name: /^(Алхах|Гарах)$/ })).toBeNull()
      expect(screen.queryByRole('group', { name: 'Алхах жолоо' })).toBeNull()
    })
  })

  it('asks for the password when logged out and logs in with it', async () => {
    const login = vi.fn(async () => 'ok' as const)
    render(<OfficeUI api={fakeApi({ connection: 'login', snapshot: null, login })} />)
    const form = screen.getByRole('form', { name: 'Нэвтрэх' })
    await userEvent.type(within(form).getByLabelText('Нууц үг'), 'secret')
    await userEvent.click(within(form).getByRole('button', { name: 'Нэвтрэх' }))
    expect(login).toHaveBeenCalledWith('secret')
  })
})
