import * as T from 'three'
import { measure } from './geometry'
import type { Pose } from './types'
const clamp=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x))

export class Flight {
  height=0
  speed=0
  roll=0
  active=false
  private charge=0
  private bank=0
  reset(){this.height=this.speed=this.roll=this.charge=this.bank=0;this.active=false}
  update(pose:Pose,dt:number){
    const j=pose.joints
    const wings=[11,12,15,16].every(i=>j[i].visibility>.45)&&
      j[15].x<j[11].x-.22 && j[16].x>j[12].x+.22 &&
      j[15].y>j[11].y-.28 && j[16].y>j[12].y-.28
    this.charge=wings?this.charge+dt:0
    this.active=this.charge>=.25
    const mix=1-Math.exp(-dt*6)
    const height=this.active?clamp(1.45+(j[15].y+j[16].y-j[11].y-j[12].y)*1.7,.7,2.06):0
    this.height+=(height-this.height)*mix
    if(this.height<.012&&!this.active)this.height=0
    this.speed=this.active?this.speed+(3.55-this.speed)*mix:0
    const lean=measure(pose).lean
    this.roll+=(this.active?clamp(lean,-.39,.39)-this.roll:-this.roll)*mix
    this.bank=clamp(this.bank+dt*this.roll*3.4,-.53,.53)
    return this.bank
  }
}

export function createCourse(scene:T.Scene){
  const gates=[.3,-4.3,-9.7].map((z,i)=>{
    const group=new T.Group()
    group.position.set([0,.3,-.25][i],2.58,z)
    const dark=new T.MeshStandardMaterial({color:0x232e36})
    const light=new T.MeshBasicMaterial({color:0x14ebf2})
    group.add(new T.Mesh(new T.TorusGeometry(1.23,.063,10,64),dark))
    for(let j=0;j<8;j++){
      const arc=new T.Mesh(new T.TorusGeometry(1.22,.048,8,12,.65),light)
      arc.rotation.z=j*Math.PI/4
      arc.position.z=.052
      group.add(arc)
    }
    group.visible=false
    scene.add(group)
    return {group,light,passed:false}
  })
  let score=0
  function reset(){
    score=0
    for(const gate of gates){
      gate.passed=false
      gate.light.color.setHex(0x14ebf2)
    }
  }
  function update(enabled:boolean,position:T.Vector3){
    for(const gate of gates){
      const {group,light}=gate
      group.visible=enabled
      if(!enabled||gate.passed||position.z>group.position.z)continue
      const d=Math.hypot(position.x-group.position.x,position.y+1.1-group.position.y)
      if(d<.96)score++
      light.color.setHex(d<.96?0x73ff68:0xff672f)
      gate.passed=true
    }
    return score
  }
  return {update,reset}
}
