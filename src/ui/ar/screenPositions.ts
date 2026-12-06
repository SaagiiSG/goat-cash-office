import { useSyncExternalStore } from 'react'
import type { DisplayStatus } from '@/scene/bot/HelmetBot'

/** A bot's tag anchor on screen, in CSS pixels from the viewport's top-left. depth: distance from the camera. */
export interface ScreenPoint {
  x: number
  y: number
  onScreen: boolean
  depth: number
}

export const SCREEN_HZ = 30 // the scene writes at most this often
/** A tag's declutter result: 0 on its bot, n > 0 lifted n px clear of a neighbour, DOT shrunk to its status dot, HIDE gone. */
export const DOT = -1
export const HIDE = -2

let points: ReadonlyMap<string, ScreenPoint> = new Map()
let lifts: Readonly<Record<string, number>> = {}
const listeners = new Set<() => void>()

/** Where every bot's tag sits on screen. The scene writes; overlays read without re-rendering the scene. */
export const screenPositions = {
  get: (id: string): ScreenPoint | undefined => points.get(id),
  lift: (id: string): number => lifts[id] ?? 0,
  write(next: ReadonlyMap<string, ScreenPoint>, nextLifts: Readonly<Record<string, number>>) {
    points = next
    lifts = nextLifts
    for (const f of listeners) f()
  },
  subscribe(f: () => void): () => void {
    listeners.add(f)
    return () => void listeners.delete(f)
  },
}

/** A tag's lift; re-renders only when it changes. */
export const useTagLift = (id: string): number => useSyncExternalStore(screenPositions.subscribe, () => screenPositions.lift(id))

// Declutter (spec §9 leaves it to the builder): tags claim screen space by rank, nearest first. A tag that would cover
// a claimed one climbs up to its rank's number of tag heights; urgent ones stay full even if still covered, the rest
// shrink to their status dot (name on hover, and in the roster), or hide when the dot would sit on a name. Far zoom
// crowds tags, so idle ones go first.
export const TAG_H = 24
const GAP = 2
const LIFTS = [8, 8, 8, 2, 1] // per rank: open, waiting, error, working, idle

export const rankOf = (status: DisplayStatus, open: boolean): number =>
  open ? 0 : status === 'waiting' ? 1 : status === 'error' ? 2 : status === 'idle' ? 4 : 3

/** shortcut: an estimate from the character count, not a measured width; measure if tags start to overlap. */
export const tagWidth = (name: string, waiting: boolean): number => 30 + Math.min(144, 6.8 * name.length) + (waiting ? 100 : 0)

export interface TagBox {
  id: string
  /** anchor: the tag's bottom centre */
  x: number
  y: number
  w: number
  rank: number
  depth: number
}

export function declutter(tags: TagBox[]): Record<string, number> {
  const claimed: { l: number; r: number; t: number; b: number }[] = []
  const out: Record<string, number> = {}
  for (const tag of [...tags].sort((a, b) => a.rank - b.rank || a.depth - b.depth)) {
    const box = (lift: number) => ({ l: tag.x - tag.w / 2, r: tag.x + tag.w / 2, t: tag.y - TAG_H - lift, b: tag.y - lift })
    const covers = (lift: number, me = box(lift)) => {
      return claimed.some((c) => me.l < c.r + GAP && c.l < me.r + GAP && me.t < c.b + GAP && c.t < me.b + GAP)
    }
    let step = 0
    while (covers(step * (TAG_H + GAP)) && step < LIFTS[tag.rank]) step++
    const lift = step * (TAG_H + GAP)
    if (tag.rank >= 3 && covers(lift)) {
      out[tag.id] = covers(0, { l: tag.x - 6, r: tag.x + 6, t: tag.y - 12, b: tag.y }) ? HIDE : DOT
      continue
    }
    claimed.push(box(lift))
    out[tag.id] = lift
  }
  return out
}

const EDGE = 12 // px kept between an edge pointer and the screen edge

/**
 * The tether from a bot's tag to the panel's left edge. An anchor that is off screen, or hidden behind the panel,
 * becomes a chevron on the nearest edge of the visible area (the screen less `free`'s insets), pointing toward the bot.
 */
export function tetherPath(
  anchor: { x: number; y: number; onScreen: boolean },
  panel: Pick<DOMRect, 'left' | 'top' | 'bottom'>,
  viewport: { w: number; h: number },
  free: { left: number; top: number; bottom: number } = { left: 0, top: 0, bottom: 0 },
): { d: string; edgePointer: boolean } {
  const [minX, maxX] = [free.left + EDGE, Math.min(viewport.w, panel.left) - EDGE]
  const [minY, maxY] = [free.top + EDGE, viewport.h - free.bottom - EDGE]
  const edgePointer = !anchor.onScreen || anchor.x > maxX
  let [x, y] = [anchor.x, anchor.y]
  let arrow = ''
  if (edgePointer) {
    x = Math.min(Math.max(x, minX), maxX)
    y = Math.min(Math.max(y, minY), maxY)
    // snap to the nearest edge (an anchor behind the camera or the panel can project inside the screen)
    const edges: [number, number, number][] = [[x - minX, -1, 0], [maxX - x, 1, 0], [y - minY, 0, -1], [maxY - y, 0, 1]]
    const [, ux, uy] = edges.reduce((a, b) => (b[0] < a[0] ? b : a))
    if (ux) x = ux < 0 ? minX : maxX
    else y = uy < 0 ? minY : maxY
    const [bx, by] = [x - ux * 8, y - uy * 8]
    arrow = `M ${r(bx - uy * 6)} ${r(by + ux * 6)} L ${r(x)} ${r(y)} L ${r(bx + uy * 6)} ${r(by - ux * 6)} `
  }
  const ey = Math.min(Math.max(y, panel.top + 28), panel.bottom - 28)
  const kx = Math.max(x, panel.left - 40)
  return { d: `${arrow}M ${r(x)} ${r(y)} L ${r(kx)} ${r(y)} L ${r(panel.left)} ${r(ey)}`, edgePointer }
}

const r = (n: number) => Math.round(n * 10) / 10
