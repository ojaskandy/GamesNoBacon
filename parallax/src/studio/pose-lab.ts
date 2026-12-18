import { sample } from './sample'
import type { Lab, Hand } from './aim'

export function demoPose(kind:number,t:number,lab:Lab,hand:Hand) {
  const data=sample(kind,t)
  const {joints:j}=data.pose
  if(lab==='flight'){
    for(const s of [-1,1]){
      const i=s===1?1:0
      const dx=.74*s-j[i+15].x,dy=j[11+i].y-j[15+i].y+.07*Math.sin(2*t+i)
      for(const n of [15,17,19,21]){
        j[n+i].x+=dx
        j[n+i].y+=dy
        j[n+i].z+=.37
      }
      j[13+i].x=s*.47
      j[13+i].y=j[11+i].y-.065
      j[13+i].z=-.11
    }
  }else if(lab==='trainer'&&kind===0){
    // Sweep across the line of discs, keeping the barrel below the horizon.
    for(const n of [15,16,17,18,19,20,21,22])j[n].y-=.079+.02*Math.sin(t*2.6)
  }else if(lab==='pulse'){
    const w=j[16]
    w.x=.16+.14*Math.sin(t*1.2)
    w.y=j[12].y-.07+.022*Math.sin(t*1.5)
    w.z=-.57
    j[14].x=.28
    j[14].z=-.34
    j[14].y=j[12].y-.14
    j[18]={...w,y:w.y+.135,x:w.x+.04}
    j[20]={...w,y:w.y+.16,x:w.x-.013}
    j[22]={...w,y:w.y+.063,x:w.x-.075}
    j[13]={...w,x:-.23,y:1.14,z:-.02}
    for(const [n,dy] of [[15,0],[17,-.10],[19,-.11],[21,-.08]]) j[n]={...w,x:-.26,y:.89+dy,z:-.117+dy/3}
  }
  if(hand==='left'&&lab!=='flight'){
    // Reflect arms only. Keep the peek direction and stance unchanged.
    for(const i of [11,13,15,17,19,21]){
      const [left,right]=[j[i],j[i+1]]
      j[i]={...right,x:-right.x}
      j[i+1]={...left,x:-left.x}
    }
  }
  return data
}

// In first person prevent handheld wobble from turning a quiet stance into
// continual panning. Preserve larger changes when looking down or peeking.
export class HeadView {
  pitch=0; yaw=0; roll=0
  private fresh=true
  reset(){this.fresh=true}
  update(pitch:number,yaw:number,roll:number,dt:number){
    const follow=(current:number,target:number)=>{
      if(this.fresh)return target
      const d=target-current
      const speed=Math.min(37,5+Math.abs(d)*175)
      return Math.abs(d)<.005?current:current+d*(1-Math.exp(-dt*speed))
    }
    this.pitch=follow(this.pitch,pitch)
    this.yaw=follow(this.yaw,yaw)
    this.roll=follow(this.roll,roll)
    this.fresh=false
  }
}

// Smooth sudden changes in cadence over display frames. Buffer no more than
// 8 cm of already measured travel. Never extrapolate beyond a tracked step.
export class StrideView {
  private remaining=0
  reset(){this.remaining=0}
  advance(speed:number,dt:number){
    const distance=speed*dt+this.remaining
    this.remaining=Math.min(.08,distance*Math.exp(-dt/.042))
    if(this.remaining<.001)this.remaining=0
    return distance-this.remaining
  }
}
