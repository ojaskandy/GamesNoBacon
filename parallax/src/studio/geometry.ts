import { Box3, Ray, Vector3 } from 'three'
import type { Pose, Block, Joint } from './types'
const v = (j:Joint)=>new Vector3(j.x,j.y,j.z)
const avg = (a:Joint,b:Joint)=>v(a).lerp(v(b),.5)
const clamp=(x:number,l:number,h:number)=>Math.max(l,Math.min(h,x))
export function measure(pose:Pose) {
  const j=pose.joints
  const shoulders=avg(j[11],j[12]),hips=avg(j[23],j[24])
  const eyes=avg(j[2],j[5]), ears=avg(j[7],j[8])
  const across=v(j[12]).sub(v(j[11]))
  const turn=clamp(Math.atan2(-across.z,Math.max(.12,across.x)),-.95,.95)
  const lean=Math.atan2(shoulders.x-hips.x,Math.max(.12,shoulders.y-hips.y))
  const tilt=clamp(Math.atan2(j[5].y-j[2].y,Math.max(.046,j[5].x-j[2].x)),-.55,.55)
  const face=eyes.clone().sub(ears)
  const yaw=clamp(-Math.atan2(face.x,Math.max(.08,-face.z)),-.62,.62)
  const nose=v(j[0]).sub(ears)
  const pitch=clamp(Math.atan2(nose.y+.018,Math.max(.095,Math.hypot(nose.x,nose.z))),-.56,.48)
  const grip=grips(j,shoulders)
  return {eyes,lean,tilt,turn,yaw,pitch,grip,hip:hips,crouch:hips.y<.73}
}

function grips(j:Joint[],center:Vector3) {
  const a=j[15],b=j[16]
  if(Math.min(a.visibility,b.visibility)<.45)return
  if(Math.min(a.y,b.y)<center.y-.285 || Math.abs(a.x-b.x)>.55)return
  const rear=v(a.z>b.z?a:b),front=v(a.z>b.z?b:a)
  const axis=front.clone().sub(rear)
  if(axis.length()>.62 || axis.z>-.075 || front.z>center.z-.16)return
  // Short projected grips are noisy in Z. Use the shoulder-to-hands ray
  // as a prior, fading it out as the distance between the hands grows.
  const support=front.clone().sub(center).normalize()
  axis.normalize().lerp(support,clamp(1-(rear.z-front.z)*2.1,.24,.80)).normalize()
  return {rear,front,axis}
}

export class Cover {
  boxes:Box3[]
  constructor(blocks:Block[]) {
    this.boxes=blocks.map(({x,z,w,d,h})=>new Box3(new Vector3(x-w/2,0,z-d/2),new Vector3(x+w/2,h,z+d/2)))
  }
  // Clip the full segment. Checking just its endpoint would let a head or
  // the barrel of the trainer pass through thin walls on a deep lean.
  distance(origin:Vector3,dir:Vector3,limit:number,margin=0){
    const ray=new Ray(origin,dir)
    const point=new Vector3(),box=new Box3()
    for(const b of this.boxes){
      box.copy(b).expandByScalar(margin)
      if(box.containsPoint(origin))return 0
      if(ray.intersectBox(box,point))limit=Math.min(limit,origin.distanceTo(point))
    }
    return limit
  }
  clip(base:Vector3,end:Vector3,margin=.07){
    const d=end.clone().sub(base),length=d.length()
    if(length<1e-5)return end.clone()
    d.normalize()
    return base.clone().addScaledVector(d,Math.max(0,this.distance(base,d,length+.005,margin)-.005))
  }
  move(pos:Vector3,delta:Vector3){
    for(const k of ['x','z'] as const){
      const trial=pos.clone()
      trial[k]+=delta[k]
      const low=k==='x'?-7.68:-13.68,high=k==='x'?7.68:8.68
      trial[k]=clamp(trial[k],low,high)
      pos.copy(this.clip(pos.clone().setY(.47),trial.setY(.47),.235)).setY(0)
    }
  }
}
