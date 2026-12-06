import { describe, expect, it } from 'vitest'
import type { BotState, Snapshot, Task } from '@shared/protocol'
import { buildLayout, type Layout, type Rect, type Vec3, type WallSeg } from '@/scene/building/layout'
import { CUT_H, WALL_H, cutHeight, hides, sightPoints, wallHeight } from '@/scene/building/cutaway'
import { capBoxes } from '@/scene/building/Walls'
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

describe('walls that hide another room', () => {
  // The E wing's south window wall (z = 3); the SE wing's desk lies beyond it at z = 10.
  const wall: WallSeg = { a: [8, 3], b: [16, 3], kind: 'outer', windows: true }
  const own: Vec3 = [12, 0, -1]
  const desk: Vec3 = [12, 0.8, 10]
  const low: Vec3 = [12, 3, -30]

  it("a wall between a low camera and a neighbouring room's desk is cut", () => {
    expect(hides(wall, low, desk)).toBe(true)
    expect(cutHeight(wall, low, own)).toBe(WALL_H) // its own room alone would keep it up
    expect(wallHeight(wall, low, own, [desk])).toBe(CUT_H)
  })
  it('a wall behind the room, beside the sight line, or cleared from above stays up', () => {
    expect(hides({ ...wall, a: [8, 14], b: [16, 14] }, low, desk)).toBe(false)
    expect(hides({ ...wall, a: [20, 3], b: [28, 3] }, low, desk)).toBe(false)
    expect(hides(wall, [12, 60, -30], desk)).toBe(false)
    expect(wallHeight(wall, [12, 60, -30], own, [desk])).toBe(WALL_H)
  })

  const l = buildLayout([2, 2, 3, 3, 2].map((n, i) => team(`Баг ${i + 1}`, Array.from({ length: n }, (_, j) => `t${i}-${j}`))))
  const mid = (r: Rect): Vec3 => [(r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2]
  const b = l.bounds
  const [cx, cz] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]
  const points = sightPoints(l)

  it("from behind at the default 38° tilt, the walls in front of the SE and SW wings' tables are cut", () => {
    const d = 40 // the dev page's fitted distance for this office
    const cam: Vec3 = [cx, 0.4 + 0.616 * d, cz - 0.788 * d]
    const e = room(l, 'wing:баг 3')
    const eSouth = e.walls.find((w) => w.a[1] === e.rect.maxZ && w.b[1] === e.rect.maxZ && w.windows)!
    expect(cutHeight(eSouth, cam, mid(e.rect))).toBe(WALL_H) // its own room alone would keep it up
    expect(wallHeight(eSouth, cam, mid(e.rect), points)).toBe(CUT_H)
    const hall = room(l, 'hall')
    const west = hall.walls.find((w) => w.a[0] === hall.rect.minX && w.b[0] === hall.rect.minX)!
    expect(wallHeight(west, cam, mid(hall.rect), points)).toBe(CUT_H)
  })
  it("from the default view, the SW and SE wings' glass walls on the hall stay up", () => {
    const cam: Vec3 = [cx, 0.4 + 0.616 * 40, cz + 0.788 * 40]
    for (const id of ['wing:баг 4', 'wing:баг 5']) {
      const r = room(l, id)
      for (const w of r.walls.filter((x) => x.kind === 'glass')) expect(wallHeight(w, cam, mid(r.rect), points)).toBe(WALL_H)
    }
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

describe('wall caps', () => {
  it('stand above the wall top so their top faces are never coplanar', () => {
    const { cap, doorCap } = capBoxes([[0, 3]], [3, 4], 0.23, 'trim')
    expect(cap[0].y1).toBeGreaterThanOrEqual(0.005)
    expect(doorCap!.y1).toBeGreaterThanOrEqual(WALL_H + 0.005)
  })
})
