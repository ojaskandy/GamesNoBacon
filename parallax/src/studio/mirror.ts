import type { Landmark } from '../tracking'
import type { DeliveredFrame } from '../camera-timing'

const bones=[[7,3,2,1,0,4,5,6,8],[9,10],[11,12,24,23,11],[11,13,15,17,19,15,21],[12,14,16,18,20,16,22],
  [23,25,27,29,31,27],[24,26,28,30,32,28]]
const fingers=[[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]]
export function trace(canvas:HTMLCanvasElement,frame?:DeliveredFrame,hand?:'left'|'right',armed=false){
  const ctx=canvas.getContext('2d')!
  ctx.clearRect(0,0,canvas.width,canvas.height)
  if(!frame||frame.poses.length!==1)return
  const h=Math.round(640*(frame.sourceHeight||720)/(frame.sourceWidth||960))
  if(canvas.width!==640 || canvas.height!==h){canvas.width=640;canvas.height=h}
  const {width,height}=canvas
  function paint(points:Landmark[],paths:number[][],body:boolean){
    ctx.lineJoin=ctx.lineCap='round'
    const color=body?'#67ffcf':'#ffae4d'
    for(const path of paths){
      ctx.beginPath()
      let draw=false
      for(const i of path){
        const p=points[i]
        if(!p||(p.visibility??1)<.48){draw=false;continue}
        const x=(1-p.x)*width,y=p.y*height
        if(draw)ctx.lineTo(x,y)
        else ctx.moveTo(x,y)
        draw=true
      }
      ctx.lineWidth=body?6:4
      ctx.strokeStyle='#151c28a3'
      ctx.stroke()
      ctx.lineWidth=body?3:2
      ctx.strokeStyle=color
      ctx.stroke()
    }
    for(const [i,p] of points.entries()){
      if((p.visibility??1)<.48)continue
      ctx.beginPath()
      ctx.arc((1-p.x)*width,p.y*height,body&&i>10?4:1.8,0,Math.PI*2)
      ctx.fillStyle=body?'white':color
      ctx.fill()
    }
  }
  paint(frame.poses[0],bones,true)
  for(const hand of frame.hands){
    const points=hand.every(p=>p.visibility===0)?hand.map(p=>({...p,visibility:1})):hand
    paint(points,fingers,false)
  }
  if(!hand)return
  const wrist=frame.poses[0][hand==='right'?16:15]
  if(!wrist||(wrist.visibility??1)<.48)return
  ctx.beginPath()
  ctx.arc((1-wrist.x)*width,wrist.y*height,23,0,Math.PI*2)
  ctx.lineWidth=8
  ctx.strokeStyle='#161e27aa'
  ctx.stroke()
  ctx.lineWidth=5
  ctx.strokeStyle=armed?'#5fffc0':'#ff984d'
  ctx.stroke()
}
