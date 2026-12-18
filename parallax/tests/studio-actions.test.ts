import { afterEach, describe, expect, it, vi } from 'vitest'
import { Quaternion, Scene, Vector3 } from 'three'
import { aim, discs, settle, type Actions, type Lab } from '../src/studio/aim'
import { createCourse, Flight } from '../src/studio/flight'
import { Cover, measure } from '../src/studio/geometry'
import { blocks } from '../src/studio/room'
import { StrideView } from '../src/studio/pose-lab'
import { sample } from '../src/studio/sample'
import { createTrainer } from '../src/studio/trainer'
import { createWorld } from '../src/studio/world'

// Keep the actual scene, simulation, hit tests and lap clock. Only stub
// drawing and the expensive decorative room mesh in this Node suite.
vi.mock('three',async original=>({
  ...await original<typeof import('three')>(),
  WebGLRenderer:class {
    shadowMap={}
    setPixelRatio(){}
    setSize(){}
    render(){}
  },
  PMREMGenerator:class {fromScene(){return {texture:null}} dispose(){}}
}))
vi.mock('../src/studio/room',async original=>({
  ...await original<typeof import('../src/studio/room')>(),
  buildRoom(){}
}))
afterEach(()=>vi.unstubAllGlobals())

function testWorld(){
  vi.stubGlobal('ResizeObserver',class {observe(){}})
  vi.stubGlobal('devicePixelRatio',1)
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>({
    createRadialGradient:()=>({addColorStop(){}}),fillRect(){},
  })})})
  const canvas={clientWidth:1280,clientHeight:720} as HTMLCanvasElement
  return createWorld(canvas,()=>{})
}

const spawn=new Vector3(0,0,4)
const eyes=new Vector3(0,1.65,3.85)
const room=new Cover(blocks)

function stance(){
  const p=sample(0,0).pose
  const j=p.joints
  Object.assign(j[16],{x:.13,y:j[12].y-.073})
  return p
}
function action(lab:Lab,now:number,held=false):Actions{
  return {lab,hand:'right',armed:true,held,now,demo:false}
}

describe('wrist aim and disc selection',()=>{
  it('preserves the chosen wrist and direction as the supporting hand moves',()=>{
    const p=stance()
    const right=aim(p,'right','trainer')!
    expect(right.braced).toBe(true)
    expect(right.axis.distanceTo(new Vector3(0,0,-1))).toBeLessThan(1e-6)
    const left=aim(p,'left','trainer')!
    expect(left.rear.distanceTo(p.joints[15])).toBe(0)
    expect(left.axis.x).toBeGreaterThan(right.axis.x)
    expect(aim(p,'right','pulse')?.braced).toBe(false)
    expect(aim(p,'right','flight')).toBeUndefined()
    p.joints[15].visibility=0
    const solo=aim(p,'right','trainer')!
    expect(solo.braced).toBe(false)
    expect(solo.axis).toEqual(right.axis)
    expect(aim(p,'left','trainer')).toBeUndefined()
    p.joints[16].x+=.14
    p.joints[16].y+=.08
    const moved=aim(p,'right','trainer')!
    expect(moved.axis.x).toBeGreaterThan(.2)
    expect(moved.axis.y).toBeGreaterThan(.1)
    p.joints[16].y=p.joints[12].y-.27
    expect(aim(p,'right','trainer')).toBeUndefined()
    expect(aim(p,'right','trainer',true)).toBeDefined()
    p.joints[16].y-=.2
    expect(aim(p,'right','trainer',true)).toBeUndefined()
  })

  it('stabilizes a selected disc through small vertical drift and releases on a large move',()=>{
    const grip=aim(stance(),'right','trainer')!
    const k=settle(grip,eyes,spawn,0,room,-1)
    expect(k).toBe(4)
    const emitter=grip.rear.clone().add(spawn).add(new Vector3(0,.08,0))
    const center=discs[k].clone().sub(emitter).normalize()
    expect(grip.axis.angleTo(center)).toBeCloseTo(0)
    const drift=(angle:number,held:number)=>{
      grip.axis.copy(center).applyAxisAngle(new Vector3(1,0,0),angle)
      return settle(grip,eyes,spawn,0,room,held)
    }
    expect(drift(.15,-1)).toBe(-1)
    expect(drift(.15,k)).toBe(k)
    expect(drift(.38,k)).toBe(-1)
  })

  it('keeps manual aim in local coordinates after turning and checks both sightlines',()=>{
    const grip=aim(stance(),'right','trainer')!
    const heading=.37,up=new Vector3(0,1,0)
    const disc=discs[1]
    const emitter=grip.rear.clone().applyAxisAngle(up,heading).add(spawn).add(new Vector3(0,.08,0))
    const peek=new Vector3(-.75,1.65,3.9)
    expect(settle(grip,peek,spawn,heading,room,-1,disc)).toBe(1)
    const ray=grip.axis.clone().applyAxisAngle(up,heading)
    expect(ray.angleTo(disc.clone().sub(emitter))).toBeCloseTo(0)
    for(const origin of [peek,emitter]){
      const {x,z}=origin.clone().lerp(disc,.20)
      const obstacle=new Cover([{x,z,w:.10,h:2,d:.05}])
      expect(settle(grip,peek,spawn,heading,obstacle,1,disc)).toBe(-1)
    }
  })
})

describe('shared beam, hits and cover',()=>{
  function range(lab:Lab,cover=room){
    const trainer=createTrainer(new Scene(),cover)
    const pose=stance(),hip=measure(pose).hip.add(spawn)
    const grip=aim(pose,'right',lab)!
    settle(grip,eyes,spawn,0,cover,-1)
    function frame(now:number,held:boolean,visible=true){
      const status=trainer(visible?grip:undefined,hip,spawn,new Quaternion(),action(lab,now,held))
      return {status,...trainer.read()}
    }
    return {frame,trainer,grip}
  }
  it('repeats while held, stops on release or loss and resets every counter',()=>{
    const {frame,trainer}=range('trainer')
    expect(frame(0,false)).toMatchObject({status:'On target',shots:0,hits:0})
    expect(frame(20,true)).toMatchObject({shots:1,hits:1,hit:20})
    expect(frame(80,true).shots).toBe(1)
    expect(frame(220,true)).toMatchObject({shots:2,hits:2})
    expect(frame(500,false).shots).toBe(2)
    expect(frame(900,true,false)).toMatchObject({shots:2,hits:2,point:undefined})
    expect(frame(1000,true).point!.distanceTo(discs[4])).toBeLessThan(.01)
    trainer.reset()
    expect(trainer.read()).toMatchObject({shots:0,hits:0,point:undefined,hit:-Infinity,burst:-Infinity})
  })

  it('sends a single pulse per press even when the same capture renders repeatedly',()=>{
    const {frame}=range('pulse')
    const first=frame(10,true)
    expect(first).toMatchObject({status:'On target',shots:1,hits:1})
    expect(first.point!.distanceTo(discs[4])).toBeLessThan(.05)
    expect(frame(400,true)).toMatchObject({shots:1,hits:1,burst:10})
    expect(frame(550,false).shots).toBe(1)
    expect(frame(600,true)).toMatchObject({shots:2,hits:2,burst:600})
  })

  it.each(['trainer','pulse'] as const)('reports a %s hit and clears the reticle when the body is lost',lab=>{
    const world=testWorld()
    const p=stance()
    world.choose('eyes')
    world.reset()
    const hit=world.render(p,true,true,action(lab,20,true))
    expect(hit).toMatchObject({shots:1,hits:1,aiming:true,hitFlash:true,shotFlash:true})
    expect(hit.reticle!.x).toBeGreaterThan(0)
    expect(hit.reticle!.x).toBeLessThan(1)
    const lost=world.render(p,false,false,action(lab,400,true))
    expect(lost).toMatchObject({shots:1,hits:1,aiming:false,reticle:undefined,shotFlash:false,hitFlash:false})
    world.reset()
    expect(world.render(p,true,true,action(lab,500))).toMatchObject({shots:0,hits:0})
  })

  it.each(['trainer','pulse'] as const)('blocks %s at the muzzle and counts an intervening wall as a miss',lab=>{
    const wall=(z:number)=>new Cover([{x:0,z,w:3,d:.04,h:2.5}])
    const close=range(lab,wall(3.61))
    expect(close.frame(0,true)).toMatchObject({status:'Behind cover',shots:0,hits:0,point:undefined})
    const result=range(lab,wall(1)).frame(0,true)
    expect(result).toMatchObject({shots:1,hits:0})
    expect(result.point!.z).toBeCloseTo(1.02)
  })
})

function wings(lean=0,lift=0){
  const p=stance()
  for(const i of [0,1]){
    const shoulder=p.joints[11+i],wrist=p.joints[15+i]
    shoulder.x+=lean
    wrist.x=shoulder.x+(i===0?-.52:.52)
    wrist.y=shoulder.y+lift
  }
  return p
}

describe('flight and gate scoring',()=>{
  it('requires a continuous spread, steers both ways, adjusts altitude and lands on release',()=>{
    const f=new Flight(),p=wings()
    for(let i=0;i<4;i++)f.update(p,.05)
    expect(f.active).toBe(false)
    p.joints[15].visibility=0
    f.update(p,.05)
    p.joints[15].visibility=1
    for(let i=0;i<4;i++)f.update(p,.05)
    expect(f.active).toBe(false)
    for(let i=0;i<24;i++)f.update(p,.05)
    expect(f.active).toBe(true)
    expect(f.height).toBeCloseTo(1.45,2)
    expect(f.speed).toBeGreaterThan(3.4)
    const right=wings(.22,.15),left=wings(-.22,-.15)
    for(let i=0;i<20;i++)f.update(right,.05)
    expect(f.update(right,.05)).toBeGreaterThan(.4)
    expect(f.height).toBeGreaterThan(1.8)
    for(let i=0;i<32;i++)f.update(left,.05)
    expect(f.update(left,.05)).toBeLessThan(-.4)
    expect(f.height).toBeLessThan(1.1)
    const landed=stance()
    f.update(landed,.05)
    expect(f.active).toBe(false)
    expect(f.speed).toBe(0)
    expect(f.height).toBeGreaterThan(0)
    for(let i=0;i<30;i++)f.update(landed,.05)
    expect(f.height).toBe(0)
    f.reset()
    expect(f.update(p,.05)).toBe(0)
    expect(f.roll).toBe(0)
  })

  it('scores each crossing once, preserves a missed gate and clears for another lap',()=>{
    const course=createCourse(new Scene())
    const cross=(z:number,x=0)=>course.update(true,new Vector3(x,1.48,z))
    expect(course.update(false,new Vector3(0,1.48,-10))).toBe(0)
    expect(cross(.31)).toBe(0)
    expect(cross(.29)).toBe(1)
    expect(cross(0)).toBe(1)
    expect(cross(-4.4,-1)).toBe(1)
    expect(cross(-4.5)).toBe(1)
    expect(cross(-9.8)).toBe(2)
    course.reset()
    expect(cross(4)).toBe(0)
    expect(cross(0)).toBe(1)
  })

  it('flies through all three gates in the world before starting the next lap',()=>{
    const world=testWorld()
    world.reset()
    const pose=wings()
    let now=0
    function step(){
      world.simulate(.05,pose,0,0,'flight')
      return world.render(pose,true,true,action('flight',now+=50))
    }
    const start=step()
    expect(start.lap).toBe(0)
    expect(start.z).toBe(4)
    const path=Array.from({length:145},step)
    expect([...new Set(path.map(s=>s.gates))]).toEqual([0,1,2,3])
    const finish=path.find(s=>s.z< -12.5)!
    expect(finish).toMatchObject({gates:3,lap:0,gliding:true})
    const restart=path.find(s=>s.lap===1)
    expect(restart).toMatchObject({gates:0,z:4})
    expect(path.at(-1)!.z).toBeLessThan(4)
    expect(path.at(-1)!.lap).toBe(1)
  })
})

describe('forward motion between camera samples',()=>{
  it.each([30,60,120])('smooths travel at %i Hz without adding distance and discards it on loss',hz=>{
    const stride=new StrideView()
    let meters=0
    for(let i=0;i<hz;i++){
      meters+=stride.advance(1,1/hz)
      expect(meters).toBeLessThanOrEqual((i+1)/hz)
    }
    expect(meters).toBeGreaterThan(.92)
    for(let i=0;i<hz;i++)meters+=stride.advance(0,1/hz)
    expect(meters).toBeCloseTo(1,6)
    expect(stride.advance(5,1/hz)).toBeLessThan(5/hz)
    stride.reset()
    expect(stride.advance(0,1/hz)).toBe(0)
  })
})
