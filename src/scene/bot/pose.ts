import type { DisplayStatus } from './HelmetBot'

/** A bot's pose at its own desk. Arms are [left (free hand), right (prop hand)]. */
export interface DeskPose {
  /** The upper body's pitch in radians: + toward the desk, − back into the chair. */
  lean: number
  /** Each arm's swing (rotation.x): 0 hangs down, −π/2 points ahead, −π straight up. */
  arms: [number, number]
  /** Each arm's spread out from the body (|rotation.z|); 0.35 at rest. */
  spread: [number, number]
}

/** The seated pose that shows the status from across the office. t: seconds; reduced motion holds still. */
export function deskPose(status: DisplayStatus, t: number, reducedMotion: boolean): DeskPose {
  const s = reducedMotion ? 0 : t
  if (status === 'working') {
    const tap = Math.sin(s * 14) * 0.12 // the hands take turns on the keys
    return { lean: 0.12, arms: [-1.2 + tap, -1.2 - tap], spread: [0.15, 0.15] }
  }
  if (status === 'idle') return { lean: -0.22 + Math.sin(s * 0.8) * 0.02, arms: [-0.25, -0.25], spread: [0.45, 0.45] }
  // the free hand up beside the helmet, waving; the prop hand down
  if (status === 'waiting') return { lean: 0.04, arms: [-3, -0.2], spread: [0.45 + Math.sin(s * 5) * 0.2, 0.3] }
  // error and stale keep today's signal: the prop hand held up so the job reads
  const swing = Math.sin(s * 2) * 0.15
  return { lean: 0, arms: [swing, -0.75 - swing * 0.4], spread: [0.35, 0.35] }
}
