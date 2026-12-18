import * as T from 'three'
import type { Joint, Pose } from './types'
import { measure } from './geometry'
import { helmet, pelvis, torso } from './avatar-shell'
import { digit, forearm, glove, neck, shin, shoe, thigh, upperArm } from './avatar-limbs'

const { clamp } = T.MathUtils
const worldX = new T.Vector3(1,0,0), worldY = new T.Vector3(0,1,0), worldZ = new T.Vector3(0,0,1)
const x = new T.Vector3(), y = new T.Vector3(), z = new T.Vector3()
const matrix = new T.Matrix4(), delta = new T.Vector3()

// Orient the cross section independently of the distance between landmarks.
// The signed rest length allows the same frame for arms, spine and digits.
function span(part:T.Group, a:T.Vector3, b:T.Vector3, length:number, right:T.Vector3) {
  part.position.copy(a)
  y.subVectors(b,a)
  const d = y.length()
  part.scale.y = Math.max(.001, d / Math.abs(length))
  if (d < 1e-5) return
  y.multiplyScalar(Math.sign(length) / d)
  z.crossVectors(right,y)
  if (z.lengthSq() < 1e-6) z.crossVectors(Math.abs(y.x) > .9 ? worldZ : worldX,y)
  z.normalize()
  x.crossVectors(y,z)
  part.quaternion.setFromRotationMatrix(matrix.makeBasis(x,y,z))
}

function shoes(part:T.Group, ankle:T.Vector3, heel:T.Vector3, toe:T.Vector3) {
  z.subVectors(heel,toe)
  if (z.x*z.x + z.z*z.z < .0001) z.copy(worldZ)
  z.normalize()
  x.crossVectors(worldY,z).normalize()
  y.crossVectors(z,x)
  part.quaternion.setFromRotationMatrix(matrix.makeBasis(x,y,z))
  part.position.copy(ankle)
  // A tracking error of just a few millimetres is visible on a flat floor.
  const support = .085*y.y + Math.max(.19*z.y, -.084*z.y)
  part.position.y = Math.max(support, ankle.y)
}

type Grip = ReturnType<typeof measure>['grip']
type Attachment = NonNullable<Grip> & { hand:'left'|'right'; braced:boolean }
const aim = new T.Quaternion(), front = new T.Vector3(0,0,-1)

// Coordinates in the trainer's local frame. The handle is vertical at the
// rear wrist, while the rail rests 68 mm above the forward wrist.
function curledHand(points:T.Vector3[], s:number, grip:NonNullable<Grip>, rear:boolean) {
  aim.setFromUnitVectors(front,grip.axis)
  const along = rear ? 0 : grip.rear.distanceTo(grip.front)
  const point = (i:number, x:number, y:number, z:number) => points[i]
    .set(x*s*.001,y*.001,z*.001-along).applyQuaternion(aim).add(grip.rear)
  if (rear) {
    point(0,24,-9,34)
    point(1,-5,15,31)
    point(2,-29,24,21)
    point(3,-36,26,4)
    point(4,-31,20,-18)
    for (let k = 0; k < 4; k++) {
      const h = 33-k*20, o = 5+k*4
      point(o,36,h,-23+k*2)
      point(o+1,14,h,-39+k)
      point(o+2,-11,h,-37+k)
      point(o+3,-29,h-2,-13+k)
    }
  } else {
    point(0,25,7,24)
    point(1,37,34,28)
    point(2,42,59,21)
    point(3,37,83,17)
    point(4,19,99,14)
    for (let k = 0; k < 4; k++) {
      const z = -32+k*20, o = 5+k*4
      point(o,-27,33,z)
      point(o+1,-44,60,z)
      point(o+2,-39,85,z)
      point(o+3,-19,101,z)
    }
  }
}

function fingers(s:number, group:T.Group) {
  const palm = glove(s)
  group.add(palm)
  const points = Array.from({length:21}, () => new T.Vector3())
  const bones = points.slice(1).map((_,i) => {
    const part = digit([11,9.5,9.8,9.2,8.3][i>>2], i%4 === 3, i%4 === 0)
    group.add(part)
    return part
  })
  const long = new T.Vector3(), across = new T.Vector3(), back = new T.Vector3()
  const mcp = new T.Vector3()
  const length = [0,.097,.103,.096,.078]
  const roots = [0,.087,.094,.09,.077]
  const bend = [.24,.81,1.48], proportion = [.43,.32,.25]
  function fallback(j:T.Vector3[], i:number) {
    const wrist = j[15+i], thumb = j[21+i]
    // The coarse body track gives three fingertip estimates. Use them to
    // turn the palm and bend the grip while the detail tracker reacquires it.
    long.lerpVectors(j[17+i],j[19+i],.5).sub(wrist)
    if (long.lengthSq() < .0004) long.subVectors(wrist,j[13+i])
    if (long.lengthSq() < .0004) long.set(0,-1,0)
    long.normalize()
    across.subVectors(j[17+i],j[19+i]).multiplyScalar(s)
    back.crossVectors(across,long)
    if (back.lengthSq() < .00001) back.crossVectors(Math.abs(long.z) < .95 ? worldZ : worldY,long).multiplyScalar(s)
    back.normalize()
    across.crossVectors(long,back)
    points[0].copy(wrist)
    for (let k = 1; k <= 4; k++) {
      const q = points[k*4+1]
      q.copy(wrist).addScaledVector(across,s*(k-2.5)*.021)
        .addScaledVector(long,roots[k])
      const curl = clamp((.175 - wrist.distanceTo(j[k < 3 ? 19+i : 17+i]))*12, .08, 1.16)
      for (let l = 1; l <= 3; l++) {
        const a = curl * bend[l-1], d = length[k] * proportion[l-1]
        points[k*4+1+l].copy(points[k*4+l]).addScaledVector(long,d*Math.cos(a))
          .addScaledVector(back,-d*Math.sin(a)).addScaledVector(across,s*(k-2.5)*.002)
      }
    }
    const useThumb = wrist.distanceToSquared(thumb) > .001
    for (let k = 1; k <= 4; k++) {
      points[k].copy(wrist).addScaledVector(across, -s*(.022+k*.009))
        .addScaledVector(long,.023*k).addScaledVector(back,-.008*k)
      if (useThumb) points[k].lerp(thumb,.56*(k/4)**2)
    }
  }
  return (j:T.Vector3[], i:number, detailed:Joint[], grip:Grip, blend = 1, attached?:Attachment) => {
    const rear = attached ? attached.hand === (i ? 'right' : 'left') : j[15+i].z > j[16-i].z
    const locked = attached && (rear || attached.braced)
    const weight = detailed.length === 21 && !locked ? blend : 0
    if (weight < 1) {
      if (locked) curledHand(points,s,attached,rear)
      else if (grip && !attached) curledHand(points,s,grip,rear)
      else fallback(j,i)
    }
    if (weight > 0) {
      for (let k = 0; k < 21; k++) {
        if (weight === 1) points[k].copy(detailed[k])
        else points[k].lerp(detailed[k], weight)
      }
    }
    j[15+i].copy(points[0])
    mcp.lerpVectors(points[5],points[17],.5).lerp(points[9],.55)
    across.subVectors(points[17],points[5]).multiplyScalar(s)
    palm.scale.x = clamp(across.length() / .063,.74,1.38)
    across.normalize()
    span(palm,points[0],mcp,.09,across)
    palm.scale.y = clamp(palm.scale.y,.58,1.4)
    for (let k = 1; k <= 20; ++k) {
      const from = k % 4 === 1 ? 0 : k-1
      span(bones[k-1],points[from],points[k],.03,across)
    }
  }
}

function limbs(i:number, body:T.Group, arms:T.Group) {
  const s = i ? 1 : -1
  const femur = thigh(s), calf = shin(s), boot = shoe(s)
  const arm = upperArm(s), sleeve = forearm(s), hand = fingers(s,arms)
  const localRight = new T.Vector3(), localUp = new T.Vector3()
  const swing = new T.Quaternion()
  body.add(femur,calf,boot)
  arms.add(arm,sleeve)
  function armFrame(part:T.Group, from:T.Vector3, to:T.Vector3, size:number, spine:T.Group) {
    // Transport the shoulder's frame with the arm. Projecting the shoulder
    // line directly would invert the guards as a player reaches sideways.
    localUp.copy(worldY).applyQuaternion(spine.quaternion)
    delta.subVectors(from,to).normalize()
    swing.setFromUnitVectors(localUp,delta)
    localRight.copy(worldX).applyQuaternion(spine.quaternion).applyQuaternion(swing)
    span(part,from,to,-size,localRight)
  }
  return (j:T.Vector3[], details:Joint[], spine:T.Group, hips:T.Vector3, grip:Grip, blend?:number, attached?:Attachment) => {
    span(femur,j[23+i],j[25+i],-.43,hips)
    span(calf,j[25+i],j[27+i],-.425,hips)
    shoes(boot,j[27+i],j[29+i],j[31+i])
    armFrame(arm,j[11+i],j[13+i],.31,spine)
    hand(j,i,details,grip,blend,attached)
    armFrame(sleeve,j[13+i],j[15+i],.265,spine)
  }
}

export function createAvatar() {
  const root = new T.Group(), body = new T.Group(), arms = new T.Group()
  root.name = 'Motion athlete'
  body.name = 'Body'
  arms.name = 'Arms and gloves'
  root.add(body,arms)
  const chest = torso(), hip = pelvis(), collar = neck(), head = helmet()
  body.add(hip,chest,collar,head)
  const left = limbs(0,body,arms), right = limbs(1,body,arms)
  const j = Array.from({length:33}, () => new T.Vector3())
  const base = new T.Vector3(), shoulders = new T.Vector3(), ears = new T.Vector3()
  const hipAxis = new T.Vector3(), across = new T.Vector3(), forward = new T.Vector3()
  const eyes = new T.Vector3(), mouth = new T.Vector3()
  function update(pose:Pose, firstPerson:boolean, holding = false, attached?:Attachment) {
    body.visible = !firstPerson
    if (pose.joints.length < 33) { root.visible = false; return }
    root.visible = true
    for (let k = 0; k < 33; k++) j[k].copy(pose.joints[k])
    base.lerpVectors(j[23],j[24],.5)
    shoulders.lerpVectors(j[11],j[12],.5)
    hipAxis.subVectors(j[24],j[23]).normalize()
    across.subVectors(j[12],j[11]).normalize()
    hip.position.copy(base)
    hip.quaternion.setFromUnitVectors(worldX,hipAxis)
    span(chest,base,shoulders,.5,across)
    chest.scale.x = clamp(j[11].distanceTo(j[12])/.415,.83,1.12)
    hip.scale.x = clamp(j[23].distanceTo(j[24])/.21,.88,1.1)
    ears.lerpVectors(j[7],j[8],.5)
    span(collar,shoulders,ears,.175,across)
    head.position.copy(ears)
    eyes.copy(j[1]).add(j[2]).add(j[3]).add(j[4]).add(j[5]).add(j[6]).multiplyScalar(1/6)
    mouth.lerpVectors(j[9],j[10],.5)
    forward.lerpVectors(eyes,j[0],.5).lerp(mouth,.1).sub(ears)
    x.subVectors(j[8],j[7]).normalize()
    y.crossVectors(x,forward)
    if (y.lengthSq() > .0001) {
      y.normalize()
      z.crossVectors(x,y)
      head.quaternion.setFromRotationMatrix(matrix.makeBasis(x,y,z))
    } else head.quaternion.copy(chest.quaternion)
    const mount = holding ? attached : undefined
    const grip = holding && !mount && (pose.handBlend || pose.left.length !== 21 || pose.right.length !== 21)
      ? measure(pose).grip : undefined
    left(j,pose.left,chest,hipAxis,grip,pose.handBlend?.left,mount)
    right(j,pose.right,chest,hipAxis,grip,pose.handBlend?.right,mount)
  }
  return {root,update}
}
