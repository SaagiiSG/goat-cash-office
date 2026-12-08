import { describe, expect, it } from 'vitest'
import type { BotState, Snapshot, Task } from '@shared/protocol'
import { buildLayout, type Layout, type Rect, type Vec3, type WallSeg } from '@/scene/building/layout'
import { CUT_H, WALL_H, cutHeight, hides, sightPoints, wallHeight } from '@/scene/building/cutaway'
import { capBoxes, wallBoxes, type Box } from '@/scene/building/Walls'
import { screenLines } from '@/scene/building/screens'
import type { Meeting } from '@/scene/motion/placement'
import { mn } from '@/i18n/mn'

const NOW = 1_000_000
const bot = (id: string, name: string, team: string, over: Partial<BotState> = {}): BotState => ({ id, name, team, builtIn: false, status: 'idle', updatedAt: NOW, arrived: true, reported: true, ...over })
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

describe('walls while walking', () => {
  it('stand whole at eye height: the dollhouse cut would leave the walker facing the empty outside', () => {
    const l = buildLayout([team('Стратеги', ['lead', 'coach']), team('Зах зээл', ['researcher', 'offer']), team('Зар', ['creative', 'media', 'analyst']), team('Борлуулалт', ['sales'])])
    const entrance = room(l, 'entrance')
    const east = entrance.walls.find((w) => w.a[0] === entrance.rect.maxX && w.b[0] === entrance.rect.maxX)!
    const eye: Vec3 = [entrance.rect.maxX - 0.4, 1.5, 7.5] // 0.4 m from it, looking at it
    const center: Vec3 = [(entrance.rect.minX + entrance.rect.maxX) / 2, 0, (entrance.rect.minZ + entrance.rect.maxZ) / 2]
    expect(wallHeight(east, eye, center, sightPoints(l))).toBe(CUT_H) // the overview's rule
    expect(wallHeight(east, eye, center, sightPoints(l), true)).toBe(WALL_H)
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

describe('wall boxes', () => {
  type Range = [number, number]
  const ext = (b: Box): Range[] => [[b.s0, b.s1], [b.y0, b.y1], [-b.t / 2, b.t / 2]] // s, y, z
  const inside = (b: Box, p: number[]) => ext(b).every(([lo, hi], k) => p[k] > lo + 1e-9 && p[k] < hi - 1e-9)
  /** Every pair of differently-made boxes whose faces share a plane, a direction and some area that a ray could still reach. */
  function shared(boxes: Box[]) {
    const hits: string[] = []
    // the two ends of the wall meet the next wall in the corner, which hides them
    const [lo, hi] = [Math.min(...boxes.map((b) => b.s0)), Math.max(...boxes.map((b) => b.s1))]
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]]
        if (a.m === b.m) continue
        const [ea, eb] = [ext(a), ext(b)]
        for (let ax = 0; ax < 3; ax++)
          for (const side of [0, 1]) {
            if (Math.abs(ea[ax][side] - eb[ax][side]) > 1e-6 || (ax === 0 && (Math.abs(ea[0][side] - lo) < 1e-6 || Math.abs(ea[0][side] - hi) < 1e-6)) || (ax === 1 && !side && ea[1][0] === 0)) continue // wall ends sit in the corner, floor faces face the floor
            const ov = [0, 1, 2].map((k): Range => [Math.max(ea[k][0], eb[k][0]), Math.min(ea[k][1], eb[k][1])])
            const area = [0, 1, 2].filter((k) => k !== ax).reduce((p, k) => p * Math.max(0, ov[k][1] - ov[k][0]), 1)
            if (area < 1e-4) continue
            // a face buried inside a third box cannot flicker: look 1 mm out from a few points of the overlap
            const exposed = [0.1, 0.5, 0.9].some((f) =>
              [0.1, 0.5, 0.9].some((g) => {
                const p = ov.map(([x0, x1], k) => x0 + (x1 - x0) * (k === ((ax + 1) % 3) ? f : g))
                p[ax] = ea[ax][side] + (side ? 1e-3 : -1e-3)
                return !boxes.some((o) => inside(o, p))
              }),
            )
            if (exposed) hits.push(`${a.m} y${a.y0.toFixed(2)}-${a.y1.toFixed(2)} / ${b.m} y${b.y0.toFixed(2)}-${b.y1.toFixed(2)} share the ${'syz'[ax]}${side ? '+' : '-'} face at ${ea[ax][side].toFixed(2)}`)
          }
      }
    return hits
  }
  const door = { center: [4, 0] as [number, number], width: 1.2 }
  const walls: [string, WallSeg][] = [
    ['solid, windows, door', { a: [0, 0], b: [8, 0], kind: 'outer', windows: true, door }],
    ['solid, windows, no door', { a: [0, 0], b: [8, 0], kind: 'outer', windows: true }],
    ['glass, door', { a: [0, 0], b: [8, 0], kind: 'glass', windows: false, door }],
  ]
  for (const hi of [true, false])
    for (const [name, w] of walls)
      it(`no wall has two materials sharing a face (${name}, hi=${hi})`, () => {
        const boxes = wallBoxes(w, [], hi)
        const dc = w.door ? w.door.center[0] : 0
        const gaps: [number, number][] = w.door ? [[-0.1, dc - 0.6], [dc + 0.6, 8.1]] : [[-0.1, 8.1]]
        const { cap, doorCap } = capBoxes(gaps, w.door && [dc - 0.6, dc + 0.6], 0.23, w.kind === 'glass' ? 'frame' : 'trim')
        const lifted = [...cap.map((c) => ({ ...c, y0: c.y0 + WALL_H, y1: c.y1 + WALL_H })), ...(doorCap ? [doorCap] : [])]
        expect(shared([...boxes, ...lifted])).toEqual([])
      })
})
