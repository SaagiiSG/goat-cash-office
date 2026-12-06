import { useEffect, useRef, type RefObject } from 'react'
import type { Insets } from '@/scene/CameraRig'
import { screenPositions, tetherPath } from './screenPositions'

/** The thin line from the open bot's tag to its panel (desktop), redrawn each time the scene writes positions; no React renders. */
export function TetherLine({ bot, panel, free }: { bot: string; panel: RefObject<HTMLElement | null>; free: Insets }) {
  const path = useRef<SVGPathElement>(null)
  const pin = useRef<SVGCircleElement>(null)
  useEffect(() => {
    const draw = () => {
      const [p, c, a, rect] = [path.current, pin.current, screenPositions.get(bot), panel.current?.getBoundingClientRect()]
      if (!p || !c) return
      const t = a && rect ? tetherPath(a, rect, { w: window.innerWidth, h: window.innerHeight }, free) : undefined
      p.setAttribute('d', t?.d ?? '')
      c.setAttribute('r', t && !t.edgePointer ? '3' : '0')
      if (a) {
        c.setAttribute('cx', String(a.x))
        c.setAttribute('cy', String(a.y))
      }
    }
    draw()
    return screenPositions.subscribe(draw)
  }, [bot, panel, free])
  return (
    <svg aria-hidden className="pointer-events-none fixed inset-0 z-[5] size-full [filter:drop-shadow(0_0_1.5px_oklch(0_0_0/0.7))]">
      <path ref={path} fill="none" stroke="var(--glass-line)" strokeWidth={1.25} strokeLinecap="round" strokeLinejoin="round" />
      <circle ref={pin} r={0} fill="var(--glass-line)" />
    </svg>
  )
}
