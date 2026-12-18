// Body space in metres. +x to the player's anatomical right, +y up from
// floor and -z forward toward the screen. The origin stays between the feet.
export type Joint = { x:number; y:number; z:number; visibility:number }
export type Pose = {
  joints:Joint[] // MediaPipe indices 0..32
  left:Joint[] // detailed fingers, MediaPipe indices 0..20, [] if unavailable
  right:Joint[]
  handBlend?:{ left:number; right:number } // Visual transition only. Never used for input.
}
export type Travel = {
  speed:number // nonnegative m/s forward
  side:number // lateral displacement from calibrated stance, metres (+right)
  cadence:number // steps per second
  steps:number // cumulative
  planted:boolean
}
export type Block = { x:number; z:number; w:number; d:number; h:number }
