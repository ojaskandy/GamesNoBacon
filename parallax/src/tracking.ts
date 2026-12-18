/** All raw coordinates are normalized in camera space. Times are performance.now() ms. */
export type Landmark = { x: number; y: number; z?: number; visibility?: number }
export type TrackingFrame = {
  time: number
  capturedAt?: number
  /** Pixel dimensions of the bitmap consumed by both landmark models. */
  sourceWidth?: number
  sourceHeight?: number
  worlds?: Landmark[][]
  poses: Landmark[][]
  hands: Landmark[][]
}
export type FingerCurls = [number, number, number, number, number]
export type ProjectedHand = {
  x: number
  y: number
  pinch: boolean
  /** True only for an unambiguous palm with a visible thumb and index gap. */
  open?: boolean
  /** Mirrored screen radians. Clockwise from up, positive to the right. */
  roll?: number
  /** Positive when the near-facing palm plane turns toward screen right. */
  yaw?: number
  /** Positive when the fingers tilt toward the webcam. */
  pitch?: number
  /** Thumb to pinky, 0 straight to 1 closed. */
  curls?: FingerCurls
  /** Finger angles in the palm plane, positive towards the thumb. */
  spread?: [number, number, number, number, number]
  /** Wrist relative to its own shoulder, in shoulder widths. Local avatar only. */
  reach?: { lateral: number; lift: number; forward?: number }
  /** Offset of the elbow from its shoulder. Both axes are bounded to ±1. */
  elbow?: { lateral: number; lift: number }
}
export type TrackingState = {
  status: 'calibrating' | 'locked' | 'lost' | 'ambiguous'
  hint: string
  progress: number
  framing?: 'right' | 'left' | 'closer' | 'back' | 'low' | 'rest' | 'hold'
  aimX: number
  aimY: number
  turn: number
  look: number
  forward: number
  strafe: number
  run: boolean
  fire: boolean
  interact: boolean
  left: ProjectedHand | null
  right: ProjectedHand | null
}
