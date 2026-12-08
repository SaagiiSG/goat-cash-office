import { useEffect, useRef, type RefObject } from 'react'
import type { Vec3 } from './building/layout'
import { WALK_SPEED } from './motion/walk'

/** The walker's controls: keys, drag to look, the phone joystick's vector, and the head bob. Yaw and pitch as in motion/walk. */
export const EYE = 1.5 // m: over the chibi bots' helmets
export const PITCH_MAX = (60 * Math.PI) / 180
const DRAG_PX = 5 // a press that moves less is a click or a tap
const LOOK_PER_PX = 0.004 // rad: a swipe across a phone turns about 90°
const BOB = { amp: 0.02, step: 0.7 } // m: up and down once a step, full height at walking speed

/** Where the walker's eye is and where it looks; handed back to the orbit camera when walking ends. */
export interface WalkEye {
  pos: Vec3
  yaw: number
  pitch: number
}

/** The phone joystick's vector (x right, y forward, in the unit disc), written by WalkJoystick, read every frame. */
export const joystick = { x: 0, y: 0 }

/** The eye's height above EYE after walking `distance` m at `speed` m/s; none while standing or with reduced motion. */
export function bob(distance: number, speed: number, reducedMotion: boolean): number {
  if (reducedMotion || speed <= 0) return 0
  return BOB.amp * Math.min(1, speed / WALK_SPEED) * Math.sin((distance / BOB.step) * 2 * Math.PI)
}

const KEYS: Record<string, 'fwd' | 'back' | 'left' | 'right'> = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' }
const typing = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')

/** W/A/S/D and the arrows (by key position, so any keyboard layout), Shift to walk fast; never while typing in a text box. */
export function useWalkKeys(): RefObject<{ fwd: boolean; back: boolean; left: boolean; right: boolean; fast: boolean }> {
  const keys = useRef({ fwd: false, back: false, left: false, right: false, fast: false })
  useEffect(() => {
    const held = new Set<string>()
    const sync = () => {
      const k = keys.current
      k.fwd = k.back = k.left = k.right = false
      for (const code of held) if (KEYS[code]) k[KEYS[code]] = true
      k.fast = held.has('ShiftLeft') || held.has('ShiftRight')
    }
    const down = (e: KeyboardEvent) => {
      // macOS sends no keyup for a key let go while ⌘ is down (W, then ⌘K): let go of everything on any ⌘ press
      if (e.metaKey) return letGo()
      if (e.defaultPrevented || typing(e.target) || e.ctrlKey || e.altKey) return // a dialog or menu used it (as shortcuts.ts)
      held.add(e.code)
      sync()
    }
    const up = (e: KeyboardEvent) => {
      held.delete(e.code) // even in a text box: the key may have gone down before the box took focus
      sync()
    }
    const letGo = () => {
      held.clear()
      sync()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', letGo)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', letGo)
      letGo()
    }
  }, [])
  return keys
}

/**
 * Drag on `el` to look: the world follows the pointer (yaw free, pitch within ±PITCH_MAX). A press that moves under DRAG_PX
 * stays a click, so bots can still be tapped; a longer drag swallows the click that ends it. One pointer at a time, so a
 * second finger on the joystick never turns the view. No pointer lock.
 */
export function useLookDrag(el: HTMLElement | null | undefined, look: RefObject<{ yaw: number; pitch: number }>) {
  useEffect(() => {
    if (!el) return
    let id: number | null = null
    let [x, y, x0, y0] = [0, 0, 0, 0]
    let dragged = false
    let swallow = false
    const down = (e: PointerEvent) => {
      swallow = false
      if (id !== null || (e.pointerType === 'mouse' && e.button !== 0)) return
      ;[id, x, y, x0, y0, dragged] = [e.pointerId, e.clientX, e.clientY, e.clientX, e.clientY, false]
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id || (!dragged && Math.hypot(e.clientX - x0, e.clientY - y0) < DRAG_PX)) return
      dragged = true
      const l = look.current
      l.yaw += (e.clientX - x) * LOOK_PER_PX
      l.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, l.pitch + (e.clientY - y) * LOOK_PER_PX))
      ;[x, y] = [e.clientX, e.clientY]
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      id = null
      swallow = dragged
    }
    // capture on R3F's own element: runs before its click handler, which would open the bot under the pointer
    const click = (e: MouseEvent) => {
      if (swallow) e.stopImmediatePropagation()
      swallow = false
    }
    const { touchAction, userSelect } = el.style
    Object.assign(el.style, { touchAction: 'none', userSelect: 'none' }) // a drag looks: no scrolling, no text selected on the way
    el.addEventListener('pointerdown', down)
    el.addEventListener('click', click, true)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      Object.assign(el.style, { touchAction, userSelect })
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('click', click, true)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [el, look])
}
