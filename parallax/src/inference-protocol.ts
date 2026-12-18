import type { TrackingFrame } from './tracking'

export type Capture = { image: ImageBitmap; time: number; fullBody?: boolean }
export type InferenceMessage =
  | { type: 'ready' }
  | { type: 'frame'; frame: TrackingFrame }
  | { type: 'error'; message: string }
