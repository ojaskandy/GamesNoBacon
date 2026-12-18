import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { createAvatar } from '../src/studio/avatar'
import { measure } from '../src/studio/geometry'
import { Presentation } from '../src/studio/presentation'
import { sample } from '../src/studio/sample'
import { LEASE } from '../src/studio/tracker'
import type { Pose } from '../src/studio/types'

const neutral = () => sample(0,0).pose
const rms = (values:number[]) => Math.sqrt(values.reduce((s,v)=>s+v*v,0)/values.length)
const diff = (values:number[]) => values.slice(1).map((v,i)=>v-values[i])

function hand(pose:Pose, side:'left'|'right') {
  const wrist = pose.joints[side === 'left' ? 15 : 16]
  pose[side] = Array.from({length:21},(_,i)=>({
    ...wrist, x:wrist.x+(i === 0 ? 0 : (Math.floor((i-1)/4)-2)*.019),
    y:wrist.y+(i === 0 ? 0 : .08+.023*((i-1)%4)), z:wrist.z-.001*i,
  }))
}

describe('camera presentation timing',()=>{
  it.each([10,15,20,30])('turns uneven %i Hz input into continuous bounded movement',rate=>{
    const path = new Presentation()
    const pose = neutral()
    const positions:number[] = [], reference:number[] = []
    let captured = 0, i = 0, delivered = 43, newest = 0
    for (let t=43;t<3000;t+=1000/60) {
      while(delivered<=t) {
        const before = path.sample(delivered)
        newest = captured/1000
        path.push(pose,newest,captured,delivered)
        if(before) expect(path.sample(delivered)!.side).toBeCloseTo(before.side,10)
        captured += 1000/rate
        delivered = captured+43+[0,8,-11,13,-4,-8,5][++i%7]
      }
      const side = path.sample(t)!.side
      expect(side).toBeLessThanOrEqual(newest+1e-9)
      positions.push(side)
      reference.push(newest)
    }
    const speed = diff(positions.slice(12))
    expect(Math.min(...speed)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...speed)).toBeLessThan(.027)
    expect(rms(diff(speed))).toBeLessThan(.25*rms(diff(diff(reference.slice(12)))))
    expect(newest-positions.at(-1)!).toBeLessThan(.135)
  })

  it('paces abrupt switches between 10 and 30 Hz across 120 Hz draws',()=>{
    const path = new Presentation(), pose = neutral()
    const positions:number[] = []
    const gaps = [33,66,100,50,33,100], delays = [0,-14,9,-8,16,-4,-2]
    let i = 0, captured = 0, delivered = 55
    for (let now=55;now<5000;now+=1000/120) {
      while(delivered<=now) {
        path.push(pose,captured/1000,captured,delivered)
        captured += gaps[i%gaps.length]
        delivered = captured+55+delays[i++%delays.length]
      }
      positions.push(path.sample(now)!.side)
    }
    const speed = diff(positions.slice(20)).map(d=>120*d)
    expect(Math.max(...speed)).toBeLessThan(1.25)
    expect(speed.filter(v=>v<.001).length/speed.length).toBeLessThan(.02)
    expect(rms(diff(speed))).toBeLessThan(.12)
  })

  it('preserves the displayed pose on a burst and settles without overshooting after a reversal',()=>{
    const path = new Presentation()
    const a = neutral(), b = neutral()
    b.joints[16].x += .31
    path.push(a,0,0,16)
    path.push(b,.4,50,118)
    const pivot = path.sample(131)!
    path.push(a,-.25,110,131)
    expect(path.sample(131)!.side).toBeCloseTo(pivot.side,10)
    const values = Array.from({length:19},(_,i)=>path.sample(131+i*9)!.side)
    expect(Math.max(...values)).toBeLessThanOrEqual(pivot.side+1e-9)
    expect(Math.min(...values)).toBeGreaterThanOrEqual(-.25-1e-9)
    expect(values.at(-1)).toBeCloseTo(-.25,10)
  })

  it('drops stale, malformed and out-of-order samples, resets cleanly after a camera gap',()=>{
    const path = new Presentation()
    const pose = neutral()
    expect(path.sample(0)).toBeUndefined()
    path.push(pose,1,0,40)
    path.push(pose,42,0,44)
    path.push(pose,42,-1,60)
    path.push(pose,42,20,19)
    path.push(pose,42,21,32)
    path.push(pose,NaN,22,70)
    path.push({...pose,joints:[]},42,23,71)
    const broken = neutral()
    broken.joints[10].x = NaN
    path.push(broken,42,24,72)
    expect(path.sample(90)!.side).toEqual(1)
    expect(path.sample(LEASE+1)).toBeUndefined()
    path.push(pose,2,500,550)
    expect(path.sample(550)!.side).toEqual(2)
    path.reset()
    expect(path.sample(555)).toBeUndefined()
    path.push(pose,3,10,11)
    expect(path.sample(11)!.side).toEqual(3)
  })
})

describe('head and shoulder stability',()=>{
  it('attenuates depth, pitch and turn chatter without losing a quick lean and nod',()=>{
    const path = new Presentation()
    const baseline = measure(neutral())
    const input:number[][] = [[],[],[]], shown:number[][] = [[],[],[]]
    const values = (pose:Pose)=>{
      const m = measure(pose)
      return [m.eyes.z-baseline.eyes.z,m.pitch-baseline.pitch,m.turn-baseline.turn]
    }
    for (let i=0;i<40;i++) {
      const p = neutral()
      const sign = i%2 ? 1 : -1
      for(let k=0;k<11;k++) p.joints[k].z+=sign*.018
      p.joints[0].y+=sign*.004
      p.joints[11].z+=sign*.008
      p.joints[12].z-=sign*.008
      path.push(p,0,i*50,35+i*50)
      if(i<10)continue
      values(p).forEach((v,k)=>input[k].push(v))
      values(path.sample(84+i*50)!.pose).forEach((v,k)=>shown[k].push(v))
    }
    for(let i=0;i<3;i++) expect(rms(shown[i])).toBeLessThan(.46*rms(input[i]))
    const lean = sample(3,Math.PI/2.8).pose
    lean.joints[0].y+=.043
    path.push(lean,0,2000,2035)
    const target = measure(lean)
    const actual = measure(path.sample(2095)!.pose)
    expect(actual.lean).toBeCloseTo(target.lean,2)
    expect(actual.pitch).toBeCloseTo(target.pitch,1)
    expect(actual.pitch).toBeGreaterThan(.24)
  })
})

describe('hand transitions',()=>{
  it('anchors fingers to the displayed wrist and fades acquisition and loss independently of confidence',()=>{
    const path = new Presentation()
    const p = neutral()
    hand(p,'left')
    const source = structuredClone(p)
    path.push(neutral(),0,0,23)
    path.push(p,0,64,89)
    expect(path.sample(89)!.pose.left).toHaveLength(0)
    expect(path.sample(143)!.pose.handBlend!.left).toBeCloseTo(.5,5)
    expect(path.sample(212)!.pose.handBlend!.left).toEqual(1)
    const lost = neutral()
    lost.joints[15].x+=.21
    lost.joints[15].visibility=.1
    path.push(lost,0,202,225)
    const fade = path.sample(262)!.pose
    expect(fade.left[0].x).toBeCloseTo(fade.joints[15].x)
    expect(fade.left[8].visibility).toBe(0)
    expect(fade.joints[15].visibility).toBe(.1)
    expect(fade.handBlend!.left).toBeGreaterThan(0)
    expect(fade.handBlend!.left).toBeLessThan(1)
    expect(fade.right).toHaveLength(0)
    expect(path.sample(355)!.pose.left).toHaveLength(0)
    expect(p).toEqual(source)
  })

  it('uses the indicated attachment hand, allows an independent support hand and honors measured tips without a mount',()=>{
    const rig = createAvatar()
    const pose = neutral()
    hand(pose,'left')
    hand(pose,'right')
    const grip = measure(pose).grip!
    const mount = {...grip,hand:'right' as const,braced:false}
    const tips = rig.root.getObjectsByProperty('name','Fingertip')
    const end = (index:number) => tips[index].localToWorld(new Vector3(0,.03,0))
    rig.update(pose,false,true)
    expect(end(6).distanceTo(pose.right[8])).toBeLessThan(1e-6)
    rig.update(pose,true,true,mount)
    expect(end(6).distanceTo(pose.right[8])).toBeGreaterThan(.05)
    expect(end(1).distanceTo(pose.left[8])).toBeLessThan(1e-6)
    rig.update(pose,true,true,{...mount,braced:true})
    expect(end(1).distanceTo(pose.left[8])).toBeGreaterThan(.05)
    rig.update(pose,true,true,{...mount,hand:'left'})
    expect(end(1).distanceTo(pose.left[8])).toBeGreaterThan(.05)
    expect(end(6).distanceTo(pose.right[8])).toBeLessThan(1e-6)
    rig.update(pose,true,false,mount)
    expect(end(6).distanceTo(pose.right[8])).toBeLessThan(1e-6)
  })
})
