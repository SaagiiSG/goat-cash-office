import { describe, expect, it } from 'vitest'
import type { BotState, Snapshot, Task } from '@shared/protocol'
import { buildLayout, type Layout, type WallSeg } from '@/scene/building/layout'
import { CUT_H, WALL_H, cutHeight } from '@/scene/building/cutaway'
import { screenLines } from '@/scene/building/screens'
import type { Meeting } from '@/scene/motion/placement'
import { mn } from '@/i18n/mn'

const NOW = 1_000_000
const bot = (id: string, name: string, team: string, over: Partial<BotState> = {}): BotState => ({ id, name, team, builtIn: false, status: 'idle', updatedAt: NOW, arrived: true, ...over })
const task = (id: string, owner: string, title: string, over: Partial<Task> = {}): Task => ({ id, bot: owner, title, status: 'active', startedAt: NOW, updatedAt: NOW, ...over })
const snap = (bots: BotState[], tasks: Task[] = []): Snapshot => ({ version: 't', bots, tasks, messages: [], feed: [], card: {}, tier: 'T1', onboarding: 'done' })
const team = (name: string, botIds: string[]) => ({ key: name.trim().toLowerCase(), name, botIds })
const room = (l: Layout, id: string) => l.rooms.find((r) => r.id === id)!

describe('cutHeight', () => {
  // A wing north of the hall: its glass wall faces the hall (z = -5), its window wall is at z = -12.
  const center: [number, number, number] = [0, 0, -8.5]
  const glass: WallSeg = { a: [-3.5, -5], b: [3.5, -5], kind: 'glass', windows: false }
  const back: WallSeg = { a: [-3.5, -12], b: [3.5, -12], kind: 'outer', windows: true }
  const side: WallSeg = { a: [-3.5, -12], b: [-3.5, -5], kind: 'outer', windows: true }
  const front: [number, number, number] = [0, 14, 22]

  it('cuts a wall low when it stands between the camera and the room', () => {
    expect(cutHeight(glass, front, center)).toBe(CUT_H)
    expect(CUT_H).toBe(0.6)
  })
  it('keeps walls full height when the room is in front of them', () => {
    expect(cutHeight(back, front, center)).toBe(WALL_H)
    expect(cutHeight(side, front, center)).toBe(WALL_H)
    expect(WALL_H).toBe(2.8)
  })
  it('follows the camera round the building', () => {
    const behind: [number, number, number] = [0, 14, -30]
    expect(cutHeight(glass, behind, center)).toBe(WALL_H)
    expect(cutHeight(back, behind, center)).toBe(CUT_H)
    expect(cutHeight(side, [-20, 14, -8], center)).toBe(CUT_H)
  })
})

describe('screenLines', () => {
  const bots = [
    bot('creative', 'Креатив', 'Зар', { status: 'working', taskId: 't1' }),
    bot('analyst', 'Шинжээч', 'Зар'),
    bot('researcher', 'Судлаач', 'Зах зээл', { status: 'working', taskId: 't2' }),
  ]
  const tasks = [task('t1', 'creative', 'Hook бичих', { step: '2/4' }), task('t2', 'researcher', 'Avatar судалгаа', { with: ['creative'] })]
  const layout = buildLayout([team('Зар', ['creative', 'analyst']), team('Зах зээл', ['researcher'])])

  it('a wing shows one line per bot: name · task · step, or its status', () => {
    expect(screenLines(room(layout, 'wing:зар'), snap(bots, tasks), [])).toEqual(['Креатив · Hook бичих · 2/4', `Шинжээч · ${mn.status.idle}`])
  })
  it('an empty meeting room is free', () => {
    expect(screenLines(room(layout, 'meeting'), snap(bots, tasks), [])).toEqual([mn.building.free])
    expect(mn.building.free).toBe('Чөлөөтэй')
  })
  it('a meeting shows its task and who is in it', () => {
    const meetings: Meeting[] = [{ key: 't2', roomId: 'meeting', botIds: ['researcher', 'creative'], kind: 'with' }]
    const lines = screenLines(room(layout, 'meeting'), snap(bots, tasks), meetings)
    expect(lines[0]).toBe('Avatar судалгаа')
    expect(lines.join('\n')).toContain('Судлаач')
    expect(lines.join('\n')).toContain('Креатив')
  })
})
