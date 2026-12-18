import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createAvatar } from './avatar'
import { blocks,buildRoom } from './room'
import { Cover,measure } from './geometry'
import { createTrainer } from './trainer'
import { aim, settle, discs, type Actions, type Lab } from './aim'
import { HeadView, StrideView } from './pose-lab'
import { Flight, createCourse } from './flight'
import type { Pose } from './types'

export type View='follow'|'eyes'|'orbit'
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n))
const up=new T.Vector3(0,1,0)

export function createWorld(canvas:HTMLCanvasElement,onOrbit:()=>void){
  const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  gl.shadowMap.enabled=true
  gl.shadowMap.type=T.PCFShadowMap
  gl.toneMapping=T.ACESFilmicToneMapping
  gl.toneMappingExposure=1.02
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(43,1,.025,95)
  const pmrem=new T.PMREMGenerator(gl)
  const room=new RoomEnvironment()
  scene.environment=pmrem.fromScene(room,.04).texture
  scene.environmentIntensity=.34
  room.dispose()
  pmrem.dispose()
  scene.background=new T.Color(0xaed8ee)
  scene.fog=new T.FogExp2(0xdbe5e7,.018)
  const sun=new T.DirectionalLight(0xffedcf,3.2)
  sun.position.set(-9,15,7.5)
  sun.target.position.set(0,0,-1)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-13,right:13,top:14,bottom:-14,near:.1,far:48})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.bias=-.00022
  sun.shadow.normalBias=.009
  sun.shadow.radius=2
  scene.add(sun,sun.target,new T.HemisphereLight(0xd8edff,0xeedcce,1.52))
  buildRoom(scene)
  const cover=new Cover(blocks)
  const rig=createAvatar()
  scene.add(rig.root)
  const trainer=createTrainer(scene,cover)
  const floor=document.createElement('canvas')
  floor.width=floor.height=128
  const ctx=floor.getContext('2d')!
  const g=ctx.createRadialGradient(64,64,1,64,64,64)
  g.addColorStop(0,'rgba(25,16,8,.78)')
  g.addColorStop(.56,'rgba(30,18,8,.23)')
  g.addColorStop(1,'rgba(31,20,8,0)')
  ctx.fillStyle=g
  ctx.fillRect(0,0,128,128)
  const ao=new T.CanvasTexture(floor)
  const shade=[0,1,2].map(()=>{
    const m=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({transparent:true,map:ao,depthWrite:false}))
    m.rotation.x=-Math.PI/2
    scene.add(m)
    return m
  })
  const root=new T.Vector3(0,0,4)
  const flight=new Flight(),course=createCourse(scene)
  const viewMotion=new HeadView(),stride=new StrideView()
  let trackingHand=false,lock=-1,stepTime=1/60
  let manual:T.Vector3|undefined
  let focusZoom=0,lastFrame=0,lap=0,lapTime=-Infinity
  function clear(){
    lock=-1
    trackingHand=false
    stride.reset()
    viewMotion.reset()
    focusZoom=0
    manual=undefined
  }
  function pointAt(x:number,y:number){
    // Pointer and camera use the same barrel and cover checks.
    const ray=new T.Raycaster()
    ray.setFromCamera(new T.Vector2(2*x/canvas.clientWidth-1,1-2*y/canvas.clientHeight),cam)
    const {origin,direction}=ray.ray
    let length=cover.distance(origin,direction,18)
    for(const target of discs){
      const d=(target.z-origin.z)/direction.z
      if(d>0 && d<length && ray.ray.at(d,new T.Vector3()).distanceTo(target)<.36)length=d
    }
    manual=ray.ray.at(length,new T.Vector3())
  }
  let side=0,heading=0,azimuth=.51,elevation=.16,radius=3.28
  let mode:View='follow'
  function choose(view:View){mode=view;clear()}
  function reset(demo=-1){
    if(demo===3)root.set(-1.02,0,-.22)
    else if(demo===4)root.set(1.8,0,3.13)
    else root.set(0,0,4)
    clear()
    trainer.reset()
    flight.reset()
    course.reset()
    lap=0
    lapTime=-Infinity
    side=heading=0
    azimuth=.51
    elevation=.16
    radius=3.28
  }
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    gl.setPixelRatio(Math.min(1.75,devicePixelRatio,Math.sqrt(3500000/(w*h))))
    gl.setSize(w,h,false)
    cam.aspect=w/h
    cam.updateProjectionMatrix()
  }
  resize()
  new ResizeObserver(resize).observe(canvas)
  let drag=false,dragLength=0
  canvas.onpointerdown=e=>{
    if(e.button!==0)return
    drag=true
    dragLength=0
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onlostpointercapture=()=>drag=false
  canvas.onpointermove=e=>{
    if(!drag||!e.buttons)return
    if(mode==='eyes')return
    dragLength+=Math.hypot(e.movementX,e.movementY)
    if(dragLength<5)return
    if(mode!=='orbit')onOrbit()
    azimuth-=e.movementX*.008
    elevation=clamp(elevation+e.movementY*.006,-.19,1.39)
  }
  canvas.onwheel=e=>{
    if(mode==='eyes')return
    e.preventDefault()
    if(mode!=='orbit')onOrbit()
    radius=clamp(radius+e.deltaY*.004,1.46,6)
  }

  function simulate(dt:number,pose:Pose,speed:number,lateral:number,lab:Lab) {
    if(lab==='flight'){
      root.x=flight.update(pose,dt)
      root.y=flight.height
      root.z=Math.max(-12.55,root.z-flight.speed*dt)
      if(root.z<=-12.54&&lapTime===-Infinity)lapTime=lastFrame
      if(lapTime!==-Infinity&&lastFrame-lapTime>1350){
        root.z=4
        course.reset()
        lapTime=-Infinity
        lap++
      }
      return
    }
    const {turn}=measure(pose)
    // Large sustained shoulder turns gently steer travel without requiring
    // a player to take their eyes off a single display.
    if(speed>.05)heading+=dt*Math.sign(turn)*Math.max(0,Math.abs(turn)-.39)*1.65
    const dx=lateral-side
    side=lateral
    const forward=stride.advance(speed,dt)
    cover.move(root,new T.Vector3(dx,0,-forward).applyAxisAngle(up,heading))
  }

  function render(pose:Pose,active:boolean,allowGrip:boolean,actions:Actions){
    stepTime=clamp((actions.now-lastFrame)*.001,.001,.10)
    lastFrame=actions.now
    const flying=actions.lab==='flight'
    const {eyes,hip,lean,tilt,yaw,pitch,turn}=measure(pose)
    const grip=allowGrip&&active?aim(pose,actions.hand,actions.lab,trackingHand):undefined
    trackingHand=!!grip
    const rotation=new T.Quaternion().setFromAxisAngle(up,heading)
    const world=(p:T.Vector3)=>p.applyQuaternion(rotation).add(root)
    const base=world(hip)
    const head=world(eyes)
    const clipped=cover.clip(base,head,.092)
    const blocked=head.distanceTo(clipped)>.01
    const eye=mode==='eyes'
    lock=grip?settle(grip,clipped,root,heading,cover,lock,manual):-1
    manual=undefined
    const gates=course.update(flying,root)
    rig.root.position.copy(root)
    rig.root.quaternion.copy(rotation)
    rig.update(pose,eye,!!grip&&actions.lab==='trainer',actions.lab==='trainer'?grip:undefined)
    rig.root.visible=active
    for(let i=0;i<3;i++){
      const m=shade[i]
      m.visible=active&&!flying
      if(i===2){
        m.position.copy(root).setY(.008)
        m.scale.set(1.35,1.08,1)
        m.material.opacity=.48
      }else{
        const a=pose.joints[27+i]
        m.position.copy(world(new T.Vector3(a.x,.009,a.z-.055)))
        m.scale.set(.23,.45,1)
        m.rotation.z=heading
        m.material.opacity=clamp(1-(a.y-.085)*4,.14,.96)
      }
    }
    const status=trainer(grip,base,root,rotation,actions)
    const {point,hits,shots,hit,burst}=trainer.read()
    const pulse=actions.lab==='pulse'
    const kick=Math.max(0,1-(actions.now-burst)/125)
    const hitFlash=actions.now-hit<240
    const shotFlash=actions.now-burst<150
    if(eye){
      focusZoom+=((actions.focus?1:0)-focusZoom)*(1-Math.exp(-stepTime*13))
      cam.fov=74-focusZoom*26
      cam.position.copy(clipped)
      viewMotion.update(-.11+pitch*.74,yaw*.72+turn*.25,clamp(tilt*.36-lean*.22,-.285,.285)+flight.roll*.38,stepTime)
      cam.rotation.set(viewMotion.pitch+kick*(pulse?.018:.006),heading+viewMotion.yaw,viewMotion.roll,'YXZ')
    }else{
      const follow=mode==='follow'
      const angle=follow?(flying?.14:.52):azimuth
      const lift=follow?(flying?.25:.146):elevation
      const distance=follow?(flying?4.5:3.57):radius
      const focus=root.clone().add(new T.Vector3(0,.899,0))
      const offset=new T.Vector3(Math.sin(angle)*Math.cos(lift),Math.sin(lift),Math.cos(angle)*Math.cos(lift))
        .multiplyScalar(distance).applyQuaternion(rotation)
      cam.fov=cam.aspect<.86?54:43
      const clipped=flying?focus.clone().add(offset):cover.clip(focus,focus.clone().add(offset),.112)
      if(follow && clipped.distanceTo(focus)<distance-.05){
        // Keep the feet in shot when a block comes between us and the body.
        const back=new T.Vector3(0,.83,distance-.1).applyQuaternion(rotation)
        const chase=cover.clip(focus,focus.clone().add(back),.112)
        if(chase.distanceTo(focus)>clipped.distanceTo(focus))clipped.copy(chase)
      }
      cam.position.copy(clipped)
      cam.lookAt(focus)
    }
    cam.updateProjectionMatrix()
    gl.render(scene,cam)
    const cursor=point?.clone().project(cam)
    const reticle=cursor&&Math.abs(cursor.z)<1?{x:(cursor.x+1)*.5,y:(1-cursor.y)*.5}:undefined
    return {x:root.x,z:root.z,lean:lean*180/Math.PI,eye:clipped.toArray(),status,blocked,heading,
      aiming:!!grip,braced:!!grip?.braced,reticle,hits,shots,hitFlash,shotFlash,gates,lap,
      altitude:flight.height,airSpeed:flight.speed,gliding:flight.active}
  }
  return {choose,reset,render,simulate,clear,pointAt,brake:()=>stride.reset(),get dragging(){return dragLength>=5}}
}
