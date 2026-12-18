import { describe, expect, it } from 'vitest'
import { Gait } from '../src/studio/gait'
import type { Joint, Travel } from '../src/studio/types'

type Options = { crouch?: number; sway?: number; side?: number; scale?: number }
function pose(left = 0, right = 0, {crouch = 0, sway = 0, side = 0, scale = 1}: Options = {}) {
  const p: Joint[] = Array.from({length:33}, () => ({x:0, y:0, z:0, visibility:0}))
  const point = (x: number, y: number, z: number) => ({x:x*scale, y:y*scale, z:z*scale, visibility:1})
  for (const i of [0,1]) {
    const sign = i ? 1 : -1
    const rise = i ? right : left
    const x = sign * .115 - sway + side * sign
    p[23+i] = point(.095*sign, .93-crouch, 0)
    p[25+i] = point(x*.8, .49+rise*.51-crouch*.4, -.015-rise*.8-crouch*.62)
    p[27+i] = point(x, .083+rise, .04+rise*.32)
    p[29+i] = point(x, .01+rise*1.13, .105+rise*.37)
    p[31+i] = point(x, .01+rise*.76, -.155+rise*.27)
  }
  return p
}

function simulation(hz = 20, scale = 1) {
  const gait = new Gait()
  let t = 0
  const tick = (points = pose(0,0,{scale}), dt = 1000/hz) => gait.update(points, t+=dt)
  const hold = (points: Joint[], frames: number) => Array.from({length:frames}, () => tick(points))
  const march = (rate: number, height: number, steps: number, start = 0) =>
    Array.from({length:Math.round(steps * hz / rate)}, (_, i) => {
      const phase = i * rate / hz
      const lift = height * Math.sin(Math.PI * (phase % 1))
      const right = (Math.floor(phase) + start) % 2
      const options = {scale, sway:.04*Math.sin(Math.PI*phase)}
      return tick(pose(right ? 0 : lift, right ? lift : 0, options))
    })
  tick()
  return {tick,hold,march,gait}
}

const idle = {speed:0, cadence:0, side:0}
const peak = (samples: Travel[]) => Math.max(...samples.map(t => t.speed))
const lastMoving = (samples: Travel[]) => samples.findLast(t => t.speed>0)!

describe('studio locomotion', () => {
  it.each([10, 12, 20, 30, 60])('scales from short steps to a run at %i Hz', hz => {
    const stroll = simulation(hz).march(1, .029, 8)
    const walk = simulation(hz).march(1.8, .085, 10)
    const run = simulation(hz).march(3.3, .185, 16)
    for (const [samples, steps, cadence] of [[stroll,8,1],[walk,10,1.8],[run,16,3.3]] as const) {
      expect(lastMoving(samples).steps).toBe(steps)
      expect(lastMoving(samples).cadence).toBeCloseTo(cadence, 0)
      expect(samples.every(t => t.speed>=0 && t.speed<=5.15 && t.side===0)).toBe(true)
    }
    expect(peak(stroll)).toBeGreaterThan(.25)
    expect(peak(stroll)).toBeLessThan(.75)
    expect(peak(walk)).toBeGreaterThan(1.1)
    expect(peak(walk)).toBeLessThan(2)
    expect(peak(run)).toBeGreaterThan(4.5)
  })
  it('preserves running pace between contacts on a slow camera',()=>{
    const samples=simulation(10).march(10/3,.19,14)
    const active=samples.slice(15).filter(t=>!t.planted)
    expect(active.length).toBeGreaterThan(12)
    for(const sample of active) expect(sample.speed).toBeGreaterThan(4.5)
  })
  it('recognizes alternating 22 mm steps without needing a high knee',()=>{
    const samples=simulation(15).march(1.2,.022,8)
    expect(peak(samples)).toBeGreaterThan(.3)
    expect(lastMoving(samples).steps).toBe(8)
  })
  it('accepts shallow steps when the knee leads foot lift by one sample',()=>{
    const {tick}=simulation(12)
    let count=0
    for(let i=0;i<8;i++){
      tick()
      const p=pose(i%2?0:.022,i%2?.022:0)
      tick(p)
      p[25+i%2].y=.49
      p[25+i%2].z=-.015
      count=tick(p).steps
      tick(p)
      tick()
    }
    expect(count).toBe(8)
  })
  it('times steps by exposure, including uneven frame spacing and a skipped sample',()=>{
    const {tick}=simulation()
    let elapsed=0, latest:Travel | undefined
    for(let i=0;elapsed<5900;i++){
      const dt=[42,66,49,112,30,75][i%6]
      elapsed+=dt
      const wave=Math.sin(Math.PI*elapsed/500)
      const state=tick(pose(Math.max(wave,0)*.075,Math.max(-wave,0)*.075),dt)
      if(state.speed>0)latest=state
    }
    expect(latest!.steps).toBe(12)
    expect(latest!.cadence).toBeCloseTo(2,0)
  })
  it('waits for a standing baseline when a leg is already in the air',()=>{
    const gait=new Gait()
    for(let i=0;i<20;i++) expect(gait.update(pose(.17),i*60)).toMatchObject({...idle,steps:0})
    expect(gait.update(pose(),1200)).toMatchObject({...idle,planted:true})
  })
  it('brakes on the first flat frame and preserves the count until reset', () => {
    const {march,tick,hold,gait}=simulation()
    const moving=march(2,.1,6)
    expect(moving.at(-1)!.speed).toBeGreaterThan(1)
    expect(tick()).toMatchObject({...idle,steps:6,planted:true})
    for (const frame of hold(pose(),30)) expect(frame).toMatchObject({...idle,steps:6,planted:true})
    expect(peak(march(2,.1,1,1))).toBe(0)
    gait.reset()
    expect(tick()).toMatchObject({...idle,steps:0,planted:true})
  })
  it('walks after a wide, off-center calibration with one hidden heel',()=>{
    const {tick,march,gait}=simulation(15)
    gait.reset()
    const ready=pose(0,0,{side:.104,sway:.07})
    ready[29].visibility=.08
    expect(tick(ready)).toMatchObject({...idle,planted:true})
    expect(peak(march(1.25,.03,8))).toBeGreaterThan(.35)
    expect(tick()).toMatchObject({...idle,planted:true})
  })
  it('preserves the neutral stance when changing labs mid-step',()=>{
    const {march,tick,hold,gait}=simulation()
    march(2,.1,6)
    gait.restart()
    const wide=pose(.04,0,{side:.105})
    expect(tick(wide)).toMatchObject({...idle,steps:0})
    hold(pose(),8)
    expect(peak(march(2,.1,6))).toBeGreaterThan(1)
  })
  it('ignores one bad starting foot height and recognizes the following shuffle',()=>{
    const {gait,tick,march}=simulation(15)
    gait.reset()
    const tilted=pose()
    for(const index of [27,29,31])tilted[index].y+=.052
    expect(tick(tilted)).toMatchObject(idle)
    expect(tick()).toMatchObject(idle)
    const result=march(1.1,.028,8)
    expect(lastMoving(result).steps).toBe(8)
    expect(peak(result)).toBeLessThan(.85)
    expect(tick()).toMatchObject({...idle, planted:true})
  })
  it('keeps a confirmed rhythm through a single missed exposure only after a plant',()=>{
    const {tick,march}=simulation(20)
    march(2,.095,6)
    expect(tick([])).toMatchObject({...idle,steps:6})
    expect(tick(pose(.09))).toMatchObject({...idle,steps:6})
    expect(tick()).toMatchObject({...idle,planted:true})
    const resumed=march(2,.09,1)
    expect(peak(resumed)).toBeGreaterThan(.5)
    expect(resumed.at(-1)!.steps).toBe(7)
  })
  it('stays stopped while shifting weight after planting both feet',()=>{
    const {tick,march}=simulation()
    march(2,.09,6)
    expect(tick()).toMatchObject({...idle,planted:true})
    for(let i=0;i<50;i++){
      const p=pose(0,0,{sway:.06*Math.sin(i*.34)})
      expect(tick(p)).toMatchObject({...idle,steps:6})
    }
  })
  it('gives shorter steps less speed at the same frequency and smoothly accelerates', () => {
    const short = simulation().march(2.8,.032,10)
    const {march}=simulation()
    const walk=march(1.8,.075,8)
    const run=march(2.8,.17,14).filter(t=>t.speed>0)
    expect(peak(run)).toBeGreaterThan(peak(short)*2)
    expect(peak(run)).toBeGreaterThan(peak(walk)*2)
    for(let i=1;i<run.length;i++) expect(Math.abs(run[i].speed-run[i-1].speed)).toBeLessThan(1.1)
  })
  it('normalizes stride to leg size',()=>{
    const speeds=[.76,1,1.22].map(scale=>peak(simulation(24,scale).march(2,.082,8)))
    expect(speeds[0]).toBeCloseTo(speeds[2],4)
  })
  it('does not translate on one-foot stomps, knee holds, or rocking onto toes',()=>{
    const {hold,tick}=simulation()
    for(let i=0;i<10;i++) {
      for(const frame of hold(pose(.16),4)) expect(frame).toMatchObject({...idle,steps:0})
      tick()
    }
    for(const frame of hold(pose(.19),40)) expect(frame.speed).toBe(0)
    tick()
    for(let i=0;i<8;i++) {
      const foot=pose()
      foot[29+i%2].y+=.09
      foot[27+i%2].y+=.04
      foot[25+i%2].z-=.08
      for(const frame of hold(foot,5)) expect(frame.speed).toBe(0)
      tick()
    }
  })
  it('stops if a raised knee freezes mid-stride',()=>{
    const {march,hold,tick}=simulation()
    march(2,.1,6)
    const stopped=hold(pose(.12),25)
    expect(peak(stopped.slice(-12))).toBe(0)
    expect(tick(pose(0,.12))).toMatchObject(idle)
    expect(tick()).toMatchObject({...idle,planted:true})
  })
  it('rejects torso sway, crouching, jumping and lateral steps',()=>{
    const {tick}=simulation()
    for(let i=0;i<240;i++){
      const cycle=Math.sin(Math.PI*i/12)
      const up=Math.max(cycle,0)*.12
      const squat=pose(up,up,{sway:.1*cycle,crouch:.24*Math.max(0,-cycle)})
      expect(tick(squat)).toMatchObject({...idle,steps:0})
    }
    for(let i=0;i<160;i++){
      const wave=Math.sin(Math.PI*i/10)
      const leg=pose(Math.max(wave,0)*.1,Math.max(-wave,0)*.1,{side:.11*Math.abs(wave)})
      expect(tick(leg)).toMatchObject({...idle,steps:0})
    }
  })
  it('rejects small tracking noise and isolated spikes while allowing one hidden marker',()=>{
    const {tick}=simulation()
    for(let i=0;i<200;i++){
      const p=pose()
      for(let j=23;j<33;j++) p[j].y+=.008*Math.sin(i*3.4+j*2.2)
      if(i%11===0)expect(tick(pose(.12))).toMatchObject({...idle,steps:0})
      expect(tick(p)).toMatchObject({...idle,steps:0})
    }
    let speed=0
    for(let i=0;i<100;i++){
      const wave=Math.sin(Math.PI*i/10)
      const p=pose(Math.max(wave,0)*.08,Math.max(-wave,0)*.08)
      p[31].visibility=0
      speed=Math.max(speed,tick(p).speed)
    }
    expect(speed).toBeGreaterThan(1)
  })
  it.each(['missing','knee','foot','malformed','gap','duplicate'])('revokes travel on %s and waits for a plant', reason=>{
    const {march,tick,hold}=simulation()
    march(2,.11,6)
    const p=pose(.13)
    if(reason==='knee')p[26].visibility=.1
    if(reason==='foot')p[28].visibility=p[30].visibility=0
    if(reason==='malformed')p[23].x=NaN
    const frame=tick(reason==='missing'?[]:p,reason==='gap'?400:reason==='duplicate'?0:50)
    expect(frame).toMatchObject({...idle,steps:6})
    for(const held of hold(pose(.12),5))expect(held).toMatchObject({...idle,steps:6})
    tick()
    expect(peak(march(2,.1,6))).toBeGreaterThan(1)
  })
})
