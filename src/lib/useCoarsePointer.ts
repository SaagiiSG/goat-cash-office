import { useEffect, useState } from 'react'

// any touch screen, also one wide enough for the desktop layout (a tablet, a phone turned sideways)
const QUERY = '(any-pointer: coarse)'

export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(() => typeof matchMedia === 'function' && matchMedia(QUERY).matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const m = matchMedia(QUERY)
    const on = () => setCoarse(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return coarse
}
