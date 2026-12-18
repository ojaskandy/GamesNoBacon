import type { Joint, Pose } from './types'
import { LEASE } from './tracker'

type Frame = { pose:Pose; side:number }
type Hand = 'left'|'right'
const clamp = (n:number,low:number,high:number) => Math.max(low,Math.min(high,n))
const mix = (a:number,b:number,f:number) => a+(b-a)*f
const axes = ['x','y','z'] as const
const timeToBlendHand = 108
const finite = (p:Joint) => p && Number.isFinite(p.x+p.y+p.z+p.visibility)

// Only low amplitude motion should feel the full time constant. A deliberate
// step, tilt or reach goes straight to the interpolation target.
function gain(delta:number, width:number, dt:number, tau:number) {
  const ratio = Math.min(1,Math.abs(delta)/width)
  return 1-Math.exp(-dt/tau)*(1-ratio*ratio)**2
}

// Filter the translation of the skull separately from its internal offsets.
// Otherwise a bob of the whole head can look like pitch as the individual
// ear and nose filters open at slightly different times.
function stabilize(points:Joint[], previous:Joint[], start:number, end:number, dt:number) {
  const head = start === 0
  for (const axis of axes) {
    const depth = axis === 'z'
    let shift = 0, residual = 0
    for (let i=start; i<end; ++i) shift += points[i][axis]-previous[i][axis]
    shift /= end-start
    for (let i=start; i<end; ++i) {
      residual = Math.max(residual,Math.abs(points[i][axis]-previous[i][axis]-shift))
    }
    const translation = gain(shift,depth ? .114 : .054,dt,depth ? 183 : 110)
    const rotation = gain(residual,head ? (depth ? .039 : .019) : .048,dt,depth ? 158 : 125)
    for (let i=start; i<end; ++i) {
      const old = previous[i][axis], delta = points[i][axis]-old
      const offset = translation*shift + rotation*(delta-shift)
      points[i][axis] = old+clamp(offset,Math.min(0,delta),Math.max(0,delta))
    }
  }
}

function target(input:Pose, previous:Pose|undefined, dt:number):Pose {
  const joints = input.joints.map(p=>({...p}))
  if (previous) {
    stabilize(joints,previous.joints,0,11,dt)
    stabilize(joints,previous.joints,11,13,dt)
    for (let i=13; i<33; i++) {
      const p = joints[i], a = previous.joints[i]
      for (const axis of axes) {
        const depth = axis === 'z'
        const k = gain(p[axis]-a[axis],depth ? .084 : .047,dt,depth ? 68 : 39)
        p[axis] = mix(a[axis],p[axis],k)
      }
    }
  }
  const copy = (hand:Joint[]) => hand.length === 21 && hand.every(finite) ? hand.map(p=>({...p})) : []
  return { joints,left:copy(input.left),right:copy(input.right) }
}

// Interpolate finger shape in wrist space. A brief failed detection fades
// toward the articulated glove and stays attached to the moving forearm.
// A faded hand never reports tracking confidence.
function handAt(a:Pose,b:Pose,name:Hand,wrist:Joint,t:number,elapsed:number) {
  const from = a[name], to = b[name]
  const start = a.handBlend?.[name] ?? (from.length ? 1 : 0)
  const step = elapsed/timeToBlendHand
  const weight = clamp(start+(to.length ? step : -step),0,1)
  if (!weight) return { points:[],weight }
  const u = from.length ? from : to, v = to.length ? to : from
  const points = u.map((p,i)=>{
    const q = v[i]
    return {
      x:wrist.x+mix(p.x-u[0].x,q.x-v[0].x,t),
      y:wrist.y+mix(p.y-u[0].y,q.y-v[0].y,t),
      z:wrist.z+mix(p.z-u[0].z,q.z-v[0].z,t),
      visibility:to.length ? Math.min(wrist.visibility,q.visibility) : 0,
    }
  })
  return { points,weight }
}

// The input timestamps set the filter cadence. Delivery timestamps anchor
// each new segment exactly at the pose already on screen, even if a worker
// frame arrives early or late. There is no prediction beyond a measurement.
export class Presentation {
  private from?:Frame
  private to?:Frame
  private captured = -Infinity
  private delivered = -Infinity
  private cadence = 0
  private jitter = 0
  private duration = 0
  private span = 0

  reset() {
    this.from = this.to = undefined
    this.captured = this.delivered = -Infinity
    this.cadence = this.jitter = this.duration = this.span = 0
  }

  push(pose:Pose,side:number,capturedAtMs:number,deliveredAtMs:number) {
    if (!Number.isFinite(side+capturedAtMs+deliveredAtMs) || capturedAtMs <= this.captured ||
      deliveredAtMs < this.delivered || deliveredAtMs < capturedAtMs ||
      deliveredAtMs-capturedAtMs > LEASE || pose.joints.length !== 33 || !pose.joints.every(finite)) return
    const dt = capturedAtMs-this.captured
    if (dt > LEASE) this.reset()
    const previous = this.sample(deliveredAtMs)
    const next = { pose:target(pose,previous ? this.to?.pose : undefined,dt),side }
    if (previous) {
      const elapsed = deliveredAtMs-this.delivered
      // Preserve the unplayed portion of a camera interval during bursts.
      // React quickly to a slower camera and release the buffer gradually.
      this.span = dt+this.span*(1-this.fraction(elapsed))
      const period = clamp(dt,25,100)
      this.cadence = Math.max(period,mix(this.cadence,period,.16))
      this.jitter = mix(this.jitter,Math.min(35,Math.abs(elapsed-dt)),.24)
      this.duration = clamp(mix(this.span,this.cadence+this.jitter*.9,.4),24,120)
    }
    this.from = previous ?? next
    this.to = next
    this.captured = capturedAtMs
    this.delivered = deliveredAtMs
  }

  private fraction(elapsed:number) {
    // Nearly constant speed with regular input. Round off the end of a
    // delayed interval, then hold the exact endpoint.
    if (!this.duration) return 1
    const phase = elapsed/this.duration
    const tail = .14+Math.min(.19,this.jitter*.012)
    return phase < 1-tail ? phase : 1-Math.max(0,1+tail-phase)**2/(4*tail)
  }

  sample(nowMs:number):Frame|undefined {
    if (!this.from || !this.to || !Number.isFinite(nowMs) || nowMs-this.captured > LEASE) return
    const a = this.from, b = this.to
    const elapsed = Math.max(0,nowMs-this.delivered)
    const t = this.fraction(elapsed)
    const joints = b.pose.joints.map((p,i)=>{
      const q = a.pose.joints[i]
      return {x:mix(q.x,p.x,t), y:mix(q.y,p.y,t), z:mix(q.z,p.z,t), visibility:p.visibility}
    })
    const left = handAt(a.pose,b.pose,'left',joints[15],t,elapsed)
    const right = handAt(a.pose,b.pose,'right',joints[16],t,elapsed)
    const handBlend = { left:left.weight,right:right.weight }
    return {pose:{joints,left:left.points,right:right.points,handBlend},side:mix(a.side,b.side,t)}
  }
}
