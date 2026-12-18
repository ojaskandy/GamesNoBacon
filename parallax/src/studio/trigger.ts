import { LEASE } from './tracker'
import type { Joint, Pose } from './types'

type Hand = 'left'|'right'
type Mode = 'trainer'|'pulse'
type State = {ready:boolean;down:boolean;hint:string}
const seen=(p:Joint)=>p && p.visibility>=.5 && Number.isFinite(p.x+p.y+p.z)
const distance=(a:Joint,b:Joint)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)

// Use palm-relative distances in 3D. A hand turned sideways can look
// pinched in the mirror while the fingertips are separated in depth.
function shape(hand:Joint[],wrist:Joint) {
  if(hand?.length!==21)return
  for(const point of hand)if(!seen(point))return
  if(distance(hand[0],wrist)>.075)return
  const d=(a:number,b:number)=>distance(hand[a],hand[b])
  const palm=d(0,9),width=d(5,17)
  if(palm<.05 || palm>.16 || width<.024 || width>.16)return
  const scale=Math.max(palm,Math.min(width,1.35*palm))
  const gap=d(4,8)/scale
  let extended=0,folded=0
  for(const base of [5,9,13,17]){
    const reach=(d(0,base+3)-d(0,base+1))/scale
    if(reach>.19)extended++
    if(reach<.08 && d(base,base+3)<.72*scale)folded++
  }
  return {
    upright:hand[9].y-hand[0].y>palm*.42,
    open:gap>.68 && extended>=2,
    spread:extended>=3 && d(8,20)>Math.max(.94*palm,1.08*width),
    fist:folded===4 || (folded===3 && extended===0),
    gap,
  }
}

const idle=(hint:string):State=>({ready:false,down:false,hint})

// Update once per captured frame. The trainer returns a held signal and
// pulse emits exactly one frame per open-palm to fist transition.
export class Trigger {
  private last=-Infinity
  private selected?:Hand
  private mode?:Mode
  private opened?:number
  private pressed?:number
  private armed=false
  private firing=false

  reset(){
    this.last=-Infinity
    this.disarm()
  }

  private disarm(){
    this.opened=this.pressed=undefined
    this.firing=this.armed=false
  }

  update(pose:Pose,hand:Hand,mode:Mode,capturedAtMs:number):State {
    const t=capturedAtMs
    if(!Number.isFinite(t) || t<=this.last){
      this.disarm()
      return idle('Waiting for a fresh frame.')
    }
    if(this.selected!==hand || this.mode!==mode || t-this.last>LEASE)this.disarm()
    this.selected=hand
    this.mode=mode
    this.last=t
    const i=hand==='right'?1:0
    const j=pose.joints,wrist=j[15+i],elbow=j[13+i],shoulder=j[11+i]
    const reject=(hint:string)=>{
      this.disarm()
      return idle(hint)
    }
    if(!seen(wrist)||!seen(shoulder))return reject('Show your '+hand+' wrist.')
    // Elbow height rejects an upward arm swing. Once armed, allow eight
    // extra centimetres of vertical travel while aiming below eye level.
    const raised=wrist.y>=shoulder.y-(this.armed ? .22 : .14) && (!seen(elbow)||wrist.y>=elbow.y-.085)
    if(!raised)return reject('Lift your '+hand+' hand to chest height.')
    const other=j[16-i]
    if(seen(other) && Math.hypot(wrist.x-other.x,wrist.y-other.y)<.056)
      return reject('Separate your hands slightly.')
    const h=shape(pose[hand],wrist)
    if(!h)return reject('Face your '+hand+' palm toward the camera.')
    const pulse=mode==='pulse'
    if(!this.armed){
      // Begin in front of the chest so a wave beside the face cannot
      // arm the trainer. Once armed, the whole reach is available to aim.
      const chest=(j[11].x+j[12].x)*.5
      if(!seen(j[12-i])||Math.abs(wrist.x-chest)>.22)return reject('Bring your open hand in front of your chest.')
      if(!h.upright)return reject('Point your fingers up to arm.')
      const open=pulse?h.spread:h.open
      if(!open){
        this.opened=undefined
        return idle(pulse?'Spread your '+hand+' fingers to charge.':'Open your '+hand+' hand to arm.')
      }
      this.opened??=t
      if(t-this.opened<105)return idle('Hold your hand open.')
      this.armed=true
    }
    const closed=h.fist || (!pulse && h.gap<(this.firing ? .54 : .32))
    if(!closed){
      if(this.firing){
        this.disarm()
        if(h.open && h.upright)this.opened=t
        return idle('Open your hand to rearm.')
      }
      this.pressed=undefined
      return {ready:true,down:false,hint:pulse?'Close your fist to blast.':'Pinch thumb and index or make a fist.'}
    }
    this.pressed??=t
    if(t-this.pressed<35)return {ready:true,down:false,hint:'Hold for a moment.'}
    if(pulse){
      this.disarm()
      return {ready:true,down:true,hint:'Open your hand to recharge.'}
    }
    this.firing=true
    return {ready:true,down:true,hint:'Open your hand to stop.'}
  }
}
