import { readFileSync } from 'node:fs'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { BotState, ChatMessage, Snapshot, Task } from '@shared/protocol'
import { buildLayout } from '@/scene/building/layout'
import { teamsOf } from '@/state/derive'
import { emptySnapshot } from '@/state/reducer'
import { BotTag } from '@/ui/ar/BotTag'
import { RoomLabel } from '@/ui/ar/RoomLabel'
import { TAG_H, declutter, placedBox, screenPositions, tetherPath, type TagBox } from '@/ui/ar/screenPositions'
import { BotPanel, type BotPanelProps } from '@/ui/BotPanel'

const sales: BotState = { id: 'sales', name: 'Борлуулагч', team: 'Борлуулалт', builtIn: false, status: 'idle', updatedAt: 0, arrived: true, reported: true }
const office = (over: Partial<Snapshot> = {}, extra: BotState[] = [sales]): Snapshot => {
  const s = emptySnapshot()
  return { ...s, bots: [...s.bots.map((b) => ({ ...b, arrived: true })), ...extra], ...over }
}
const waitingTask = (question: Task['question'], over: Partial<Task> = {}): Task => ({ id: 't-1', bot: 'offer', title: 'Bundle', status: 'waiting', startedAt: 0, updatedAt: 0, question, ...over })
const withStatus = (s: Snapshot, id: string, over: Partial<BotState>): Snapshot => ({ ...s, bots: s.bots.map((b) => (b.id === id ? { ...b, ...over } : b)) })
const roomsOf = (s: Snapshot) => buildLayout(teamsOf(s.bots).map((t) => ({ key: t.key, name: t.name, botIds: t.bots.map((b) => b.id) }))).roomOfTeam

function panel(p: Partial<BotPanelProps> & Pick<BotPanelProps, 'snapshot' | 'bot'>) {
  const props: BotPanelProps = { now: 0, roomOfTeam: {}, onTalk: vi.fn(), onSit: vi.fn(), onRemove: vi.fn(), onRetry: vi.fn(), onClose: vi.fn(), ...p }
  return { ...render(<BotPanel {...props} />), props }
}

describe('BotPanel', () => {
  it("shows the waiting question's options and talks to the bot with the chosen answer", async () => {
    const snapshot = withStatus(office({ tasks: [waitingTask({ id: 'q-1', text: 'Үнийг өөрчлөх үү?', options: ['A', 'B'] })] }), 'offer', { status: 'waiting', taskId: 't-1' })
    const { props } = panel({ snapshot, bot: 'offer' })
    expect(screen.getByText('Үнийг өөрчлөх үү?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'B' }))
    expect(props.onTalk).toHaveBeenCalledWith('offer', 'B', 'q-1')
  })

  it("links a Grok approval to the bot's own Grok chat once it has a Grok id", () => {
    const snapshot = withStatus(office({ tasks: [waitingTask({ id: 'q-dm', text: 'DM илгээх үү?', approveInGrok: true }, { id: 't-dm' })] }), 'offer', { status: 'waiting', grokId: '2ad8d2db' })
    panel({ snapshot, bot: 'offer' })
    const url = new URL(screen.getByRole('link', { name: 'Grok-д зөвшөөрөх' }).getAttribute('href')!)
    expect(url.searchParams.get('id')).toBe('2ad8d2db')
    expect(url.searchParams.get('text')).toContain('t-dm')
  })

  it('removes a bot only after the member confirms', async () => {
    const { props } = panel({ snapshot: office(), bot: 'sales' })
    await userEvent.click(screen.getByRole('button', { name: 'Оффисоос хасах' }))
    expect(props.onRemove).not.toHaveBeenCalled()
    const confirm = await screen.findByRole('alertdialog')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Хасах' }))
    expect(props.onRemove).toHaveBeenCalledWith('sales')
  })

  it('keeps the remove button away from the Lead', () => {
    panel({ snapshot: office(), bot: 'lead' })
    expect(screen.queryByRole('button', { name: 'Оффисоос хасах' })).toBeNull()
  })

  it("sits at the bot's team table, and hides the button when its team has no wing", async () => {
    const snapshot = office()
    const { props, unmount } = panel({ snapshot, bot: 'sales', roomOfTeam: roomsOf(snapshot) })
    await userEvent.click(screen.getByRole('button', { name: 'Багтай суух' }))
    expect(props.onSit).toHaveBeenCalledWith('wing:борлуулалт')
    unmount()
    panel({ snapshot, bot: 'sales', roomOfTeam: {} })
    expect(screen.queryByRole('button', { name: 'Багтай суух' })).toBeNull()
  })

  it('truncates a 40-character Mongolian name instead of widening the panel', () => {
    const name = 'Захиалга авч харилцагчтай ярьдаг туслагч'
    expect(name).toHaveLength(40)
    panel({ snapshot: office({}, [{ ...sales, name }]), bot: 'sales' })
    expect(screen.getByRole('heading', { name }).className).toContain('truncate')
  })

  it('shows the current task and its step', () => {
    const task: Task = { id: 't-2', bot: 'researcher', title: 'Өрсөлдөгчдийн үнэ', status: 'active', step: '2/4', startedAt: 0, updatedAt: 0 }
    panel({ snapshot: withStatus(office({ tasks: [task] }), 'researcher', { status: 'working', taskId: 't-2', updatedAt: 0 }), bot: 'researcher' })
    expect(screen.getByText('Өрсөлдөгчдийн үнэ')).toBeInTheDocument()
    expect(screen.getByText(/алхам 2\/4/)).toBeInTheDocument()
    expect(screen.queryByText(/юу хийлгэхээ бичээрэй/)).toBeNull() // no empty-thread hint under a task
  })

  it('shows a waiting question once, not again as a thread step', () => {
    const q = 'Үнийг өөрчлөх үү?'
    const snapshot = withStatus(office({ tasks: [waitingTask({ id: 'q-1', text: q, options: ['A'] })], feed: [{ id: 1, at: 1, bot: 'offer', kind: 'waiting', text: q }] }), 'offer', { status: 'waiting' })
    panel({ snapshot, bot: 'offer' })
    expect(screen.getAllByText(q)).toHaveLength(1)
  })

  it('sends the message box through onTalk', async () => {
    const { props } = panel({ snapshot: office(), bot: 'sales' })
    await userEvent.type(screen.getByPlaceholderText(/Борлуулагч-д бичих/), 'сайн уу{Enter}')
    expect(props.onTalk).toHaveBeenCalledWith('sales', 'сайн уу')
  })

  // The thread logic moved here from BotChat.
  it('offers a resend on a failed message', async () => {
    const failed: ChatMessage = { id: 'm-1', bot: 'creative', from: 'member', text: 'hook бич', at: 1, state: 'failed' }
    const { props } = panel({ snapshot: { ...emptySnapshot(), messages: [failed] }, bot: 'creative' })
    await userEvent.click(screen.getByRole('button', { name: 'Дахин илгээх' }))
    expect(props.onRetry).toHaveBeenCalledWith('m-1')
  })

  it('keeps working when a new message arrives in a browser whose scrollIntoView returns a Promise', () => {
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = (() => Promise.resolve()) as unknown as typeof original
    try {
      const first: ChatMessage = { id: 'm-a', bot: 'lead', from: 'member', text: 'нэг', at: 1, state: 'sent' }
      const second: ChatMessage = { id: 'm-b', bot: 'lead', from: 'lead', text: 'хоёр', at: 2, state: 'sent' }
      const { props, rerender } = panel({ snapshot: { ...emptySnapshot(), messages: [first] }, bot: 'lead' })
      rerender(<BotPanel {...props} snapshot={{ ...emptySnapshot(), messages: [first, second] }} />)
      expect(screen.getByText('хоёр')).toBeInTheDocument()
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('shows a teammate answering for this bot in this chat, labelled with who answered', () => {
    const asked: ChatMessage = { id: 'm-yoo', bot: 'analyst', from: 'member', text: 'yoo', at: 1, state: 'answered' }
    const answer: ChatMessage = { id: 'm-lead', bot: 'lead', from: 'lead', text: 'Шинжээчид зориулсан зурвас ирлээ', at: 2, state: 'sent', replyTo: 'm-yoo' }
    panel({ snapshot: { ...emptySnapshot(), messages: [asked, answer] }, bot: 'analyst' })
    expect(screen.getByText('Шинжээчид зориулсан зурвас ирлээ')).toBeInTheDocument()
    expect(screen.getByText('Удирдагч')).toBeInTheDocument()
  })

  it("shows team messages and the Lead's answer in the Lead's chat", () => {
    const asked: ChatMessage = { id: 'm-team', bot: 'team', from: 'member', text: 'hello from the office', at: 1, state: 'answered' }
    const answer: ChatMessage = { id: 'm-ans', bot: 'lead', from: 'lead', text: 'Сайн байна уу!', at: 2, state: 'sent', replyTo: 'm-team' }
    panel({ snapshot: { ...emptySnapshot(), messages: [asked, answer] }, bot: 'lead' })
    expect(screen.getByText('hello from the office')).toBeInTheDocument()
    expect(screen.getByText('Сайн байна уу!')).toBeInTheDocument()
  })
})

describe('tetherPath', () => {
  const panelRect = { left: 1084, top: 80, right: 1424, bottom: 804, width: 340, height: 724 }
  const viewport = { w: 1440, h: 900 }
  const end = (d: string) => d.trim().split(/[ML]/).filter(Boolean).at(-1)!.trim().split(/\s+/).map(Number)

  it("runs from an on-screen bot to the panel's left edge", () => {
    const r = tetherPath({ x: 500, y: 300, onScreen: true }, panelRect as DOMRect, viewport)
    expect(r.edgePointer).toBe(false)
    expect(r.d.startsWith('M 500 300')).toBe(true)
    expect(end(r.d)).toEqual([1084, 300])
  })

  it('points to the nearest screen edge when the bot is off screen, and still ends at the panel', () => {
    const r = tetherPath({ x: -400, y: 500, onScreen: false }, panelRect as DOMRect, viewport)
    expect(r.edgePointer).toBe(true)
    expect(end(r.d)[0]).toBe(1084)
    const xs = r.d.split(/[ML]/).filter(Boolean).map((p) => Number(p.trim().split(/\s+/)[0]))
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0) // drawn inside the screen, from its left edge
    expect(Math.min(...xs)).toBeLessThan(20)
  })

  it('keeps the edge pointer out from under the side panel and the message box', () => {
    const free = { left: 332, top: 72, bottom: 92 }
    const xs = (d: string) => d.split(/[ML]/).filter(Boolean).map((p) => Number(p.trim().split(/\s+/)[0]))
    const ys = (d: string) => d.split(/[ML]/).filter(Boolean).map((p) => Number(p.trim().split(/\s+/)[1]))
    expect(Math.min(...xs(tetherPath({ x: -400, y: 500, onScreen: false }, panelRect as DOMRect, viewport, free).d))).toBeGreaterThanOrEqual(332)
    expect(Math.max(...ys(tetherPath({ x: 700, y: 2000, onScreen: false }, panelRect as DOMRect, viewport, free).d))).toBeLessThanOrEqual(900 - 92)
  })

  it('keeps the end inside the panel when the bot is far above it', () => {
    const r = tetherPath({ x: 500, y: 20, onScreen: true }, panelRect as DOMRect, viewport)
    const [x, y] = end(r.d)
    expect(x).toBe(1084)
    expect(y).toBeGreaterThan(panelRect.top)
  })
})

describe('declutter', () => {
  const tag = (id: string, x: number, rank: number, depth = 0.5): TagBox => ({ id, x, y: 400, w: 100, rank, depth })

  it('leaves tags that do not touch alone', () => {
    expect(declutter([tag('a', 100, 4), tag('b', 400, 4)])).toEqual({ a: 0, b: 0 })
  })

  it('lifts the farther of two overlapping idle tags one row, so both names read', () => {
    expect(declutter([tag('far', 120, 4, 0.9), tag('near', 100, 4, 0.3)])).toEqual({ near: 0, far: TAG_H + 2 })
  })

  const overlap = (a: ReturnType<typeof placedBox>, b: ReturnType<typeof placedBox>) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b
  /** Every name still shown is clear of every other tag and dot. */
  const namesClear = (tags: TagBox[], out: Record<string, number>) =>
    tags.every((a) => out[a.id] < 0 || tags.every((b) => a === b || !overlap(placedBox(a, out[a.id]), placedBox(b, out[b.id]))))

  it('shrinks a crowded idle tag to its dot and lifts the dot clear of the names', () => {
    const tags = [tag('a', 100, 4, 0.1), tag('b', 110, 4, 0.2), tag('c', 120, 4, 0.3)]
    const out = declutter(tags)
    expect(out.c).toBeLessThan(0)
    expect(namesClear(tags, out)).toBe(true)
  })

  it('gives every bot a tag in a crowded lounge, and no tag or dot covers a name that shows', () => {
    const tags = Array.from({ length: 20 }, (_, i) => ({ ...tag(`b${i}`, 100 + (i % 5) * 25, i < 2 ? 1 : i < 4 ? 3 : 4, i / 20), y: 400 + Math.floor(i / 5) * 20 }))
    const out = declutter(tags)
    expect(Object.keys(out)).toHaveLength(20)
    expect(out.b0).toBeGreaterThanOrEqual(0) // the waiting ones keep their names
    expect(out.b1).toBeGreaterThanOrEqual(0)
    expect(namesClear(tags, out)).toBe(true)
  })

  it('never hides a waiting or error tag: it lifts clear, and idle neighbours shrink', () => {
    const out = declutter([tag('idle', 100, 4, 0.1), tag('wait', 110, 1, 0.9), tag('err', 105, 2, 0.5)])
    expect(out.idle).toBeLessThan(0)
    expect(out.wait).toBe(0)
    expect(out.err).toBeGreaterThan(0)
  })

  it("keeps the open bot's tag on its bot", () => {
    expect(declutter([tag('wait', 100, 1, 0.1), tag('open', 100, 0, 0.9)]).open).toBe(0)
  })

  it('treats room labels as fixed boxes: nearby tags climb clear or shrink to a dot above, and none covers a label', () => {
    const label = { l: 40, r: 160, t: 376, b: 400 } // a label whose bottom centre sits where the tags' anchors are
    const tags = [tag('open', 100, 0, 0.1), tag('work', 90, 3, 0.2), tag('idle', 110, 4, 0.3), tag('far', 400, 4)]
    const out = declutter(tags, [label])
    expect(Object.keys(out).sort()).toEqual(['far', 'idle', 'open', 'work'])
    expect(out.far).toBe(0)
    for (const t of tags) expect(overlap(placedBox(t, out[t.id]), label), t.id).toBe(false)
    expect(namesClear(tags, out)).toBe(true)
  })

  it('keeps every waiting tag readable when the whole bench waits', () => {
    const out = declutter(Array.from({ length: 6 }, (_, i) => tag(`w${i}`, 100 + i * 10, 1, i / 10)))
    expect(Object.values(out).every((v) => v >= 0)).toBe(true)
    expect(new Set(Object.values(out)).size).toBe(6)
  })
})

describe('tags and room labels', () => {
  const long = 'Захиалга авч харилцагчтай ярьдаг туслагч'

  it('truncates a 40-character name inside a tag, and says when the bot waits', () => {
    render(<BotTag id="sales" name={long} status="waiting" onClick={() => {}} />)
    expect(screen.getByText(long).className).toContain('truncate')
    expect(screen.getByText(/хүлээж байна/)).toBeInTheDocument()
  })

  it('fills a waiting tag with the waiting colour, the one solid pill among the dark glass tags; the others stay glass', () => {
    const tagOf = (status: 'waiting' | 'working' | 'error') => <BotTag id="sales" name="Борлуулагч" status={status} onClick={() => {}} />
    const { rerender } = render(tagOf('waiting'))
    expect(screen.getByRole('button').className).toContain('[--glass-bg:var(--status-waiting)]')
    for (const s of ['working', 'error'] as const) {
      rerender(tagOf(s))
      expect(screen.getByRole('button').className, s).not.toContain('--glass-bg')
    }
  })

  it('slides the pill sideways by its shift from declutter, so it stays on screen, while its stem stays on the bot', () => {
    act(() => screenPositions.write(new Map(), { sales: 10 }, { sales: 30 }))
    render(<BotTag id="sales" name="Борлуулагч" status="waiting" onClick={() => {}} />)
    const pill = screen.getByRole('button')
    expect(pill.style.transform).toBe('translateX(30px)')
    const stem = pill.nextElementSibling as HTMLElement
    expect(stem.style.height).toBe('10px')
    expect(stem.style.transform).toBe('')
    act(() => screenPositions.write(new Map(), {}, {}))
  })

  it("shows the bot's last line while the bot is hovered in 3D, and keeps it hidden otherwise", () => {
    const tagWith = (hover: boolean) => <BotTag id="sales" name="Борлуулагч" status="working" lastText="5 бүтээгдэхүүн шалгаж байна" hover={hover} onClick={() => {}} />
    const { rerender } = render(tagWith(false))
    const bubble = () => screen.getByText('5 бүтээгдэхүүн шалгаж байна').parentElement!.className
    expect(bubble()).toMatch(/(^| )hidden( |$)/)
    rerender(tagWith(true))
    expect(bubble()).not.toMatch(/(^| )hidden( |$)/)
  })

  it('keeps tags out of the Tab order (the roster and search are the keyboard paths), and shows the line on focus too', () => {
    render(<BotTag id="sales" name="Борлуулагч" status="idle" lastText="Мессеж бэлэн" onClick={() => {}} />)
    expect(screen.getByRole('button')).toHaveAttribute('tabindex', '-1')
    expect(screen.getByText('Мессеж бэлэн').parentElement!.className).toContain('group-focus-within:block')
  })

  it('truncates a 30-character team name in a room label and shows the bot count', () => {
    const team = 'Борлуулалт ба харилцагчийн баг'
    expect(team).toHaveLength(30)
    render(<RoomLabel name={team} count={3} />)
    expect(screen.getByText(team).className).toContain('truncate')
    expect(screen.getByText('3')).toBeInTheDocument()
  })
})

describe('glass tokens', () => {
  const css = readFileSync('src/index.css', 'utf8')
  const token = (name: string, block = css) => block.match(new RegExp(`${name}:\\s*(oklch\\([^)]*\\))`))![1]
  // oklch → sRGB (0..1, gamma-encoded) and alpha; browsers composite in gamma space.
  const rgb = (v: string) => {
    const [L, C, H, A = 1] = v.replace(/oklch\(|\)|\//g, ' ').trim().split(/\s+/).map(Number)
    const [a, b] = [C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)]
    const [l, m, s] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((x) => x ** 3)
    const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    return { c: lin.map((x) => Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055))), alpha: A }
  }
  const lum = (c: number[]) => c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0)
  const contrast = (fg: string, backdrop: number[]) => {
    const g = rgb(token('--glass-bg'))
    const bg = g.c.map((x, i) => g.alpha * x + (1 - g.alpha) * backdrop[i])
    const [a, b] = [lum(rgb(fg).c), lum(bg)].sort((x, y) => y - x)
    return (a + 0.05) / (b + 0.05)
  }
  const glassBlock = css.match(/\n\.glass \{([\s\S]*?)\n\}/)![1]
  const backdrops = { white: [1, 1, 1], day: [0xe9, 0xdc, 0xc8].map((x) => x / 255), night: [0x14, 0x1a, 0x26].map((x) => x / 255) }

  it('keeps glass text at 4.5:1 or more over a white, day or night office', () => {
    const texts = [token('--glass-text'), token('--muted-foreground', glassBlock), token('--status-waiting-fg', glassBlock), token('--status-error-fg', glassBlock)]
    for (const fg of texts) for (const b of Object.values(backdrops)) expect(contrast(fg, b)).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps the waiting pill’s text and dot at 4.5:1 or more on its fill, in the light and the dark theme', () => {
    render(<BotTag id="sales" name="Борлуулагч" status="waiting" onClick={() => {}} />)
    const ink = screen.getByRole('button').className.match(/\[--glass-text:var\((--[\w-]+)\)\]/)![1] // the token the pill really uses
    const root = css.match(/\n:root \{([\s\S]*?)\n\}/)![1]
    const dark = css.match(/\n\.dark \{([\s\S]*?)\n\}/)![1]
    // a theme's value, else the one it inherits from :root
    const themed = (name: string, block: string) => (block.match(new RegExp(`\\s${name}:\\s*(oklch\\([^)]*\\))`)) ?? root.match(new RegExp(`\\s${name}:\\s*(oklch\\([^)]*\\))`)))![1]
    for (const [theme, block] of Object.entries({ light: root, dark })) {
      const [a, b] = [lum(rgb(themed('--status-waiting', block)).c), lum(rgb(themed(ink, block)).c)].sort((x, y) => y - x)
      expect((a + 0.05) / (b + 0.05), theme).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('makes glass solid when the system asks for less transparency', () => {
    const reduced = css.match(/@media \(prefers-reduced-transparency: reduce\) \{([\s\S]*?)\n\}/)![1]
    expect(token('--glass-bg', reduced)).not.toContain('/')
    expect(reduced).toMatch(/--glass-blur:\s*none/)
  })
})
