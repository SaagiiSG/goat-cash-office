import { useEffect, useState } from 'react'
import { mn } from '@/i18n/mn'
import { cn } from '@/lib/utils'
import { joystickVector } from '@/scene/motion/walk'
import { joystick } from '@/scene/walkControls'

const SIZE = 112 // px across the pad
const TRAVEL = 36 // px the thumb travels from the centre at full speed

/**
 * The touch screen's walk stick, placed by `className` (and `bottom` px from the window's bottom, if given). Push to walk;
 * the rest of the office is free to drag and look, at the same time, with another finger.
 */
export function WalkJoystick({ className, bottom }: { className: string; bottom?: number }) {
  const [press, setPress] = useState<{ id: number; cx: number; cy: number } | null>(null)
  const [thumb, setThumb] = useState({ x: 0, y: 0 })
  useEffect(() => {
    if (!press) return
    const move = (e: PointerEvent) => {
      if (e.pointerId !== press.id) return
      const [dx, dy] = [e.clientX - press.cx, e.clientY - press.cy]
      Object.assign(joystick, joystickVector(dx, dy, TRAVEL))
      const k = Math.min(1, TRAVEL / (Math.hypot(dx, dy) || 1))
      setThumb({ x: dx * k, y: dy * k })
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId === press.id) setPress(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      Object.assign(joystick, { x: 0, y: 0 }) // let go, or gone (a panel opened over it): stand still
    }
  }, [press])
  return (
    <div
      role="group"
      aria-label={mn.walk.joystick}
      className={cn('dark glass absolute z-20 grid touch-none place-items-center rounded-full select-none', className)}
      style={{ bottom, width: SIZE, height: SIZE }}
      onPointerDown={(e) => {
        if (press) return
        const r = e.currentTarget.getBoundingClientRect()
        setThumb({ x: 0, y: 0 })
        setPress({ id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 })
      }}
    >
      <span className="size-12 rounded-full bg-foreground/80 shadow-md" style={press ? { transform: `translate(${thumb.x}px, ${thumb.y}px)` } : undefined} aria-hidden />
    </div>
  )
}
