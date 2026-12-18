import { Vector3 } from 'three'
import type { Pose } from './types'
import type { Cover } from './geometry'

export type Hand='left'|'right'
export type Lab='trainer'|'pulse'|'flight'
export type Grip={rear:Vector3;front:Vector3;axis:Vector3;hand:Hand;braced:boolean}
export type Actions={hand:Hand;lab:Lab;held:boolean;armed:boolean;now:number;demo:boolean;focus?:boolean}
export const discs=[
  [-.86,1.43,-4],[2.4,1.65,-4.4],[-3.3,1.6,1],[1.14,1.24,-12.5],
  [.45,1.52,-2.1],[-2.08,1.28,.8],[3.8,1.57,-2.75]
].map(([x,y,z])=>new Vector3(x,y,z+.04))

const clamp=(n:number,l:number,h:number)=>Math.min(h,Math.max(n,l))
// The player can aim with either hand. A second wrist can brace the
// short trainer but never takes over the direction or switches sides.
export function aim(pose:Pose,hand:Hand,lab:Lab,previous=false):Grip|undefined{
  if(lab==='flight')return
  const j=pose.joints, i=hand==='right'?1:0, sign=i?1:-1
  const a=j[15+i],b=j[16-i], shoulder=j[11+i], elbow=j[13+i]
  if(a.visibility<.45||shoulder.visibility<.45 || a.y<shoulder.y-(previous?.32:.25) ||
    (elbow.visibility>.5&&a.y<elbow.y-.14))return
  const center=new Vector3().lerpVectors(new Vector3().copy(j[11]),new Vector3().copy(j[12]),.5)
  const rear=new Vector3().copy(a)
  const dx=rear.x-center.x-sign*.13, dy=rear.y-center.y+.073
  const axis=new Vector3(clamp(dx*2.5,-1.12,1.12),clamp(dy*2.35,-.71,.85),-1).normalize()
  const braced=lab==='trainer'&&b.visibility>.5&&b.y>center.y-.3&&Math.abs(b.x-a.x)<.36&&b.z<rear.z-.09
  const front=rear.clone().addScaledVector(axis,braced?.255:.106)
  return {rear,axis,front,hand,braced}
}

// A small catch area keeps the selected disc stable while fingers close.
// Both the eyes and the barrel must have a clear line to the target.
export function settle(grip:Grip,eyes:Vector3,root:Vector3,heading:number,cover:Cover,held:number,manual?:Vector3){
  const up=new Vector3(0,1,0)
  const emitter=grip.rear.clone().add(new Vector3(0,.08,0)).applyAxisAngle(up,heading).add(root)
  const ray=grip.axis.clone().applyAxisAngle(up,heading)
  if(manual)ray.copy(manual).sub(emitter).normalize()
  let best=Infinity,index=-1
  for(const [k,center] of discs.entries()){
    const vec=center.clone().sub(emitter)
    const dist=vec.length()
    if(vec.z>=0 || dist<.45)continue
    const gap=vec.normalize().angleTo(ray)
    const tolerance=(held===k?.123:.071)+Math.atan2(.29,dist)
    if(gap>tolerance||gap/tolerance>=best)continue
    const sight=center.clone().sub(eyes)
    if(cover.distance(emitter,vec,dist)<dist-.001 ||
      cover.distance(eyes,sight.clone().normalize(),sight.length())<sight.length()-.001)continue
    best=gap/tolerance
    index=k
  }
  if(index>=0)ray.copy(discs[index]).sub(emitter).normalize()
  grip.axis.copy(ray.applyAxisAngle(up,-heading))
  grip.front.copy(grip.rear).addScaledVector(grip.axis,grip.braced?.255:.106)
  return index
}
