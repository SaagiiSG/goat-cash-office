import { act, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { moveFromInput } from '@/scene/motion/walk'
import { bob, joystick, PITCH_MAX, useLookDrag, useWalkKeys } from '@/scene/walkControls'
import { WalkJoystick } from '@/ui/WalkJoystick'

describe('useWalkKeys', () => {
  afterEach(() => document.body.replaceChildren())
  const still = (keys: Parameters<typeof moveFromInput>[0]) => {
    const v = moveFromInput(keys, 0)
    return Math.hypot(v.x, v.z) === 0
  }

  it('W and the arrows walk by key position, so a Mongolian layout works too; Shift walks fast; letting go stops', () => {
    const { result } = renderHook(() => useWalkKeys())
    fireEvent.keyDown(window, { code: 'KeyW', key: 'у' })
    expect(moveFromInput(result.current.current, 0).z).toBeLessThan(0) // yaw 0 looks toward -z
    fireEvent.keyDown(window, { code: 'ShiftLeft', key: 'Shift' })
    expect(result.current.current.fast).toBe(true)
    fireEvent.keyDown(window, { code: 'ArrowUp', key: 'ArrowUp' })
    fireEvent.keyUp(window, { code: 'KeyW', key: 'у' })
    expect(result.current.current.fwd).toBe(true) // the arrow still holds it
    fireEvent.keyUp(window, { code: 'ArrowUp', key: 'ArrowUp' })
    fireEvent.keyDown(window, { code: 'KeyD', key: 'в' })
    expect(moveFromInput(result.current.current, 0).x).toBeGreaterThan(0)
    fireEvent.keyUp(window, { code: 'KeyD', key: 'в' })
    expect(still(result.current.current)).toBe(true)
  })

  it('keys typed into a focused text box, input or editable text never move the walker', () => {
    const { result } = renderHook(() => useWalkKeys())
    const box = document.createElement('textarea')
    const input = document.createElement('input')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', '')
    editable.append(document.createElement('span'))
    document.body.append(box, input, editable)
    for (const el of [box, input, editable.firstElementChild!]) {
      fireEvent.keyDown(el, { code: 'KeyW', key: 'w' })
      fireEvent.keyDown(el, { code: 'ArrowLeft', key: 'ArrowLeft' })
      expect(still(result.current.current)).toBe(true)
    }
  })

  it('lets go of every key on any ⌘ press, even one a shortcut already handled (macOS sends no keyup for keys let go under ⌘)', () => {
    const { result } = renderHook(() => useWalkKeys())
    fireEvent.keyDown(window, { code: 'KeyW', key: 'w' })
    expect(still(result.current.current)).toBe(false)
    const cmdK = new KeyboardEvent('keydown', { code: 'KeyK', key: 'k', metaKey: true, cancelable: true, bubbles: true })
    cmdK.preventDefault() // what the ⌘K shortcut does before this listener runs
    window.dispatchEvent(cmdK)
    expect(still(result.current.current)).toBe(true)
  })

  it('takes no key that a dialog or menu already handled', () => {
    const { result } = renderHook(() => useWalkKeys())
    const handled = new KeyboardEvent('keydown', { code: 'ArrowDown', key: 'ArrowDown', cancelable: true, bubbles: true })
    handled.preventDefault()
    window.dispatchEvent(handled)
    expect(still(result.current.current)).toBe(true)
  })

  it('ignores shortcuts held with ⌘ or Ctrl, and lets go of every key when the window loses focus', () => {
    const { result } = renderHook(() => useWalkKeys())
    fireEvent.keyDown(window, { code: 'KeyS', key: 's', metaKey: true })
    expect(still(result.current.current)).toBe(true)
    fireEvent.keyDown(window, { code: 'KeyS', key: 's' })
    expect(still(result.current.current)).toBe(false)
    fireEvent.blur(window)
    expect(still(result.current.current)).toBe(true)
  })
})

describe('useLookDrag', () => {
  /** The canvas wrapper R3F listens on, with a click listener standing in for R3F's (it opens a bot's panel). */
  function setup() {
    const el = document.createElement('div')
    const canvas = document.createElement('canvas')
    el.append(canvas)
    document.body.append(el)
    let clicks = 0
    el.addEventListener('click', () => clicks++)
    const look = { current: { yaw: 0, pitch: 0 } }
    renderHook(() => useLookDrag(el, look))
    const press = (id: number, from: [number, number], to: [number, number], type = 'mouse') => {
      fireEvent.pointerDown(canvas, { pointerId: id, clientX: from[0], clientY: from[1], button: 0, pointerType: type })
      fireEvent.pointerMove(window, { pointerId: id, clientX: to[0], clientY: to[1], pointerType: type })
      fireEvent.pointerUp(window, { pointerId: id, clientX: to[0], clientY: to[1], pointerType: type })
      fireEvent.click(canvas, { clientX: to[0], clientY: to[1] })
    }
    return { el, canvas, look, press, clicks: () => clicks }
  }
  afterEach(() => document.body.replaceChildren())

  it('a press that moves under 5 px is a click: the view stays put and the click reaches the bot', () => {
    const s = setup()
    s.press(1, [100, 100], [103, 102])
    expect(s.look.current).toEqual({ yaw: 0, pitch: 0 })
    expect(s.clicks()).toBe(1)
  })

  it('a drag turns the view the way the world is dragged and swallows the click that ends it; the next click goes through', () => {
    const s = setup()
    s.press(1, [100, 100], [180, 100])
    expect(s.look.current.yaw).toBeGreaterThan(0) // dragged right: the world follows, the view turns left
    expect(s.clicks()).toBe(0)
    s.press(1, [100, 100], [100, 100])
    expect(s.clicks()).toBe(1)
  })

  it('turns freely but holds the pitch within about ±60°', () => {
    const s = setup()
    s.press(1, [0, 0], [5000, 0])
    expect(s.look.current.yaw).toBeGreaterThan(2 * Math.PI)
    s.press(1, [0, 0], [0, 5000])
    expect(s.look.current.pitch).toBeCloseTo(PITCH_MAX)
    s.press(1, [0, 5000], [0, -5000])
    expect(s.look.current.pitch).toBeCloseTo(-PITCH_MAX)
    expect(PITCH_MAX).toBeCloseTo((60 * Math.PI) / 180)
  })

  it('follows only the finger that started on the canvas, so the joystick thumb never turns the view', () => {
    const s = setup()
    fireEvent.pointerDown(s.canvas, { pointerId: 1, clientX: 100, clientY: 100, pointerType: 'touch' })
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 400, clientY: 100, pointerType: 'touch' }) // the joystick's thumb
    expect(s.look.current.yaw).toBe(0)
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 60, clientY: 100, pointerType: 'touch' })
    expect(s.look.current.yaw).toBeLessThan(0)
  })

  it('a drag on the canvas never scrolls the page or selects text while walking', () => {
    const s = setup()
    expect(s.el.style.touchAction).toBe('none')
    expect(s.el.style.userSelect).toBe('none')
  })
})

describe('bob', () => {
  it('bobs a little while walking and settles when standing; never with reduced motion', () => {
    const along = Array.from({ length: 40 }, (_, i) => bob(i * 0.05, 1.6, false))
    expect(Math.max(...along) - Math.min(...along)).toBeGreaterThan(0.02)
    expect(Math.max(...along.map(Math.abs))).toBeLessThan(0.05)
    expect(bob(0.3, 0, false)).toBe(0)
    for (let d = 0; d < 2; d += 0.07) expect(bob(d, 1.6, true)).toBe(0)
  })
})

describe('WalkJoystick', () => {
  afterEach(() => Object.assign(joystick, { x: 0, y: 0 }))

  it('pushing the thumb up walks forward, and letting go or unmounting stops', () => {
    const { getByRole, unmount } = render(<WalkJoystick bottom={400} />)
    const pad = getByRole('group', { name: 'Алхах жолоо' })
    fireEvent.pointerDown(pad, { pointerId: 7, clientX: 0, clientY: 0, pointerType: 'touch' })
    fireEvent.pointerMove(window, { pointerId: 7, clientX: 0, clientY: -200, pointerType: 'touch' })
    expect(joystick.y).toBeCloseTo(1)
    expect(joystick.x).toBeCloseTo(0)
    fireEvent.pointerUp(window, { pointerId: 7, pointerType: 'touch' })
    expect(joystick).toEqual({ x: 0, y: 0 })
    fireEvent.pointerDown(pad, { pointerId: 8, clientX: 0, clientY: 0, pointerType: 'touch' })
    fireEvent.pointerMove(window, { pointerId: 8, clientX: 200, clientY: 0, pointerType: 'touch' })
    expect(joystick.x).toBeCloseTo(1)
    act(() => unmount())
    expect(joystick).toEqual({ x: 0, y: 0 })
  })

  it('ignores other fingers, such as the one looking around', () => {
    const { getByRole } = render(<WalkJoystick bottom={400} />)
    fireEvent.pointerDown(getByRole('group', { name: 'Алхах жолоо' }), { pointerId: 1, clientX: 0, clientY: 0, pointerType: 'touch' })
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 0, clientY: -200, pointerType: 'touch' })
    expect(joystick).toEqual({ x: 0, y: 0 })
  })
})
