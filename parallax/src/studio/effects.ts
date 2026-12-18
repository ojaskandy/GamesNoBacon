import * as T from 'three'

// A short-lived light ring and sparks mark the exact intersection.
export function impactEffect(scene:T.Scene){
  const group=new T.Group()
  scene.add(group)
  const core=new T.Mesh(new T.RingGeometry(.8,1,48),new T.MeshBasicMaterial({transparent:true,side:T.DoubleSide,depthWrite:false}))
  const flash=new T.Mesh(new T.SphereGeometry(.1),new T.MeshBasicMaterial({transparent:true,depthWrite:false}))
  const splinters=Array.from({length:14},(_,i)=>{
    const mesh=new T.Mesh(new T.BoxGeometry(.014,.066,.014),core.material)
    mesh.rotation.z=i*Math.PI/7
    group.add(mesh)
    return mesh
  })
  group.add(core,flash)
  let start=-Infinity,energy=0
  return {
    start(now:number,hit:T.Vector3,color:number,pulse:boolean){
      group.position.copy(hit)
      group.position.z+=.02
      core.material.color.setHex(color)
      flash.material.color.setHex(0xfff9df)
      start=now
      energy=pulse?1.6:1
    },
    update(now:number){
      const t=(now-start)/350
      group.visible=t<1&&t>=0
      if(!group.visible)return
      core.material.opacity=(1-t)**1.5
      flash.material.opacity=Math.max(0,1-t*4)
      core.scale.setScalar((.1+t*.59)*energy)
      flash.scale.setScalar((1-t)*energy)
      splinters.forEach((s,i)=>{
        const a=s.rotation.z,r=(.09+t*.46)*(1+(i%3)*.28)*energy
        s.position.set(-Math.sin(a)*r,Math.cos(a)*r-t*t*.3,t*.46)
        s.scale.setScalar(energy*(1-t))
      })
    }
  }
}

let audio:AudioContext|undefined
export function unlockSound(){
  try{
    audio??=new AudioContext()
    if(audio.state==='suspended')void audio.resume().catch(()=>{})
  }catch{ /* Visual feedback also works without audio output. */ }
}
export function shotSound(hit:boolean,pulse:boolean){
  if(!audio||audio.state!=='running')return
  const ctx=audio
  function tone(start:number,stop:number,delay:number,duration:number,volume:number){
    const osc=ctx.createOscillator(),g=ctx.createGain()
    const t=ctx.currentTime+delay
    osc.type='sine'
    osc.frequency.setValueAtTime(start,t)
    osc.frequency.exponentialRampToValueAtTime(stop,t+duration)
    g.gain.setValueAtTime(.0001,t)
    g.gain.exponentialRampToValueAtTime(volume,t+.004)
    g.gain.exponentialRampToValueAtTime(.0001,t+duration)
    osc.connect(g).connect(ctx.destination)
    osc.start(t)
    osc.stop(t+duration+.01)
  }
  tone(pulse?760:450,69,0,pulse?.29:.14,.088)
  tone(180,48,.003,.16,.08)
  if(hit){
    tone(1320,1140,.046,.15,.051)
    tone(1660,1540,.1,.19,.028)
  }
}
