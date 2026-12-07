import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CustomerProfile, Snapshot } from '@shared/protocol'
import { mn } from '@/i18n/mn'
import type { OfficeSceneProps } from '@/scene/OfficeScene'
import { hallCustomers } from '@/state/derive'
import { emptySnapshot } from '@/state/reducer'
import type { OfficeApi } from '@/state/useOffice'
import { CustomerPanel } from '@/ui/CustomerPanel'
import { OfficeUI } from '@/ui/OfficeUI'

// A stand-in for the 3D scene: one button per avatar in the hall (the real tap path, onSelectCustomer) and one bot.
vi.mock('@/lib/webgl', () => ({ hasWebGL: () => true }))
vi.mock('@/scene/OfficeScene', () => ({
  OfficeScene: ({ snapshot, customer, onSelectCustomer, onBotClick }: OfficeSceneProps) => (
    <div data-testid="scene" data-customer={customer ?? ''}>
      {hallCustomers(snapshot).map((c) => (
        <button key={c.id} type="button" onClick={() => onSelectCustomer(c.id)}>
          {`avatar ${c.id}`}
        </button>
      ))}
      <button type="button" onClick={() => onBotClick('offer')}>
        bot offer
      </button>
    </div>
  ),
}))

const NOW = 1_800_000_000_000
const DAY = 86_400_000
const LABELS = ['Хэн бэ', 'Юу хүсдэг вэ', 'Юу нь саад болдог вэ', 'Хаана байдаг вэ', 'Ямар үг татдаг вэ']
const mom: CustomerProfile = { id: 'mom', name: 'Ажилтай залуу ээж', main: true, who: '28-35 настай, ажилтай', wants: 'Цаг хэмнэх', blocks: 'Чанарт эргэлздэг', where: 'Instagram', hook: 'Орой болгон 20 минут хэмнэ', by: 'researcher', updatedAt: NOW - 2 * DAY }
const student: CustomerProfile = { id: 'student', name: 'Анх удаа авч байгаа оюутан', who: '19-23 настай', by: 'researcher', updatedAt: NOW - 5 * 60_000 }

/** The value shown under a label. */
const field = (label: string) => {
  const term = screen.getByText(label, { selector: 'dt' })
  return term.nextElementSibling as HTMLElement
}

describe('hallCustomers', () => {
  const snap = (over: Partial<Snapshot>): Snapshot => ({ ...emptySnapshot(), ...over })
  it('puts the main profile first, then the rest, at most 6', () => {
    const subs = Array.from({ length: 6 }, (_, i): CustomerProfile => ({ id: `s${i}`, name: `S${i}`, by: 'researcher', updatedAt: 0 }))
    expect(hallCustomers(snap({ customers: [...subs.slice(0, 2), mom, ...subs.slice(2)] })).map((c) => c.id)).toEqual(['mom', 's0', 's1', 's2', 's3', 's4'])
  })
  it("without a main profile, the card's customer is the main avatar, id 'main'", () => {
    const list = hallCustomers(snap({ card: { customer: '25-35 насны ээжүүд' }, customers: [student] }))
    expect(list.map((c) => c.id)).toEqual(['main', 'student'])
    expect(list[0]).toMatchObject({ main: true, who: '25-35 насны ээжүүд', name: mn.customerTag })
    expect(list[0].by).toBeUndefined()
  })
  it('a main profile wins over the card, and with neither only the others show', () => {
    expect(hallCustomers(snap({ card: { customer: 'ээжүүд' }, customers: [student, mom] })).map((c) => c.id)).toEqual(['mom', 'student'])
    expect(hallCustomers(snap({ customers: [student] })).map((c) => c.id)).toEqual(['student'])
    expect(hallCustomers(snap({}))).toEqual([])
  })
})

describe('CustomerPanel', () => {
  const panel = (c: ReturnType<typeof hallCustomers>[number], onTalk = vi.fn(), onClose = vi.fn()) => {
    render(<CustomerPanel customer={c} index={0} bots={emptySnapshot().bots} now={NOW} onTalk={onTalk} onClose={onClose} />)
    return { onTalk, onClose }
  }

  it('shows every field under its label, who wrote it and when', () => {
    panel({ ...mom, main: true })
    expect(screen.getByRole('region', { name: mom.name })).toBeInTheDocument()
    expect(LABELS.map((l) => field(l).textContent)).toEqual([mom.who, mom.wants, mom.blocks, mom.where, mom.hook])
    expect(screen.getByText('Судлаач · 2 өдрийн өмнө')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Судлаачаас асуух' })).toBeNull() // nothing left to fill
  })

  it("says what isn't filled yet, and asks the Researcher for this profile's gaps", async () => {
    const { onTalk } = panel({ ...student, main: false })
    expect(field('Хэн бэ').textContent).toBe('19-23 настай')
    for (const l of LABELS.slice(1)) expect(field(l).textContent).toBe('Одоохондоо бөглөөгүй')
    expect(screen.getByText('Судлаач · 5 минутын өмнө')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Судлаачаас асуух' }))
    expect(onTalk).toHaveBeenCalledWith('researcher', expect.stringContaining(student.name))
  })

  it("for the card-only main shows the card's words and asks the Researcher to fill the profiles", async () => {
    const [main] = hallCustomers({ ...emptySnapshot(), card: { customer: '25-35 насны ээжүүд' } })
    const { onTalk, onClose } = panel(main)
    expect(field('Хэн бэ').textContent).toBe('25-35 насны ээжүүд')
    expect(screen.getByText(mn.customers.fromCard)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Судлаачаас асуух' }))
    expect(onTalk).toHaveBeenCalledWith('researcher', mn.customers.askText())
    await userEvent.click(screen.getByRole('button', { name: 'Хаах' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('says how long ago, in Mongolian', () => {
    const ago = mn.customers.ago
    expect([ago(10_000), ago(5 * 60_000), ago(3 * 3_600_000), ago(2 * DAY)]).toEqual(['Дөнгөж сая', '5 минутын өмнө', '3 цагийн өмнө', '2 өдрийн өмнө'])
  })
})

describe('OfficeUI and the customers', () => {
  const fakeApi = (snapshot: Snapshot, over: Partial<OfficeApi> = {}): OfficeApi => ({
    snapshot,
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
  // every bot in, reported and Grok-linked, but without an inbox: talking opens Grok, and the connect step shows in the
  // aside until a bot or a customer is opened
  const office = (over: Partial<Snapshot> = {}): Snapshot => {
    const s = emptySnapshot()
    return { ...s, onboarding: 'done', bots: s.bots.map((b) => ({ ...b, arrived: true, reported: true, grokId: `g-${b.id}` })), ...over }
  }
  const scene = () => screen.getByTestId('scene')
  // the scene is lazy: wait for it once per render
  const show = async (snapshot: Snapshot) => {
    const r = render(<OfficeUI api={fakeApi(snapshot)} />)
    await screen.findByTestId('scene')
    return r
  }
  afterEach(() => vi.restoreAllMocks())

  it('a tap opens that customer; a bot closes it, and the customer closes the bot', async () => {
    await show(office({ customers: [mom, student] }))
    await userEvent.click(within(scene()).getByRole('button', { name: 'avatar student' }))
    expect(screen.getByRole('region', { name: student.name })).toBeInTheDocument()
    expect(scene().dataset.customer).toBe('student')
    await userEvent.click(within(scene()).getByRole('button', { name: 'bot offer' }))
    expect(screen.getByRole('region', { name: 'Offer' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: student.name })).toBeNull()
    expect(scene().dataset.customer).toBe('')
    await userEvent.click(within(scene()).getByRole('button', { name: 'avatar mom' }))
    expect(screen.getByRole('region', { name: mom.name })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Offer' })).toBeNull()
  })

  it('Esc, the close button and a second tap close it', async () => {
    await show(office({ customers: [mom] }))
    const open = () => userEvent.click(within(scene()).getByRole('button', { name: 'avatar mom' }))
    await open()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: mom.name })).toBeNull()
    await open()
    await userEvent.click(within(screen.getByRole('region', { name: mom.name })).getByRole('button', { name: 'Хаах' }))
    expect(screen.queryByRole('region', { name: mom.name })).toBeNull()
    await open()
    await open()
    expect(screen.queryByRole('region', { name: mom.name })).toBeNull()
  })

  it('shows a changed profile, and closes when the profile goes', async () => {
    const { rerender } = await show(office({ customers: [mom, student] }))
    await userEvent.click(within(scene()).getByRole('button', { name: 'avatar student' }))
    rerender(<OfficeUI api={fakeApi(office({ customers: [mom, { ...student, wants: 'Хямд' }] }))} />)
    expect(field('Юу хүсдэг вэ').textContent).toBe('Хямд')
    rerender(<OfficeUI api={fakeApi(office({ customers: [mom] }))} />)
    expect(screen.queryByRole('region', { name: student.name })).toBeNull()
    expect(scene().dataset.customer).toBe('')
  })

  it("asking from the card-only main talks to the Researcher in its Grok chat and opens the Researcher's panel", async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    await show(office({ card: { customer: '25-35 насны ээжүүд' } }))
    await userEvent.click(within(scene()).getByRole('button', { name: 'avatar main' }))
    await userEvent.click(screen.getByRole('button', { name: 'Судлаачаас асуух' }))
    const url = new URL(open.mock.calls[0][0] as string)
    expect(url.searchParams.get('id')).toBe('g-researcher')
    expect(url.searchParams.get('text')).toBe(mn.customers.askText())
    expect(screen.getByRole('region', { name: 'Судлаач' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: mn.customerTag })).toBeNull()
  })

  it("asking a Researcher with an inbox goes through the office, opens no Grok tab, and opens the Researcher's panel", async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const snapshot = office({ card: { customer: '25-35 насны ээжүүд' } })
    snapshot.bots = snapshot.bots.map((b) => (b.id === 'researcher' ? { ...b, inbox: true } : b))
    const api = fakeApi(snapshot)
    render(<OfficeUI api={api} />)
    await screen.findByTestId('scene')
    await userEvent.click(within(scene()).getByRole('button', { name: 'avatar main' }))
    await userEvent.click(screen.getByRole('button', { name: 'Судлаачаас асуух' }))
    expect(api.send).toHaveBeenCalledWith('researcher', mn.customers.askText(), undefined)
    expect(open).not.toHaveBeenCalled()
    expect(screen.getByRole('region', { name: 'Судлаач' })).toBeInTheDocument()
  })

  it('offers no ask while a simulation plays: its customers are made up, and the real Researcher would overwrite real profiles', async () => {
    render(<OfficeUI api={fakeApi(office({ customers: [student] }), { simulated: true })} />)
    await screen.findByTestId('scene')
    await userEvent.click(within(scene()).getByRole('button', { name: 'avatar student' }))
    expect(screen.getByRole('region', { name: student.name })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Судлаачаас асуух' })).toBeNull()
  })

  it('offers no ask when the office has no Researcher, so no message goes to a missing bot', async () => {
    const snapshot = office({ customers: [student] })
    await show({ ...snapshot, bots: snapshot.bots.filter((b) => b.id !== 'researcher') })
    await userEvent.click(within(scene()).getByRole('button', { name: 'avatar student' }))
    expect(screen.getByRole('region', { name: student.name })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Судлаачаас асуух' })).toBeNull()
  })

  describe('on a phone', () => {
    beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(max-width: 767px)', addEventListener() {}, removeEventListener() {} })))
    afterEach(() => vi.unstubAllGlobals())

    it('a customer opens as the sheet, and closing it leaves the bots closed too', async () => {
      await show(office({ customers: [mom] }))
      await userEvent.click(within(scene()).getByRole('button', { name: 'avatar mom' }))
      const sheet = await screen.findByRole('dialog')
      expect(within(sheet).getByRole('region', { name: mom.name })).toBeInTheDocument()
      await userEvent.click(within(sheet).getByRole('button', { name: 'Хаах' }))
      expect(screen.queryByRole('region', { name: mom.name })).toBeNull()
    })
  })
})
