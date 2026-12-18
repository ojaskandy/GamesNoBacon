import { LocalCamera } from '../camera'
import type { DeliveredFrame } from '../camera-timing'
import { BodyTracker, LEASE } from './tracker'
import { Gait } from './gait'
import { sample, demos } from './sample'
import { demoPose } from './pose-lab'
import { trace } from './mirror'
import { createWorld, type View } from './world'
import type { Travel } from './types'
import type { Hand, Lab } from './aim'
import { Trigger } from './trigger'
import { Presentation } from './presentation'
import { unlockSound } from './effects'

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const video=el<HTMLVideoElement>('video'),traceCanvas=el<HTMLCanvasElement>('trace'),canvas=el<HTMLCanvasElement>('world')
const picker=el<HTMLSelectElement>('motion'),guide=el<HTMLDialogElement>('guide')
const station=el<HTMLSelectElement>('station')
const notice=el('notice'),meter=notice.querySelector('meter')!,reticle=el('reticle')
const tracker=new BodyTracker(),gait=new Gait(),presentation=new Presentation(),trigger=new Trigger()
const camera=new LocalCamera(video,receive,failed,true)
const world=createWorld(canvas,()=>select('orbit'))
const none:Travel={speed:0,steps:0,side:0,planted:true,cadence:0}
const params=new URLSearchParams(location.search)
const idle={ready:false,down:false,hint:''}
let travel=none,mode:'demo'|'starting'|'camera'='demo',view:View='follow'
let pose=sample(0,0).pose,side=0,last=-Infinity,active=true,ready=false,visible=0,hands=0
let generation=0,elapsed=0,rate=0,latency=0,stale=false
let details:ReturnType<typeof world.render>|undefined
let demoKind=0,lab:Lab='trainer',hand:Hand=params.get('hand')==='left'?'left':'right'
let signal=idle,tap=false,zoom=false
let lastStride=-Infinity

function message(heading='',detail='',progress=0){
  notice.hidden=!heading
  text(notice.querySelector('strong')!,heading)
  text(notice.querySelector('small')!,detail)
  meter.hidden=!progress
  meter.value=progress
}
function text(node:HTMLElement,s:string){if(node.textContent!==s)node.textContent=s}
function disarm(){
  tap=zoom=false
  trigger.reset()
  signal=idle
}
function select(next:View){
  view=next
  disarm()
  world.choose(view)
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)))
}
function controls(){
  const flying=lab==='flight'
  el('sample').hidden=mode!=='demo'||flying
  el('hand').hidden=station.hidden=flying
  text(el('handLabel'),hand==='right'?'Right hand':'Left hand')
  text(el('stepLabel'),flying?'Gates':'Steps')
  text(picker.options[0],lab==='pulse'?'Palm aim':demos[0])
  document.querySelectorAll<HTMLButtonElement>('[data-lab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lab===lab)))
}
function switchHand(){
  hand=hand==='right'?'left':'right'
  disarm()
  world.clear()
  controls()
}
function switchLab(next:Lab){
  if(next===lab)return
  lab=next
  station.value='-1'
  picker.selectedIndex=0
  controls()
  if(mode==='demo')reset()
  else {
    disarm()
    gait.restart()
    travel=none
    lastStride=-Infinity
    world.reset()
  }
}
function reset(){
  disarm()
  gait.reset()
  tracker.reset()
  presentation.reset()
  world.reset(mode==='demo'?picker.selectedIndex:Number(station.value))
  side=elapsed=rate=latency=visible=hands=0
  last=lastStride=-Infinity
  travel=none
  details=undefined
  stale=ready=false
  active=mode==='demo'
  trace(traceCanvas)
  if(active){
    demoKind=picker.selectedIndex
    pose=demoPose(demoKind,0,lab,hand).pose
    gait.update(sample(0,0).pose.joints,0)
    message()
  }else message('Stand where you can see both shoes.','Face the screen with your feet planted.')
}

function receive(frame:DeliveredFrame){
  if(mode!=='camera')return
  const body=tracker.update(frame)
  const gap=frame.capturedAt-last
  if(gap>0 && gap<500)rate=rate ? .88*rate+.12*1000/gap : 1000/gap
  latency=frame.time-frame.capturedAt
  last=frame.capturedAt
  stale=false
  active=!!body
  ready=!!body?.calibrated
  visible=body?.visible??0
  hands=body?body.pose.left.length+body.pose.right.length:0
  if(body)presentation.push(body.pose,body.lateral,last,frame.time)
  else presentation.reset()
  if(body&&!ready)gait.reset()
  const usable=body&&ready&&!guide.open&&!document.hidden
  if(!usable||!body.legs)world.brake()
  const stride=gait.update(usable&&body.legs?body.pose.joints:[],last)
  travel=lab==='flight'?none:stride
  if(travel.speed>0)lastStride=last
  if(usable&&lab!=='flight'){
    signal=trigger.update(body.pose,hand,lab,last)
    if(lab==='pulse'&&signal.down)tap=true
  }else if(!usable)disarm()
  trace(traceCanvas,frame,lab==='flight'?undefined:hand,signal.ready)
  message(tracker.hint,ready?'':body?'Keep both feet on the floor.':'Fit your whole body inside the mirror. Video stays on this device.',ready?0:tracker.progress)
}
function stop(){
  generation++
  camera.stop()
  mode='demo'
  el('camera').setAttribute('aria-pressed','false')
  text(el('camera').querySelector('span')!,'Start camera')
  el('feed').hidden=true
  controls()
  reset()
}
function failed(reason:string){
  stop()
  message('Camera unavailable',reason)
}
async function start(){
  if(mode!=='demo'){stop();return}
  unlockSound()
  const id=++generation
  station.value=String([3,4].includes(picker.selectedIndex)?picker.selectedIndex:-1)
  mode='starting'
  reset()
  controls()
  el('camera').setAttribute('aria-pressed','true')
  text(el('camera').querySelector('span')!,'Cancel')
  message('Allow camera access','Step back until your head and feet fit. Video stays on this device.')
  try{
    await camera.start()
    if(id!==generation)return
    mode='camera'
    el('feed').hidden=false
    text(el('camera').querySelector('span')!,'Stop camera')
    message('Stand tall with both shoes in view.','Hold still for a moment.')
  }catch(error){
    if(id===generation)failed(error instanceof Error?error.message:'Please try again.')
  }
}

function update(dt:number){
  if(mode==='demo'){
    elapsed+=dt
    const data=demoPose(demoKind,elapsed,lab,hand)
    pose=data.pose
    side=data.lateral
    if(lab!=='flight')travel=gait.update(pose.joints,elapsed*1000)
    if(details && details.z< -10.8 && travel.speed>0)reset()
  }else if(mode==='camera'){
    const now=performance.now()
    if(!stale&&last!==-Infinity&&now-last>LEASE){
      travel=gait.update([],last+LEASE)
      trace(traceCanvas)
      ready=active=false
      stale=true
      visible=hands=rate=0
      disarm()
      presentation.reset()
      world.brake()
      message('Waiting for a fresh frame.','Movement will resume when tracking returns.')
    }
    const frame=presentation.sample(now)
    if(frame){pose=frame.pose;side=frame.side}
  }
  if(active&&(ready||mode==='demo'))world.simulate(dt,pose,travel.speed,side,lab)
}
function coach(s:ReturnType<typeof world.render>){
  if(lab==='flight'){
    if(mode==='demo')return 'Demo · Stretch both arms out to fly'
    return s.gliding?'Lean to bank · Lower your arms to land':'Stretch both arms out at shoulder height'
  }
  if(s.status==='Behind cover')return 'Move your hand clear of the wall'
  if(mode==='demo')return s.aiming?'Click a target or press Space to fire':'Choose an aiming demo to fire'
  if(!s.aiming&&last-lastStride<440)return 'Plant both feet to stop'
  if(!s.aiming)return 'Step in place or raise your '+hand+' palm'
  if(signal.ready&&!signal.down&&s.status!=='On target')return 'Move your wrist to aim · '+(lab==='pulse'?'Fist to blast':'Pinch or fist to fire')
  return signal.hint||'Show your open '+hand+' palm'
}
function draw(){
  const demo=mode==='demo'
  const enabled=(ready||demo)&&!guide.open
  const held=enabled&&(tap||signal.down)
  details=world.render(pose,active,enabled,{hand,lab,held,armed:signal.ready||demo,now:performance.now(),demo,focus:zoom})
  tap=false
  const s=details,flying=lab==='flight',dot=s.reticle
  text(el('speed'),(flying?(enabled?s.airSpeed:0):travel.speed).toFixed(1))
  text(el('steps'),flying?s.gates+'/3':String(travel.steps))
  text(el('angle'),active?Math.round(s.lean)+'°':'··')
  el('coach').hidden=!enabled
  text(el('hint'),coach(s))
  el('coach').dataset.live=String(mode==='camera')
  text(el('score'),flying?'Lap '+(s.lap+1):s.hits+' / '+s.shots+' hits')
  el('score').dataset.lit=String(flying?s.gliding:s.hitFlash)
  reticle.hidden=!dot||dot.x<0||dot.y<0||dot.x>1||dot.y>1
  if(dot){
    reticle.style.left=(100*dot.x)+'%'
    reticle.style.top=(100*dot.y)+'%'
    reticle.dataset.lock=String(s.status==='On target')
    reticle.dataset.fire=String(s.shotFlash)
  }
  if(mode==='camera'){
    text(el('seen'),visible+'/33 body · '+hands+'/42 hand')
    text(el('rate'),stale?'Paused':Math.round(rate)+' Hz · '+Math.round(latency)+' ms')
    text(el('grip'),ready?(flying?s.gliding?'Flying':'Ground':signal.down?'Firing':signal.ready?'Armed':s.status):active?'Centering':'Paused')
  }
}
function help(){
  world.brake()
  disarm()
  if(guide.open)guide.close()
  else guide.showModal()
}
async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{message('Fullscreen unavailable','Use the window controls to expand the view.')}
}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.onclick=()=>select(b.dataset.view as View))
document.querySelectorAll<HTMLButtonElement>('[data-lab]').forEach(b=>b.onclick=()=>switchLab(b.dataset.lab as Lab))
picker.onchange=()=>{reset();picker.blur()}
station.onchange=()=>{disarm();world.reset(Number(station.value));station.blur()}
el('hand').onclick=switchHand
el('camera').onclick=start
el('help').onclick=help
guide.querySelector('button')!.onclick=help
el('expand').onclick=fullscreen
if(!document.fullscreenEnabled)el('expand').hidden=true
el('reset').onclick=reset
canvas.onclick=e=>{
  if(mode!=='demo'||world.dragging||lab==='flight'||!details?.aiming)return
  unlockSound()
  world.pointAt(e.offsetX,e.offsetY)
  tap=true
}
window.addEventListener('pagehide',stop)
window.addEventListener('blur',disarm)
window.addEventListener('keyup',event=>{if(event.key.toLowerCase()==='z')zoom=false})
let keyFocus=false
window.addEventListener('pointerdown',()=>keyFocus=false)
window.addEventListener('keydown',event=>{
  if(event.key==='Tab')keyFocus=true
  if(event.repeat||event.altKey||event.ctrlKey||event.metaKey)return
  const key=event.key.toLowerCase()
  if(key==='h')help()
  if(guide.open)return
  if(['1','2','3'].includes(key))select((['follow','eyes','orbit'] as const)[Number(key)-1])
  if(event.target===picker||event.target===station)return
  if(key==='f')void fullscreen()
  if(key==='r')reset()
  if(key==='j')switchHand()
  if(key==='z'&&view==='eyes')zoom=true
  if(key===' '&&lab!=='flight'&&details?.aiming){
    // Keyboard users can still activate focused controls with Enter.
    if(event.target instanceof HTMLButtonElement&&event.target.matches(':focus-visible')&&keyFocus)return
    event.preventDefault()
    unlockSound()
    tap=true
  }
})
Object.assign(window,{
  render_game_to_text:()=>JSON.stringify({mode,view,lab,hand,active,ready,armed:signal.ready,firing:signal.down,zoom,
    motion:mode==='demo'?lab==='flight'?'Flight':picker.options[demoKind].text:undefined,
    axes:'+X right, +Y up, -Z ahead in metres',visible,rate,latency,stale,...travel,...details,
    hint:notice.hidden?el('hint').textContent:notice.innerText}),
  advanceTime:(ms:number)=>{
    const n=Math.max(1,Math.round(ms/(1000/60)))
    for(let i=0;i<n;i++)update(ms/1000/n)
    draw()
  }
})
const initial=params.get('lab')
if(initial==='pulse'||initial==='flight')lab=initial
const first=params.get('view')
select(first==='eyes'||first==='orbit'?first:'follow')
controls()
reset()
let then=performance.now()
function animate(now:number){
  const dt=Math.min(.075,(now-then)/1000)
  if(dt>0 && !document.hidden){
    then=now
    if(!guide.open)update(dt)
    draw()
  }else if(document.hidden)then=now
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
