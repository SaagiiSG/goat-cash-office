import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILT_IN } from '@shared/bots'
import type { BotState, Card, Snapshot } from '@shared/protocol'
import { connectRoles } from '@/state/derive'
import { emptySnapshot } from '@/state/reducer'
import type { OfficeApi } from '@/state/useOffice'
import { ConnectTeam } from '@/ui/ConnectTeam'
import { grokPromptUrl } from '@/ui/grokLink'
import { OfficeUI } from '@/ui/OfficeUI'

vi.mock('@/lib/webgl', () => ({ hasWebGL: () => false }))

const LEAD = 'a3305028'
const FULL: Card = { sell: 'a', channel: 'b', country: 'c', revenueUsd: 1, adSpendUsd: 1, problem: 'd', goal: 'e', customer: 'f' }
const sales: BotState = { id: 'sales', name: 'Борлуулагч', team: 'Борлуулалт', builtIn: false, status: 'idle', updatedAt: 0, arrived: true, reported: true, grokId: 'g-sales' }

/** Every built-in present; `connected` ones have reported and hold a Grok id and an inbox. The Lead holds `leadGrokId` either way (null: none). */
const office = (connected: string[], over: Partial<Snapshot> = {}, leadGrokId: string | null = LEAD): Snapshot => {
  const s = emptySnapshot()
  return {
    ...s,
    onboarding: 'done',
    card: FULL,
    bots: s.bots.map((b) => ({ ...b, arrived: true, reported: connected.includes(b.id), grokId: b.id === 'lead' ? (leadGrokId ?? undefined) : connected.includes(b.id) ? `g-${b.id}` : undefined, inbox: connected.includes(b.id) })),
    ...over,
  }
}
const ALL = BUILT_IN.map((b) => b.id)
const FOUR = ['lead', 'coach', 'researcher', 'offer']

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

const rows = () => within(screen.getByRole('list')).getAllByRole('listitem')
const rowOf = (name: string) => rows().find((r) => within(r).queryByText(name))!
const connectPanel = () => screen.queryByRole('region', { name: 'Багаа оффист холбоё' })

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('connectRoles', () => {
  it('covers only the GOAT built-ins present in the office, in built-in order', () => {
    const s = office(ALL)
    expect(connectRoles({ ...s, bots: [...s.bots, sales] }).map((r) => r.id)).toEqual(ALL)
  })

  it('leaves out a built-in the member removed', () => {
    const s = office([])
    expect(connectRoles({ ...s, bots: s.bots.filter((b) => b.id !== 'coach') }).map((r) => r.id)).toEqual(ALL.filter((id) => id !== 'coach'))
  })

  it('counts a role connected only when it has reported and the office holds its Grok id and its inbox', () => {
    const s = office(['lead'])
    const bots = s.bots.map((b) =>
      b.id === 'researcher' ? { ...b, reported: true, inbox: true } : b.id === 'offer' ? { ...b, grokId: 'g-offer', inbox: true } : b.id === 'creative' ? { ...b, reported: true, grokId: 'g-creative' } : b,
    )
    const connected = Object.fromEntries(connectRoles({ ...s, bots }).map((r) => [r.id, r.connected]))
    expect(connected).toMatchObject({ lead: true, researcher: false, offer: false, creative: false, coach: false })
  })
})

describe('ConnectTeam', () => {
  it('counts N/M and shows one row per role, connected or waiting', () => {
    render(<ConnectTeam snapshot={office(FOUR)} onStart={vi.fn(async () => {})} />)
    expect(screen.getByRole('status')).toHaveTextContent('4/7 холбогдсон') // a live region, so screen readers hear arrivals
    expect(rows()).toHaveLength(7)
    for (const name of ['Удирдагч', 'Дасгалжуулагч', 'Судлаач', 'Offer']) expect(within(rowOf(name)).getByText('Холбогдсон')).toBeInTheDocument()
    for (const name of ['Креатив', 'Зар байршуулагч', 'Шинжээч']) expect(within(rowOf(name)).getByText('Хүлээж байна')).toBeInTheDocument()
  })

  it('shows a role that reported and has its Grok id but no inbox as missing its inbox', () => {
    const s = office(FOUR)
    render(<ConnectTeam snapshot={{ ...s, bots: s.bots.map((b) => (b.id === 'creative' ? { ...b, reported: true, grokId: 'g-creative' } : b)) }} onStart={vi.fn(async () => {})} />)
    expect(screen.getByRole('status')).toHaveTextContent('4/7 холбогдсон')
    expect(within(rowOf('Креатив')).getByText('Inbox дутуу')).toBeInTheDocument()
    expect(within(rowOf('Шинжээч')).getByText('Хүлээж байна')).toBeInTheDocument()
  })

  it('counts over the roles still in the office', () => {
    const s = office(FOUR)
    render(<ConnectTeam snapshot={{ ...s, bots: s.bots.filter((b) => b.id !== 'analyst') }} onStart={vi.fn(async () => {})} />)
    expect(screen.getByText('4/6 холбогдсон')).toBeInTheDocument()
    expect(rows()).toHaveLength(6)
  })

  it("opens the Lead's Grok chat with the trigger in the click itself, before the office has saved the click", () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const onStart = vi.fn(() => new Promise<void>(() => {})) // never resolves
    render(<ConnectTeam snapshot={office([])} onStart={onStart} />)
    fireEvent.click(screen.getByRole('button', { name: 'Бүх bot-оо холбох' }))
    expect(open).toHaveBeenCalledWith(grokPromptUrl(LEAD, 'Багаа оффист холбо'), '_blank', 'noopener')
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(open.mock.invocationCallOrder[0]).toBeLessThan(onStart.mock.invocationCallOrder[0])
  })

  it('keeps quiet when the office could not save the click, since Grok is already open', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    render(<ConnectTeam snapshot={office([])} onStart={vi.fn(() => Promise.reject(new Error('offline')))} />)
    fireEvent.click(screen.getByRole('button', { name: 'Бүх bot-оо холбох' }))
    await act(async () => {})
    expect(open).toHaveBeenCalledTimes(1)
    expect(connectPanel()).toBeInTheDocument()
  })

  describe('retry', () => {
    const T0 = 1_800_000_000_000
    beforeEach(() => {
      vi.useFakeTimers()
      vi.setSystemTime(T0)
    })

    it('shows "Дахин оролдох" only on unconnected roles, 5 minutes after the click, and retries just that role', () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null)
      const onStart = vi.fn(async () => {})
      render(<ConnectTeam snapshot={office(FOUR, { connectStartedAt: T0 })} onStart={onStart} />)
      expect(screen.queryByRole('button', { name: /^Дахин оролдох/ })).toBeNull()
      act(() => vi.advanceTimersByTime(299_999))
      expect(screen.queryByRole('button', { name: /^Дахин оролдох/ })).toBeNull()
      act(() => vi.advanceTimersByTime(1))
      expect(screen.getAllByRole('button', { name: /^Дахин оролдох/ })).toHaveLength(3)
      for (const name of ['Креатив', 'Зар байршуулагч', 'Шинжээч']) expect(within(rowOf(name)).getByRole('button', { name: /^Дахин оролдох/ })).toBeInTheDocument()
      for (const name of ['Удирдагч', 'Дасгалжуулагч', 'Судлаач', 'Offer']) expect(within(rowOf(name)).queryByRole('button', { name: /^Дахин оролдох/ })).toBeNull()
      expect(vi.getTimerCount()).toBe(0) // the clock stops once the retry shows

      fireEvent.click(screen.getByRole('button', { name: 'Дахин оролдох: Креатив' }))
      expect(open).toHaveBeenCalledWith(grokPromptUrl(LEAD, 'Багаа оффист холбо: creative'), '_blank', 'noopener')
      expect(onStart).not.toHaveBeenCalled() // a retry only opens Grok; it must not restart the clock for the other roles
      expect(screen.getAllByRole('button', { name: /^Дахин оролдох/ })).toHaveLength(3)
    })

    it('shows the retry at once for a click older than 5 minutes, and keeps no clock without a click', () => {
      const { unmount } = render(<ConnectTeam snapshot={office(FOUR)} onStart={vi.fn(async () => {})} />)
      expect(vi.getTimerCount()).toBe(0)
      unmount()
      render(<ConnectTeam snapshot={office(FOUR, { connectStartedAt: T0 - 600_000 })} onStart={vi.fn(async () => {})} />)
      expect(screen.getAllByRole('button', { name: /^Дахин оролдох/ })).toHaveLength(3)
    })
  })

  describe('without a Grok id for the Lead', () => {
    afterEach(() => void delete (navigator as { clipboard?: unknown }).clipboard)
    const setClipboard = (value: unknown) => Object.defineProperty(navigator, 'clipboard', { value, configurable: true })

    it('shows the trigger as selectable text with a copy button, and copying starts the 5 minutes', async () => {
      const writeText = vi.fn(async () => {})
      setClipboard({ writeText })
      const onStart = vi.fn(async () => {})
      render(<ConnectTeam snapshot={office([], {}, null)} onStart={onStart} />)
      expect(screen.queryByRole('button', { name: 'Бүх bot-оо холбох' })).toBeNull()
      expect(screen.getByText('Grok дээр Удирдагчдаа илгээнэ үү')).toBeInTheDocument()
      expect(screen.getByText('Багаа оффист холбо').className).toContain('select-all')
      fireEvent.click(screen.getByRole('button', { name: 'Хуулах' }))
      await act(async () => {})
      expect(writeText).toHaveBeenCalledWith('Багаа оффист холбо')
      expect(onStart).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'Хуулсан' })).toBeInTheDocument()
    })

    it('starts the 5 minutes when the member copies the trigger by hand', () => {
      const onStart = vi.fn(() => Promise.reject(new Error('offline')))
      render(<ConnectTeam snapshot={office([], {}, null)} onStart={onStart} />)
      fireEvent.copy(screen.getByText('Багаа оффист холбо'))
      expect(onStart).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['refuses', { writeText: () => Promise.reject(new Error('denied')) }],
      ['is missing', undefined],
    ])('keeps working when the clipboard %s', async (_, clipboard) => {
      setClipboard(clipboard)
      render(<ConnectTeam snapshot={office([], {}, null)} onStart={vi.fn(async () => {})} />)
      fireEvent.click(screen.getByRole('button', { name: 'Хуулах' }))
      await act(async () => {})
      expect(screen.getByText('Багаа оффист холбо')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Хуулах' })).toBeInTheDocument()
    })
  })
})

describe('OfficeUI and the connect step', () => {
  it('hides the step once every role is connected', () => {
    render(<OfficeUI api={fakeApi({ snapshot: office(ALL) })} />)
    expect(connectPanel()).toBeNull()
    expect(screen.queryByRole('region', { name: 'Business card' })).toBeNull()
  })

  it('shows while a role is unconnected, even when onboarding is done and the card is full', () => {
    render(<OfficeUI api={fakeApi({ snapshot: office(FOUR) })} />)
    expect(connectPanel()).toBeInTheDocument()
  })

  it('comes before the card questions', () => {
    const { unmount } = render(<OfficeUI api={fakeApi({ snapshot: office(ALL, { onboarding: 'asking', card: {} }) })} />)
    expect(screen.getByRole('region', { name: 'Business card' })).toBeInTheDocument()
    expect(connectPanel()).toBeNull()
    unmount()
    render(<OfficeUI api={fakeApi({ snapshot: office(FOUR, { onboarding: 'asking', card: {} }) })} />)
    expect(connectPanel()).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Business card' })).toBeNull()
  })

  it('stays away while a simulation plays', () => {
    render(<OfficeUI api={fakeApi({ simulated: true, snapshot: office([]) })} />)
    expect(connectPanel()).toBeNull()
  })

  it('calls the office when the button is pressed', () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    const startConnect = vi.fn(async () => {})
    render(<OfficeUI api={fakeApi({ startConnect, snapshot: office([]) })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Бүх bot-оо холбох' }))
    expect(startConnect).toHaveBeenCalledTimes(1)
  })

  describe('on a phone', () => {
    beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(max-width: 767px)', addEventListener() {}, removeEventListener() {} })))
    afterEach(() => vi.unstubAllGlobals())

    const waitingOffice = (connected: string[]): Snapshot => {
      const s = office(connected, { tasks: [{ id: 't-1', bot: 'coach', title: 'Төлөвлөгөө', status: 'waiting', startedAt: 0, updatedAt: 0, question: { id: 'q-1', text: 'Энэ долоо хоногт юу хийх вэ?' } }] })
      return { ...s, bots: s.bots.map((b) => (b.id === 'coach' ? { ...b, status: 'waiting' as const } : b)) }
    }

    it('adds a first "Холбох" tab, selected, beside the team, waiting and done tabs', async () => {
      render(<OfficeUI api={fakeApi({ snapshot: waitingOffice(FOUR) })} />)
      expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Холбох4/7', 'Баг', expect.stringMatching(/^Хүлээж байна/), 'Дууссан'])
      expect(screen.getByRole('tab', { name: /Холбох/ })).toHaveAttribute('aria-selected', 'true')
      expect(connectPanel()).toBeInTheDocument()
      await userEvent.click(screen.getByRole('tab', { name: /Хүлээж байна/ }))
      expect(within(screen.getByRole('region', { name: 'Хүлээж байна' })).getByText('Энэ долоо хоногт юу хийх вэ?')).toBeInTheDocument()
      expect(screen.getByPlaceholderText(/Багтаа бичих/)).toBeInTheDocument()
    })

    it('drops the tab once the last role connects, and falls back to the team tab', () => {
      const { rerender } = render(<OfficeUI api={fakeApi({ snapshot: waitingOffice(FOUR) })} />)
      rerender(<OfficeUI api={fakeApi({ snapshot: waitingOffice(ALL) })} />)
      expect(screen.queryByRole('tab', { name: /Холбох/ })).toBeNull()
      expect(connectPanel()).toBeNull()
      expect(screen.getByRole('tab', { name: 'Баг' })).toHaveAttribute('aria-selected', 'true')
    })
  })
})
