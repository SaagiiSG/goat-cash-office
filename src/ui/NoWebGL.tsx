import { MonitorOff } from 'lucide-react'
import { mn } from '@/i18n/mn'

/** Calm stand-in when the device can't draw the 3D office; every panel still works on top of it. */
export function NoWebGL() {
  return (
    <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_30%,oklch(0.93_0.03_80),oklch(0.82_0.05_65))] dark:bg-[radial-gradient(120%_90%_at_50%_30%,oklch(0.28_0.02_60),oklch(0.16_0.012_60))]">
      <p role="status" className="dark glass absolute top-20 left-1/2 flex max-w-[min(440px,90vw)] -translate-x-1/2 items-start gap-2 rounded-xl px-4 py-3 text-sm">
        <MonitorOff className="mt-0.5 size-4 shrink-0" aria-hidden />
        {mn.noWebGL}
      </p>
    </div>
  )
}
