import { describe, it, expect } from 'vitest'
import { sample } from '../src/studio/sample'
import { Trigger } from '../src/studio/trigger'
import type { Joint } from '../src/studio/types'

type Mode='trainer'|'pulse'
type Hand='left'|'right'
type Gesture='open'|'pinch'|'fist'|'together'

function pose(gesture:Gesture,hand:Hand='right',scale=1){
  const p=sample(0,0).pose
  const sign=hand==='right'?1:-1
  const wrist=p.joints[hand==='right'?16:15]
  wrist.x=.18*sign
  const point=(x:number,y:number,z=0):Joint=>({
    x:wrist.x+x*sign*scale,y:wrist.y+y*scale,z:wrist.z+z*scale,visibility:1,
  })
  const h=p[hand]=[wrist,point(-.025,.03),point(-.055,.05),point(-.075,.06),point(-.09,.07)]
  for(let finger=0;finger<4;finger++){
    const x=(finger-1.5)*.024
    const spread=gesture==='together'?1:1.9
    h.push(point(x,.09),point(x,.125))
    if(gesture==='fist')h.push(point(x,.105,-.032),point(x,.077,-.025))
    else h.push(point(x*1.2,.147),point(x*spread,.165))
  }
  if(gesture==='pinch')h[4]={...h[8]}
  return p
}

function rig(mode:Mode='trainer',hand:Hand='right',hz=15,scale=1){
  const trigger=new Trigger()
  let now=0
  function frame(p=pose('open',hand,scale),dt=1000/hz){
    return trigger.update(p,hand,mode,now+=dt)
  }
  function hold(g:Gesture,seconds=.3){
    return Array.from({length:Math.ceil(seconds*hz)},()=>frame(pose(g,hand,scale)))
  }
  return {trigger,frame,hold}
}

describe('camera trigger',()=>{
  it('requires a visible opening, holds either trainer gesture and releases immediately',()=>{
    for(const hz of [8,15,30,60])for(const hand of ['left','right'] as const){
      for(const scale of [.78,1.17])for(const g of ['pinch','fist'] as const){
        const {frame,hold}=rig('trainer',hand,hz,scale)
        expect(hold(g).some(x=>x.down)).toBe(false)
        expect(hold('open').at(-1)?.ready).toBe(true)
        const firing=hold(g)
        expect(firing[0].down).toBe(false)
        expect(firing.slice(-2).every(x=>x.down)).toBe(true)
        expect(frame().down).toBe(false)
      }
    }
  })

  it('pulse charges with spread fingers and blasts only once per fist',()=>{
    const {hold}=rig('pulse')
    expect(hold('together').some(x=>x.ready)).toBe(false)
    for(let i=0;i<3;i++){
      expect(hold('open').at(-1)?.ready).toBe(true)
      expect(hold('pinch').some(x=>x.down)).toBe(false)
      expect(hold('fist',1.5).filter(x=>x.down)).toHaveLength(1)
    }
  })

  it('rejects a one-frame twitch, a pinch separated in depth and incomplete fingers',()=>{
    const {hold,frame}=rig()
    hold('open')
    expect(frame(pose('pinch')).down).toBe(false)
    const deep=pose('pinch')
    deep.right[4].z+=.08
    expect(frame(deep).down).toBe(false)
    const partial=pose('pinch')
    partial.right.pop()
    expect(frame(partial).ready).toBe(false)
    expect(hold('pinch').some(x=>x.down)).toBe(false)
  })

  it('stops immediately on lost detail, sunken or overlapping wrists, bad samples and stale time',()=>{
    for(const reason of ['detail','hide','low','fused','nan','gap','duplicate','backwards']){
      const {frame,hold}=rig()
      hold('open')
      expect(hold('fist').at(-1)?.down).toBe(true)
      const p=pose('fist')
      if(reason==='detail')p.right=[]
      if(reason==='hide')p.right[8].visibility=.01
      if(reason==='low')p.joints[16].y-=.45
      if(reason==='fused')p.joints[15]={...p.joints[16]}
      if(reason==='nan')p.right[5].z=NaN
      const dt=reason==='gap'?350:reason==='duplicate'?0:reason==='backwards'?-1:50
      expect(frame(p,dt),reason).toMatchObject({ready:false,down:false})
      expect(hold('fist').some(x=>x.down)).toBe(false)
    }
  })

  it('rejects hanging hands and arm swings even with a clear gesture',()=>{
    for(const kind of [1,2])for(const hand of ['left','right'] as const){
      const {frame}=rig('trainer',hand)
      for(let n=0;n<60;n++){
        const p=sample(kind,n/15).pose
        const h=pose(n%10<5?'open':'fist',hand)[hand]
        const wrist=p.joints[hand==='right'?16:15]
        p[hand]=h.map(j=>({
          x:j.x-h[0].x+wrist.x,y:j.y-h[0].y+wrist.y,z:j.z-h[0].z+wrist.z,visibility:1,
        }))
        expect(frame(p).down).toBe(false)
      }
    }
  })

  it('arms in front of the chest and then allows aiming out to either side',()=>{
    for(const hand of ['left','right'] as const){
      const {frame,hold}=rig('trainer',hand)
      const wide=(gesture:Gesture)=>{
        const p=pose(gesture,hand)
        for(const point of p[hand])point.x+=hand==='right'?.12:-.12
        return p
      }
      for(let i=0;i<6;i++)expect(frame(wide('open')).ready).toBe(false)
      expect(frame(wide('fist')).down).toBe(false)
      expect(hold('open').at(-1)?.ready).toBe(true)
      expect(frame(wide('open')).ready).toBe(true)
      frame(wide('fist'))
      expect(frame(wide('fist')).down).toBe(true)
    }
  })

  it('never transfers arming across hands, modes or sessions',()=>{
    for(const reason of ['mode','hand','reset']){
      const {trigger,hold}=rig()
      expect(hold('open').at(-1)?.ready).toBe(true)
      if(reason==='reset')trigger.reset()
      const hand=reason==='hand'?'left':'right'
      for(const t of [400,470,540]){
        const s=trigger.update(pose('fist',hand),hand,reason==='mode'?'pulse':'trainer',t)
        expect(s).toMatchObject({ready:false,down:false})
      }
    }
  })
})
