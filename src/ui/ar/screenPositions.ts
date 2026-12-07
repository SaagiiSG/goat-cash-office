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
/**
 * A tag's place from declutter, as one number so a tag re-renders only when it changes: n ≥ 0 its pill, lifted n px
 * clear of a neighbour; n < 0 just its status dot, lifted -1 - n px. The mapping is its own inverse: dotLift(lift) is
 * the place of a dot lifted that far.
 */
export const dotLift = (place: number): number => -1 - place

let points: ReadonlyMap<string, ScreenPoint> = new Map()
let places: Readonly<Record<string, number>> = {}
let shifts: Readonly<Record<string, number>> = {}
const listeners = new Set<() => void>()

/** Where every bot's tag sits on screen. The scene writes; overlays read without re-rendering the scene. */
export const screenPositions = {
  get: (id: string): ScreenPoint | undefined => points.get(id),
  place: (id: string): number => places[id] ?? 0,
  /** px a tag slides sideways to stay on screen (its stem stays on its bot); 0 for most. */
  shift: (id: string): number => shifts[id] ?? 0,
  write(next: ReadonlyMap<string, ScreenPoint>, nextPlaces: Readonly<Record<string, number>>, nextShifts: Readonly<Record<string, number>> = {}) {
    points = next
    places = nextPlaces
    shifts = nextShifts
    for (const f of listeners) f()
  },
  subscribe(f: () => void): () => void {
    listeners.add(f)
    return () => void listeners.delete(f)
  },
}

/** A tag's place (see dotLift); re-renders only when it changes. */
export const useTagPlace = (id: string): number => useSyncExternalStore(screenPositions.subscribe, () => screenPositions.place(id))
/** A tag's sideways slide; re-renders only when it changes. */
export const useTagShift = (id: string): number => useSyncExternalStore(screenPositions.subscribe, () => screenPositions.shift(id))

// Declutter (spec §9 leaves it to the builder): tags claim screen space by rank, nearest first. A tag that would cover
// a claimed one climbs up to its rank's number of tag heights; urgent ones stay full even if still covered, the rest
// shrink to their status dot (name on hover, and in the roster), which climbs over any name it would cover; dots may
// share space with each other. Every bot keeps a tag; far zoom crowds them, so idle names go first.
export const TAG_H = 24
const DOT_SIZE = 18 // the dot-only pill: an 8 px dot, 4 px padding, 1 px border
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

export type Box = { l: number; r: number; t: number; b: number }

export const LABEL_H = 22 // a room label: 16 px line, 2 px padding top and bottom, 1 px border
/** shortcut: an estimate from the character count, like tagWidth; measure if tags start to cover labels. */
export const labelWidth = (text: string, phone: boolean): number => Math.min(phone ? 128 : 240, phone ? 12 + 6.7 * text.length : 16 + 7.4 * text.length)

const EDGE_GAP = 6 // px a tag keeps from the screen's sides
/** The screen's left and right, in the tags' x. */
export type Span = { l: number; r: number }

/** Where a tag at this place sits on screen. Given the screen's span, a tag that would cross a side slides in; its stem stays on its bot. */
export function placedBox(tag: Pick<TagBox, 'x' | 'y' | 'w'>, place: number, span?: Span): Box {
  const [w, h, lift] = place < 0 ? [DOT_SIZE, DOT_SIZE, dotLift(place)] : [tag.w, TAG_H, place]
  const x = span ? Math.min(Math.max(tag.x, span.l + EDGE_GAP + w / 2), span.r - EDGE_GAP - w / 2) : tag.x
  return { l: x - w / 2, r: x + w / 2, t: tag.y - h - lift, b: tag.y - lift }
}

/** fixed: the room labels' boxes (spec §9: a label above each room). They never move, so tags claim around them. span: see placedBox. */
export function declutter(tags: TagBox[], fixed: Box[] = [], span?: Span): Record<string, number> {
  const claimed: (Box & { dot: boolean })[] = fixed.map((b) => ({ ...b, dot: false }))
  const out: Record<string, number> = {}
  const hit = (me: Box, dot = false) => claimed.find((c) => !(dot && c.dot) && me.l < c.r + GAP && c.l < me.r + GAP && me.t < c.b + GAP && c.t < me.b + GAP)
  for (const tag of [...tags].sort((a, b) => a.rank - b.rank || a.depth - b.depth)) {
    let step = 0
    while (hit(placedBox(tag, step * (TAG_H + GAP), span)) && step < LIFTS[tag.rank]) step++
    let place = step * (TAG_H + GAP)
    if (tag.rank >= 3 && hit(placedBox(tag, place, span))) {
      // the dot climbs just over each tag it would cover, so it never sits on a name
      place = dotLift(0)
      for (let c = hit(placedBox(tag, place, span), true); c; c = hit(placedBox(tag, place, span), true)) place = dotLift(tag.y - c.t + GAP)
    }
    claimed.push({ ...placedBox(tag, place, span), dot: place < 0 })
    out[tag.id] = place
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
