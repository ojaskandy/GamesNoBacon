import { describe, it, expect } from 'vitest'
import { Vector3, Scene } from 'three'
import type { DeliveredFrame } from '../src/camera-timing'
import { BodyTracker } from '../src/studio/tracker'
import { sample } from '../src/studio/sample'
import { measure, Cover } from '../src/studio/geometry'
import { Gait } from '../src/studio/gait'
import { createTrainer } from '../src/studio/trainer'
import { blocks } from '../src/studio/room'
import { Quaternion } from 'three'

function frame(time:number,kind=0,phase=0,dx=0):DeliveredFrame{
  const j=sample(kind,phase).pose.joints
  const raw=j.map(({x,y,z})=>({x:.5-(x+dx)/3.2,y:.91-y/2.4,z:z/3.2,visibility:1}))
  const world=j.map(({x,y,z})=>({x:-x,y:-y,z,visibility:1}))
  return {time:time+38,capturedAt:time,sourceWidth:960,sourceHeight:720,poses:[raw],worlds:[world],hands:[]}
}
function lock(tracker:BodyTracker){
  for(let i=0;i<=16;i++)tracker.update(frame(i*50))
  expect(tracker.progress).toBe(1)
}

describe('full body studio tracking',()=>{
  it('does not bake a squat into the standing calibration',()=>{
    const t=new BodyTracker()
    for(let i=0;i<20;i++)expect(t.update(frame(i*50,4,Math.PI/2.55))).toBeUndefined()
    expect(t.progress).toBe(0)
    for(let i=21;i<=40;i++)t.update(frame(i*50))
    expect(t.progress).toBe(1)
    const full=t.update(frame(2050))!
    const low=t.update(frame(2150,4,Math.PI/2.55))!
    expect(measure(full.pose).eyes.y).toBeCloseTo(1.615,1)
    expect(measure(low.pose).eyes.y).toBeLessThan(1.3)
  })
  it('retains hip translation and independent spinal lean, including sign',()=>{
    const t=new BodyTracker()
    lock(t)
    const a=t.update(frame(950,3,Math.PI/2.8,.38))!
    expect(a.lateral).toBeCloseTo(.38,1)
    expect(measure(a.pose).lean).toBeGreaterThan(.5)
    const b=t.update(frame(1150,3,-Math.PI/2.8,-.33))!
    expect(b.lateral).toBeLessThan(-.26)
    expect(measure(b.pose).lean).toBeLessThan(-.5)
  })
  it('preserves both airborne feet and lands without translating',()=>{
    const t=new BodyTracker()
    lock(t)
    const leap=frame(900)
    for(const point of leap.poses[0])point.y-=.2/2.4
    const up=t.update(leap)!
    expect(up.pose.joints[27].y).toBeGreaterThan(.25)
    expect(up.pose.joints[28].y).toBeGreaterThan(.25)
    const down=t.update(frame(1030))!
    expect(down.pose.joints[27].y).toBeCloseTo(.085,2)
    expect(down.lateral).toBe(0)
  })
  it('assigns all 42 finger points to their measured wrists independent of detector order',()=>{
    const t=new BodyTracker()
    lock(t)
    const f=frame(900)
    for(const i of [16,15])f.hands.push(Array.from({length:21},(_,k)=>({...f.poses[0][i],y:f.poses[0][i].y-k*.003,z:-k*.001})))
    const {pose}=t.update(f)!
    expect(pose.left).toHaveLength(21)
    expect(pose.right).toHaveLength(21)
    expect(pose.left[0]).toEqual(pose.joints[15])
    expect(pose.right[0]).toEqual(pose.joints[16])
    expect(pose.left[20].y).toBeGreaterThan(pose.left[0].y)
    const missing=frame(1000)
    missing.poses[0][15].visibility=.1
    const hands=t.update(missing)!.pose
    expect(hands.left).toHaveLength(0)
    expect(measure(hands).grip).toBeUndefined()
  })
  it('accepts unset hand scores but still rejects individual occluded fingers',()=>{
    const t=new BodyTracker()
    lock(t)
    const f=frame(900)
    const fingers=Array.from({length:21},(_,k)=>({...f.poses[0][16],y:f.poses[0][16].y-k*.003,z:-k*.001,visibility:0}))
    f.hands=[fingers]
    expect(t.update(f)!.pose.right[8].visibility).toBe(1)
    fingers[0].visibility=1
    expect(t.update({...f,time:1038,capturedAt:1000})!.pose.right[8].visibility).toBe(0)
  })
  it('rejects stale, duplicated, malformed and multiple poses and requires a fresh stance after overlap',()=>{
    const t=new BodyTracker()
    lock(t)
    expect(t.update(frame(800))).toBeUndefined()
    expect(t.update({...frame(900),time:1300})).toBeUndefined()
    const broken=frame(1400)
    broken.worlds![0][14].x=NaN
    expect(t.update(broken)).toBeUndefined()
    const pair=frame(1500)
    pair.poses.push(pair.poses[0])
    expect(t.update(pair)).toBeUndefined()
    expect(t.update(frame(1550))?.calibrated).toBe(false)
  })
  it('replays a full capture pipeline at 20 Hz with speed driven by foot rhythm',()=>{
    const peaks=[1,2].map(kind=>{
      const t=new BodyTracker(),g=new Gait()
      lock(t)
      g.update(t.update(frame(850))!.pose.joints,850)
      let peak=0
      for(let n=1;n<=76;n++){
        const now=850+50*n
        const body=t.update(frame(now,kind,n/20))!
        peak=Math.max(peak,g.update(body.pose.joints,now).speed)
      }
      return peak
    })
    expect(peaks[0]).toBeGreaterThan(.5)
    expect(peaks[1]).toBeGreaterThan(peaks[0]*2)
  })
})

describe('physical cover',()=>{
  it('catches thin walls and lets the eye clear low obstacles',()=>{
    const c=new Cover(blocks)
    const pos=new Vector3(1.75,0,4)
    c.move(pos,new Vector3(0,0,-5))
    expect(pos.z).toBeGreaterThan(2.38)
    expect(pos.z).toBeLessThan(2.63)
    const ray=new Vector3(0,0,-1)
    expect(c.distance(new Vector3(1.75,1.12,4),ray,5)).toBeCloseTo(1.62)
    expect(c.distance(new Vector3(1.75,1.62,4),ray,5)).toBe(5)
  })
  it('can see over a wall while the two-hand trainer stays blocked',()=>{
    const c=new Cover([{x:0,z:-.59,w:3,d:.08,h:1.58}])
    const {grip,eyes,hip}=measure(sample(0,0).pose)
    expect(grip).toBeDefined()
    const trainer=createTrainer(new Scene(),c)
    expect(c.distance(eyes,new Vector3(0,0,-1),3)).toBe(3)
    expect(trainer(grip,hip,new Vector3(),new Quaternion())).toBe('Behind cover')
    expect(trainer(undefined,hip,new Vector3(),new Quaternion())).toBe('Free hands')
  })
})
