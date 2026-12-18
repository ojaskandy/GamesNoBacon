import type { Joint, Pose } from './types'

export const demos=['Two-hand aim','Slow walk','Run','Peek','Duck','Sidestep'] as const
const joint=(x:number,y:number,z:number):Joint=>({x,y,z,visibility:1})
export function sample(kind:number,time:number):{pose:Pose;lateral:number}{
  const walking=kind===1||kind===2, fast=kind===2
  const cycle=time*Math.PI*(fast?3.4:1.32)
  const sway=Math.sin(time*1.4)
  const stride=walking?Math.sin(cycle):0
  const crouch=kind===4 ? (.5-.5*Math.cos(time*2.55)) : 0
  const peek=kind===3?.34*sway:0
  const idle=Math.sin(time*2.6)
  const twist=walking ? .047*stride : .065
  const hips=(walking?.04*Math.sin(cycle-.55):.015*idle)
  const drop=.41*crouch+(walking?.038*Math.cos(cycle*2):.004*idle)
  const chest=1.425-drop-.07*crouch-.43*peek*peek
  const z=-.065-.11*crouch
  const neck=peek*1.28+hips
  const head=chest+.224,face=z-.047
  const j:Joint[]=Array.from({length:33},()=>joint(0,head,face))
  j[0]=joint(neck,head-.015,face-.105)
  for(const d of [-1,1]){
    const i=d===1?1:0
    const lift=walking?Math.max(0,-d*stride):0
    const rise=lift*(fast?.225:.1)
    const step=d*(walking?(fast?.22:.12)*Math.cos(cycle):.115)
    for(let k=0;k<3;k++)j[1+3*i+k]=joint(neck+d*(.02+.012*k),head+.021-d*peek*.04,face-.077)
    j[7+i]=joint(neck+d*.082,head-d*peek*.081,face)
    j[9+i]=joint(neck+d*.028,head-.05,face-.076)
    j[11+i]=joint(hips+peek+d*.20,chest-d*peek*.22,z+d*twist)
    j[23+i]=joint(d*.105,.964-drop,.025+crouch*.16+d*.027*stride)
    j[25+i]=joint(d*(.13+.075*crouch),.514-drop*.52+rise*.64,-.052+step*.56-crouch*.26-rise*.89)
    j[27+i]=joint(d*(.167+.04*crouch),.086+rise,step+.013+rise*.34)
    j[29+i]=joint(j[27+i].x,.034+rise,j[27+i].z+.052)
    j[31+i]=joint(j[27+i].x+d*.04,.032+rise*.67,j[27+i].z-.145)
    const aim=!walking && kind!==5
    const ax=neck+.105+.09*Math.sin(time*1.09)
    const ay=chest+.005+.042*idle
    if(aim){
      j[13+i]=i?joint(neck+.36,chest-.197,z-.17):joint(neck-.195,chest-.19,z-.301)
      j[15+i]=i?joint(ax+.023,ay,z-.32):joint(ax-.046+.055*Math.sin(time*1.5),ay-.015+.03*Math.cos(time),z-.568)
    }else{
      j[13+i]=joint(hips+d*.25,chest-.288,z+.11-d*stride*.20)
      j[15+i]=joint(hips+d*.23,chest-(fast?.20:.476)+d*.11*stride,z-.114-d*stride*.28)
    }
    const wrist=j[15+i]
    j[17+i]=joint(wrist.x+d*.023,wrist.y-.043,wrist.z-.095)
    j[19+i]=joint(wrist.x,wrist.y+.016,wrist.z-.12)
    j[21+i]=joint(wrist.x-d*.043,wrist.y+.027,wrist.z-.074)
  }
  return {pose:{joints:j,left:[],right:[]},lateral:kind===5?.72*sway:0}
}
