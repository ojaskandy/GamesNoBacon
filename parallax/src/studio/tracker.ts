import type { DeliveredFrame } from '../camera-timing'
import type { Landmark } from '../tracking'
import type { Joint, Pose } from './types'

const clamp = (x:number, low:number, high:number) => Math.max(low, Math.min(x, high))
const avg = (a:number,b:number) => (a+b)/2
const blend = (a:number,b:number,k:number) => a+(b-a)*k
const visible = (p:Landmark) => p && Number.isFinite(p.x+p.y+(p.z??0)) &&
  p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1 ? p.visibility??1 : 0
const pair = (p:Landmark[], i:number, axis:'x'|'y') => avg(p[i][axis],p[i+1][axis])
const distance = (a:Joint,b:Joint) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
export const LEASE = 285
export type BodySample = { pose:Pose; lateral:number; visible:number; legs:boolean; calibrated:boolean }

function filter(next:Joint[], old:Joint[] | undefined, dt:number) {
  return next.map((p,i)=>{
    const q = old?.[i]
    if(!q || q.visibility<.35) return p
    // The estimate is still renderable under occlusion. Never re-use its
    // confidence for locomotion or for the two-hand constraint.
    const speed = distance(p,q)/dt
    const rate = p.visibility<.35 ? 4 : 13 + 25*Math.min(speed,3)
    const alpha = 1-Math.exp(-dt*rate)
    return {x:blend(q.x,p.x,alpha),y:blend(q.y,p.y,alpha),z:blend(q.z,p.z,alpha),visibility:p.visibility}
  })
}

// Hand landmarks have a wrist-local depth origin, unlike the hip-local pose.
// Assign by distance to each tracked wrist, never by detection array order.
function handsFor(hands:Landmark[][], p:Landmark[], body:Joint[], scale:number, aspect:number) {
  const found:Joint[][] = [[],[]]
  const options=hands.flatMap((h,id)=>[15,16].map(i=>({
    h,id,i,delta:h.length===21 ? Math.hypot((p[i].x-h[0].x)*aspect,p[i].y-h[0].y)*scale : Infinity
  }))).sort((a,b)=>a.delta-b.delta)
  const used=new Set<number>()
  for(const {h,id,i,delta} of options){
    if(used.has(id)||found[i-15].length||delta>.185||visible(p[i])<.35||h.some(q=>!Number.isFinite(q.x+q.y+(q.z??0))))continue
    const wrist=body[i]
    // The hand model can serialize unused visibility fields as 21 zeros.
    // Keep real wrist confidence and require each point to be in frame.
    const unscored=h.every(q=>q.visibility===0)
    const size=Math.hypot((h[9].x-h[0].x)*aspect,h[9].y-h[0].y,(h[9].z??0)*aspect)
    const sizeScale=clamp(.095/Math.max(.001,size),scale*.52,scale*1.3)
    found[i-15]=h.map(q=>({
      x:wrist.x-(q.x-h[0].x)*aspect*sizeScale,
      y:wrist.y-(q.y-h[0].y)*sizeScale,
      z:wrist.z+((q.z??0)-(h[0].z??0))*aspect*sizeScale,
      visibility:Math.min(wrist.visibility,visible(unscored?{x:q.x,y:q.y}:q))
    }))
    used.add(id)
  }
  return found
}

type Basis = { hip:number; scale:number; worldScale:number; floor:number }
export class BodyTracker {
  private base?:Basis
  private neutral?:Basis & {start:number; count:number}
  private previous?:Pose
  private last=-Infinity
  private good=-Infinity
  private side=0
  private inAir=false
  hint='Stand where you can see your head and both feet.'
  progress=0
  reset(){
    this.base=this.neutral=this.previous=undefined
    this.inAir=false
    this.progress=this.side=0
    this.good=this.last=-Infinity
  }
  private wait(hint:string){
    this.neutral=this.previous=undefined
    this.progress=0
    this.hint=hint
    return undefined
  }
  update(frame:DeliveredFrame):BodySample|undefined{
    const {capturedAt:t,poses,worlds,hands,time}=frame
    if(!Number.isFinite(time+t)||time<t || time-t>LEASE || t<=this.last)return this.wait('Waiting for a fresh frame.')
    const gap=t-this.last
    if(t-this.good>2200 || poses.length>1)this.reset()
    this.last=t
    if(gap>LEASE)this.neutral=this.previous=undefined
    if(poses.length>1)return this.wait('One person at a time. Step into the center.')
    const p=poses[0], w=worlds?.[0]
    if(p?.length!==33||w?.length!==33||w.some(q=>!Number.isFinite(q.x+q.y+(q.z??0)))||
      p.some(q=>!Number.isFinite(q.x+q.y))||![0,11,12,23,24].every(i=>visible(p[i])>.45))
      return this.wait('Face the camera with your head and hips in view.')
    const legs=[25,26,27,28].every(i=>visible(p[i])>.48)
    const aspect=(frame.sourceWidth||960)/(frame.sourceHeight||720)
    const hip=pair(p,23,'x'), hipY=pair(p,23,'y')
    const floor=Math.max(p[27].y,p[28].y)
    const height=floor-avg(p[2].y,p[5].y)
    const worldHeight=pair(w,27,'y')-avg(w[2].y,w[5].y)
    if(!this.base){
      if(!legs || height<.24 || floor>.982 || worldHeight<1.0 || p[0].y<.035)
        return this.wait('Step back until your head and both shoes fit.')
      // A crouching start otherwise turns a bent leg into the calibrated
      // standing height, stretching the whole model when the player rises.
      const extension=[23,24].map(i=>{
        const bone=(a:Landmark,b:Landmark)=>Math.hypot(a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0))
        return (w[i+4].y-w[i].y)/(bone(w[i],w[i+2])+bone(w[i+2],w[i+4]))
      })
      if(Math.min(...extension)<.90 || (floor-hipY)<.42*height ||
        Math.abs(p[27].y-p[28].y)>.051*height || Math.abs(p[11].y-p[12].y)>.08*height)
        return this.wait('Stand tall with both feet planted.')
      const b={hip,scale:1.53/height,worldScale:clamp(1.53/worldHeight,.78,1.32),floor}
      const n=this.neutral
      if(!n||Math.abs(hip-n.hip)*aspect*n.scale>.09||Math.abs(n.scale/b.scale-1)>.09){
        this.neutral={...b,start:t,count:1}
      }else{
        n.count++
        for(const k of ['scale','hip','floor','worldScale'] as const)n[k]=blend(n[k],b[k],1/n.count)
      }
      const neutral=this.neutral!
      this.progress=Math.min(1,(t-neutral.start)/700,neutral.count/5)
      if(this.progress>=1)this.base={...neutral}
    }
    const base=this.base??this.neutral!
    const dt=clamp(gap*.001,.008,.16)
    const refX=pair(w,23,'x'),refZ=avg(w[23].z??0,w[24].z??0)
    const floorY=legs ? Math.max(w[27].y,w[28].y) : w[23].y+(hipY<base.floor ? (base.floor-hipY)*base.scale/base.worldScale : .85)
    // Preserve the lift of both feet during a hop. Requiring the hips to
    // rise too prevents a knee tuck or a low squat from lifting the floor.
    const clearance=(base.floor-floor)*base.scale
    const rise=(base.floor-hipY)*base.scale
    this.inAir=legs && clearance>(this.inAir?.028:.065) && rise>.92
    const lift=this.inAir?clamp(clearance,0,.65):0
    const raw=p.map((q,i)=>{
      const v=w[i]
      // Image plane offsets capture real lateral motion. World positions
      // preserve foreshortened limbs, depth and the bend of the spine.
      return {
        x:blend((hip-q.x)*base.scale*aspect,(refX-v.x)*base.worldScale,.66),
        y:.085+lift+blend(((legs?floor:base.floor)-q.y)*base.scale,(floorY-v.y)*base.worldScale,.64),
        z:clamp(((v.z??0)-refZ)*base.worldScale,-1.2,1.2),
        visibility:visible(q)
      }
    })
    const joints=filter(raw,this.previous?.joints,dt)
    const [left,right]=handsFor(hands,p,joints,base.scale,aspect)
    const pose={joints,left:filter(left,this.previous?.left,dt),right:filter(right,this.previous?.right,dt)}
    const dx=clamp((base.hip-hip)*aspect*base.scale,-1.35,1.35)
    this.side=blend(this.side,Math.abs(dx)<.018?0:dx,1-Math.exp(-dt*20))
    this.previous=pose
    this.good=t
    if(this.base)this.progress=1
    this.hint=!this.base?'Hold still for a moment.':!legs?'Show both feet to walk.':''
    return {pose,lateral:this.side,visible:joints.filter(j=>j.visibility>=.48).length,legs,calibrated:!!this.base}
  }
}
