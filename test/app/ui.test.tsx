import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BotState, ChatMessage, Snapshot, Task } from '@shared/protocol'
import { accentFor } from '@shared/bots'
import { parseMention } from '@/ui/mention'
import { BotAvatar } from '@/ui/BotAvatar'
import { Composer } from '@/ui/Composer'
import { NowPanel } from '@/ui/NowPanel'
import { BotChat } from '@/ui/BotChat'
import { OfficeUI } from '@/ui/OfficeUI'
import { renderMarkdown } from '@/ui/markdown'
import { grokPromptUrl } from '@/ui/grokLink'
import { emptySnapshot } from '@/state/reducer'
import type { OfficeApi } from '@/state/useOffice'
import type { OfficeSceneProps } from '@/scene/OfficeScene'

// jsdom has no WebGL. Off by default (the real answer); a test turns it on and gets this stand-in for the 3D scene,
// whose buttons are the room doors, so seat view is entered through the real door-click path.
const webgl = vi.hoisted(() => ({ on: false }))
vi.mock('@/lib/webgl', () => ({ hasWebGL: () => webgl.on }))
vi.mock('@/scene/OfficeScene', () => ({
  OfficeScene: ({ layout, seatRoomId, onDoorClick }: OfficeSceneProps) => (
    <div data-testid="scene" data-seat={seatRoomId ?? ''}>
      {layout.rooms.map((r) => (
        <button key={r.id} type="button" onClick={() => onDoorClick(r.id)}>
          {`door ${r.id}`}
        </button>
      ))}
    </div>
  ),
}))

const task = (over: Partial<Task>): Task => ({ id: 't-1', bot: 'offer', title: 'Bundle', status: 'active', startedAt: 0, updatedAt: 0, ...over })
const withBots = (s: Snapshot, over: Partial<Record<BotState['id'], Partial<BotState>>>): Snapshot => ({
  ...s,
  bots: s.bots.map((b) => ({ ...b, arrived: true, ...(over[b.id] ?? {}) })),
})
const fakeApi = (over: Partial<OfficeApi> = {}): OfficeApi => ({
  snapshot: emptySnapshot(),
  connection: 'live',
  simulated: false,
  send: vi.fn(async () => {}),
  retry: vi.fn(async () => {}),
  removeBot: vi.fn(async () => {}),
  saveFacts: vi.fn(async () => {}),
  startOnboarding: vi.fn(async () => {}),
  login: vi.fn(async () => 'ok' as const),
  logout: vi.fn(async () => {}),
  startSimulation: vi.fn(),
  stopSimulation: vi.fn(),
  ...over,
})

describe('parseMention', () => {
  it('sends to the mentioned bot by id or Mongolian name, else to the team', () => {
    const { bots } = emptySnapshot()
    expect(parseMention('@researcher hi', bots)).toEqual({ bot: 'researcher', text: 'hi' })
    expect(parseMention('@Судлаач өрсөлдөгчөө шалга', bots)).toEqual({ bot: 'researcher', text: 'өрсөлдөгчөө шалга' })
    expect(parseMention('hello', bots)).toEqual({ bot: 'team', text: 'hello' })
  })

  it('finds a bot that joined by reporting, by name or id, ignoring case and spaces', () => {
    const bots = [...emptySnapshot().bots, { id: 'sales', name: 'Борлуулагч', team: 'Борлуулалт', builtIn: false, status: 'idle' as const, updatedAt: 0, arrived: true }]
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

describe('NowPanel', () => {
  const waiting = (q: Task['question']) => withBots({ ...emptySnapshot(), tasks: [task({ status: 'waiting', question: q })] }, { offer: { status: 'waiting' } })

  it('shows one button per answer option and sends the chosen one to the asking bot', async () => {
    const onAnswer = vi.fn()
    render(<NowPanel snapshot={waiting({ id: 'q-1', text: 'Үнийг өөрчлөх үү?', options: ['A', 'B'] })} now={0} onAnswer={onAnswer} onOpenBot={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'B' }))
    expect(onAnswer).toHaveBeenCalledWith('offer', 'B', 'q-1')
  })

  it('sends an answer once even when the button is pressed twice, until the bot asks something new', async () => {
    const onAnswer = vi.fn()
    const { rerender } = render(<NowPanel snapshot={waiting({ id: 'q-1', text: 'Линк аль нь?', options: ['A', 'B'] })} now={0} onAnswer={onAnswer} onOpenBot={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'A' }))
    await userEvent.click(screen.getByRole('button', { name: 'A' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    rerender(<NowPanel snapshot={waiting({ id: 'q-2', text: 'Хэзээ үргэлжлүүлэх вэ?', options: ['Үргэлжлүүл'] })} now={0} onAnswer={onAnswer} onOpenBot={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Үргэлжлүүл' }))
    expect(onAnswer).toHaveBeenLastCalledWith('offer', 'Үргэлжлүүл', 'q-2')
  })

  it('points Grok approval cards to Grok instead of showing answer buttons', () => {
    render(<NowPanel snapshot={waiting({ id: 'q-2', text: 'Зар эхлүүлэх үү?', approveInGrok: true })} now={0} onAnswer={() => {}} onOpenBot={() => {}} />)
    expect(screen.getByText(/Grok апп дээр зөвшөөрнө үү/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'A' })).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it("opens the bot's own Grok chat with the approval typed in, once the office knows its Grok id", () => {
    const snap = withBots({ ...emptySnapshot(), tasks: [task({ id: 't-dm', status: 'waiting', question: { id: 'q-dm', text: 'Odko-д DM илгээх үү?', approveInGrok: true } })] }, { offer: { status: 'waiting', grokId: '2ad8d2db' } })
    render(<NowPanel snapshot={snap} now={0} onAnswer={() => {}} onOpenBot={() => {}} />)
    const link = screen.getByRole('link', { name: 'Grok-д зөвшөөрөх' })
    const url = new URL(link.getAttribute('href')!)
    expect(url.origin + url.pathname).toBe('https://cursor.com/grok-bot/link/v1/prompt')
    expect(url.searchParams.get('id')).toBe('2ad8d2db')
    expect(url.searchParams.get('text')).toContain('Odko-д DM илгээх үү?')
    expect(url.searchParams.get('text')).toContain('t-dm')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('clamps long Mongolian titles and lets unbroken words wrap', () => {
    const long = 'Монгол '.repeat(45) + 'а'.repeat(40)
    render(<NowPanel snapshot={withBots({ ...emptySnapshot(), tasks: [task({ title: long })] }, { offer: { status: 'working' } })} now={0} onAnswer={() => {}} onOpenBot={() => {}} />)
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

describe('BotChat', () => {
  it('offers a resend on a failed message', async () => {
    const failed: ChatMessage = { id: 'm-1', bot: 'creative', from: 'member', text: 'hook бич', at: 1, state: 'failed' }
    const onRetry = vi.fn()
    render(<BotChat snapshot={{ ...emptySnapshot(), messages: [failed] }} bot="creative" now={0} onSend={() => {}} onRetry={onRetry} onBack={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Дахин илгээх' }))
    expect(onRetry).toHaveBeenCalledWith('m-1')
  })

  it('keeps working when a new message arrives in a browser whose scrollIntoView returns a Promise', () => {
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = (() => Promise.resolve()) as unknown as typeof original
    try {
      const first: ChatMessage = { id: 'm-a', bot: 'lead', from: 'member', text: 'нэг', at: 1, state: 'sent' }
      const second: ChatMessage = { id: 'm-b', bot: 'lead', from: 'lead', text: 'хоёр', at: 2, state: 'sent' }
      const props = { bot: 'lead' as const, now: 0, onSend: () => {}, onRetry: () => {}, onBack: () => {} }
      const { rerender } = render(<BotChat snapshot={{ ...emptySnapshot(), messages: [first] }} {...props} />)
      rerender(<BotChat snapshot={{ ...emptySnapshot(), messages: [first, second] }} {...props} />)
      expect(screen.getByText('хоёр')).toBeInTheDocument()
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('shows a teammate answering for this bot in this chat, labelled with who answered', () => {
    const asked: ChatMessage = { id: 'm-yoo', bot: 'analyst', from: 'member', text: 'yoo', at: 1, state: 'answered' }
    const answer: ChatMessage = { id: 'm-lead', bot: 'lead', from: 'lead', text: 'Шинжээчид зориулсан зурвас ирлээ', at: 2, state: 'sent', replyTo: 'm-yoo' }
    render(<BotChat snapshot={{ ...emptySnapshot(), messages: [asked, answer] }} bot="analyst" now={0} onSend={() => {}} onRetry={() => {}} onBack={() => {}} />)
    expect(screen.getByText('Шинжээчид зориулсан зурвас ирлээ')).toBeInTheDocument()
    expect(screen.getByText('Удирдагч')).toBeInTheDocument()
  })

  it("shows team messages and the Lead's answer in the Lead's chat", () => {
    const asked: ChatMessage = { id: 'm-team', bot: 'team', from: 'member', text: 'hello from the office', at: 1, state: 'answered' }
    const answer: ChatMessage = { id: 'm-ans', bot: 'lead', from: 'lead', text: 'Сайн байна уу!', at: 2, state: 'sent', replyTo: 'm-team' }
    render(<BotChat snapshot={{ ...emptySnapshot(), messages: [asked, answer] }} bot="lead" now={0} onSend={() => {}} onRetry={() => {}} onBack={() => {}} />)
    expect(screen.getByText('hello from the office')).toBeInTheDocument()
    expect(screen.getByText('Сайн байна уу!')).toBeInTheDocument()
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
    const bots = [...base.bots, { id: 'sales', name: 'Борлуулагч', team: 'Борлуулалт', builtIn: false, status: 'idle' as const, updatedAt: 0, arrived: true }]
    render(<OfficeUI api={fakeApi({ snapshot: { ...base, bots } })} />)
    await userEvent.keyboard('{Meta>}8{/Meta}')
    expect(screen.getByRole('region', { name: 'Борлуулагч' })).toBeInTheDocument()
  })

  afterEach(() => vi.restoreAllMocks())

  it("opens the bot's own Grok chat with the message typed in, once the office has its Grok link", async () => {
    const send = vi.fn(async () => {})
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    render(<OfficeUI api={fakeApi({ send, snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, { lead: { grokId: 'a3305028' } }) })} />)
    await userEvent.type(screen.getByPlaceholderText(/Багтаа бичих/), 'hello{Enter}')
    expect(send).not.toHaveBeenCalled()
    const url = new URL(open.mock.calls[0][0] as string)
    expect(url.searchParams.get('id')).toBe('a3305028')
    expect(url.searchParams.get('text')).toBe('hello')
    expect(screen.getByRole('region', { name: 'Удирдагч' })).toBeInTheDocument()
  })

  it("answers a waiting question in that bot's Grok chat, together with the question it asked", async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const snap = withBots({ ...emptySnapshot(), onboarding: 'done', tasks: [task({ status: 'waiting', question: { id: 'q-1', text: 'Үнийг өөрчлөх үү?', options: ['A', 'B'] } })] }, { offer: { status: 'waiting', grokId: '2ad8d2db' } })
    render(<OfficeUI api={fakeApi({ snapshot: snap })} />)
    await userEvent.click(screen.getByRole('button', { name: 'B' }))
    const url = new URL(open.mock.calls[0][0] as string)
    expect(url.searchParams.get('id')).toBe('2ad8d2db')
    expect(url.searchParams.get('text')).toContain('Үнийг өөрчлөх үү?')
    expect(url.searchParams.get('text')).toMatch(/B$/)
  })

  it('keeps panels and the message box working when WebGL is unavailable', () => {
    render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, {}) })} />)
    expect(screen.getByText(/3D оффисыг харуулж чадсангүй/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Дууссан' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Одоо' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Багтаа бичих/)).toBeInTheDocument()
  })

  it("still sends through the office chat for a bot with no Grok link, and opens the Lead's panel", async () => {
    const send = vi.fn(async () => {})
    render(<OfficeUI api={fakeApi({ send, snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, {}) })} />)
    await userEvent.type(screen.getByPlaceholderText(/Багтаа бичих/), 'hello{Enter}')
    expect(send.mock.calls[0].slice(0, 2)).toEqual(['team', 'hello'])
    expect(screen.getByRole('region', { name: 'Удирдагч' })).toBeInTheDocument()
  })

  it('lists all seven bots in the left sidebar, and clicking one opens its chat', async () => {
    render(<OfficeUI api={fakeApi({ snapshot: withBots({ ...emptySnapshot(), onboarding: 'done' }, { researcher: { status: 'working', lastText: '5 бүтээгдэхүүн шалгаж байна' } }) })} />)
    const team = screen.getByRole('region', { name: 'Баг' })
    expect(within(team).getAllByRole('button')).toHaveLength(7)
    expect(within(team).getByText('5 бүтээгдэхүүн шалгаж байна')).toBeInTheDocument()
    await userEvent.click(within(team).getByRole('button', { name: /Судлаач/ }))
    expect(screen.getByRole('region', { name: 'Судлаач' })).toBeInTheDocument()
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

  it('asks for the password when logged out and logs in with it', async () => {
    const login = vi.fn(async () => 'ok' as const)
    render(<OfficeUI api={fakeApi({ connection: 'login', snapshot: null, login })} />)
    const form = screen.getByRole('form', { name: 'Нэвтрэх' })
    await userEvent.type(within(form).getByLabelText('Нууц үг'), 'secret')
    await userEvent.click(within(form).getByRole('button', { name: 'Нэвтрэх' }))
    expect(login).toHaveBeenCalledWith('secret')
  })
})
