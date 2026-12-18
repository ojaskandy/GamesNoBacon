import type { Landmark, TrackingFrame } from './tracking'

export type DeliveredFrame = TrackingFrame & { capturedAt: number }

const MAX_CAPTURE_AGE_MS = 500

/** Keep the capture timestamp for latency measurement and MediaPipe. Gesture
 * continuity is measured between delivered observations on the render clock.
 * A stalled or invalid result is a loss event, never a delayed input. */
export class FrameClock {
  private lastCapture = -Infinity
  private late = 0
  private slow = 0
  private fast = 0
  private reduced = false
  private renderHold = 0

  deliver(frame: TrackingFrame, now: number): DeliveredFrame {
    const capturedAt = frame.time
    const age = now - capturedAt
    const valid = Number.isFinite(age) && age >= 0 && capturedAt > this.lastCapture
    if (valid) {
      this.lastCapture = capturedAt
      // At 10 Hz two results over 100 ms can drop the next exposure and
      // exhaust the 285 ms input budget. Reduce capture load before capping
      // rendering. Require sustained headroom before restoring full size.
      this.late = age > 100 ? this.late + 1 : 0
      this.fast = age < 70 ? this.fast + 1 : 0
      if (this.late >= 2) this.reduced = true
      if (this.fast >= 24) this.reduced = false
      this.slow = age > 150 ? this.slow + 1 : 0
      if (this.slow >= 2) {
        this.renderHold=8
      } else if (this.renderHold>0) {
        if(age<120)this.renderHold--
        else this.renderHold=8
      }
    }
    if (!valid || age > MAX_CAPTURE_AGE_MS) return { time: now, capturedAt, poses: [], hands: [] }
    return { ...frame, time: now, capturedAt }
  }

  get underLoad() { return this.reduced }

  // Recover responsive rendering first. Keep the worker and pixel budget
  // reduced until the stricter full-resolution recovery test passes.
  get limitRendering(){return this.renderHold>0}

  bitmapOptions(width: number, height: number): ImageBitmapOptions {
    if (!this.reduced || width <= 640 || height <= 0) return {}
    return { resizeWidth: 640, resizeHeight: Math.round(height * 640 / width), resizeQuality: 'low' }
  }
}

/** The pose model always runs. Save the second model pass for a potential
 * gesture, plus periodic checks while both hands are down or occluded. */
export class HandCadence {
  private last = -Infinity

  shouldRun(poses: Landmark[][], time: number): boolean {
    if (!poses.length) return false
    const active = poses.some(points => {
      const nose = points[0], left = points[11], right = points[12]
      if (!nose || !left || !right) return false
      const shoulders = (left.y + right.y) / 2
      const threshold = shoulders + (shoulders - nose.y) * 1.5
      return [15, 16].some(i => {
        const wrist = points[i]
        return wrist && (wrist.visibility ?? 1) >= .36 && wrist.y <= threshold
      })
    })
    if (!active && time - this.last < 380) return false
    this.last = time
    return true
  }
}
