import { useEffect, useState } from 'react'

export const FADE_MS = 150 // each half of the fade when the building is rebuilt

/**
 * The building on screen: a new layout fades in through the sky colour (out FADE_MS, swap, in FADE_MS), or cuts in with
 * reduced motion. `fading` is true while the overlay should cover the scene.
 */
export function useFadedLayout<L>(next: L, reducedMotion: boolean): { layout: L; fading: boolean } {
  const [shown, setShown] = useState(next)
  const [fading, setFading] = useState(false)
  useEffect(() => {
    // both early ways out clear the overlay, so a fade cut short (say, reduced motion turned on mid-fade) can't stick
    if (next === shown || reducedMotion) {
      setShown(next)
      setFading(false)
      return
    }
    setFading(true)
    const t = window.setTimeout(() => {
      setShown(next)
      setFading(false)
    }, FADE_MS)
    return () => window.clearTimeout(t)
  }, [next, shown, reducedMotion])
  return { layout: shown, fading }
}
