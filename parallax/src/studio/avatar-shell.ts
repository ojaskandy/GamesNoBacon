import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// Part drawings are in millimetres. A section is elevation, lateral radius,
// fore/aft radius, then optional lateral and fore/aft offsets and occlusion.
type Section = [number, number, number, number?, number?, number?]
export const shell = 0xf5f2e8, edge = 0xbcc4c7, trim = 0x68757e, rubber = 0x1b2127
export const soft = 0x303940, ink = 0x0b1118, orange = 0xff5013, flare = 0xff7424
export const lamp = 0xffecd8, glass = 0x172a3b
const body = new T.MeshStandardMaterial({ vertexColors:true, roughness:.42, metalness:.16 })
const lens = new T.MeshStandardMaterial({ vertexColors:true, roughness:.15, metalness:.58, envMapIntensity:1.5 })
const glow = new T.MeshStandardMaterial({ vertexColors:true, emissive:0xff6a15, emissiveIntensity:1.7 })

function sectionMesh(sections:Section[], power:number, steps:number) {
  const coords:number[] = [], indices:number[] = [], shading:number[] = []
  const curve = (v:number) => Math.sign(v) * Math.pow(Math.abs(v), power)
  for (const [y,rx,rz,cx = 0,cz = 0,ao = 1] of sections) {
    const base = coords.length / 3
    for (let i = 0; i < steps; i++) {
      const a = i * 2 * Math.PI / steps
      coords.push(cx + rx * curve(Math.cos(a)), y, cz + rz * curve(Math.sin(a)))
      shading.push(ao)
      if (!base) continue
      const u = base + i, v = base + (i + 1) % steps
      indices.push(u - steps, u, v - steps, v - steps, u, v)
    }
  }
  const end = (sections.length - 1) * steps
  for (let i = 1; i < steps - 1; ++i) {
    indices.push(0, i, i + 1, end, end + i + 1, end + i)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  geometry.setAttribute('ao', new T.Float32BufferAttribute(shading, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

type Batch = { points:number[]; normals:number[]; colors:number[]; index:number[] }

// One draw per finish per moving part, including all fasteners, vents and paint.
export class Panel {
  private batches = new Map<T.Material, Batch>()
  private put(geo:T.BufferGeometry, color:number) {
    const finish = color === glass ? lens : color === lamp ? glow : body
    if (!this.batches.has(finish)) this.batches.set(finish, { points:[], normals:[], colors:[], index:[] })
    const b = this.batches.get(finish)!
    const base = b.points.length / 3
    const { position:p, normal:n, ao } = geo.attributes
    const rgb = new T.Color(color)
    for (let i = 0; i < p.count; ++i) {
      b.points.push(p.getX(i) * .001, p.getY(i) * .001, p.getZ(i) * .001)
      b.normals.push(n.getX(i), n.getY(i), n.getZ(i))
      const k = ao ? ao.getX(i) : 1
      b.colors.push(rgb.r * k, rgb.g * k, rgb.b * k)
    }
    if (geo.index) {
      for (let i = 0; i < geo.index.count; ++i) b.index.push(base + geo.index.getX(i))
    } else for (let i = 0; i < p.count; i++) b.index.push(base + i)
    geo.dispose()
  }
  loft(color:number, sections:Section[], power = .83, steps = 24) {
    this.put(sectionMesh(sections, power, steps), color)
  }
  oval(color:number, x:number, y:number, z:number, w:number, h:number, d:number, detail = 16) {
    this.put(new T.SphereGeometry(1, detail, detail / 2).scale(w, h, d).translate(x, y, z), color)
  }
  box(color:number, x:number, y:number, z:number, w:number, h:number, d:number, bevel = 0, roll = 0, pitch = 0) {
    const shape = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d)
    this.put(shape.rotateZ(roll).rotateX(pitch).translate(x, y, z), color)
  }
  disc(color:number, x:number, y:number, z:number, r:number, depth:number, sides = 24) {
    this.put(new T.CylinderGeometry(r, r, depth, sides).rotateZ(Math.PI / 2).translate(x, y, z), color)
  }
  ring(color:number, y:number, rx:number, rz:number, height:number, z = 0) {
    const a = height / 2, e = Math.min(a * .4, 3)
    this.loft(color, [
      [y-a,rx-e,rz-e,0,z,.65], [y-a+e,rx,rz,0,z,.95],
      [y+a-e,rx,rz,0,z], [y+a,rx-e,rz-e,0,z],
    ])
  }
  build(name:string) {
    const group = new T.Group()
    group.name = name
    for (const [mat,b] of this.batches) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(b.points, 3))
      g.setAttribute('normal', new T.Float32BufferAttribute(b.normals, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(b.colors, 3))
      g.setIndex(b.index)
      const mesh = new T.Mesh(g, mat)
      mesh.castShadow = mat !== glow
      mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  }
}

export function helmet() {
  const p = new Panel()
  // Ear plane is the pivot. The wrap-around smoked glass narrows at the jaw.
  p.loft(rubber, [[-96,52,63,0,-26],[-73,74,96,0,-15],[-34,88,104],[42,91,105],[79,71,85]])
  p.loft(glass, [[-55,65,75,0,-39,.32],[-42,82,94,0,-31,.65],[-15,93,110,0,-24],
    [21,96,113,0,-21,1.2],[46,93,111,0,-18,1.4],[54,87,103,0,-13,.5]], .71, 40)
  p.loft(shell, [[37,92,114,0,-7,.45],[44,99,123,0,-8],[56,98,120,0,-6],
    [78,90,110,0,0],[98,74,91,0,3],[111,52,67,0,6],[119,22,30,0,6],[120,3,6,0,6]], .85, 36)
  p.loft(shell, [[-87,49,49,0,-60,.7],[-80,61,59,0,-58],[-64,70,63,0,-51],
    [-46,76,66,0,-44],[-40,74,61,0,-39]], .65)
  p.loft(edge, [[-76,43,30,0,52,.45],[-57,72,43,0,55],[-19,90,55,0,55],[36,92,58,0,55],[48,88,55,0,54]], .74)
  p.box(ink,0,2,108,102,55,17,8)
  for (let i = -1; i <= 1; i++) p.box(i === 0 ? lamp : trim, 0, i*12,117,70,4,3,1)
  const stripe = [[40,115],[56,114],[78,110],[98,94],[111,73],[119,36],[121,6],[119,-24],[111,-61],[98,-88],[78,-110],[56,-126],[44,-131]]
  for (let i = 1; i < stripe.length; i++) {
    const [y,z] = stripe[i-1], dy = stripe[i][0]-y, dz = stripe[i][1]-z
    const pitch = Math.atan2(-dy,dz)
    p.box(orange,-4,y+dy/2,z+dz/2,19,3,Math.hypot(dy,dz)+.25,0,0,pitch)
    p.box(ink,12,y+dy/2,z+dz/2,5,3,Math.hypot(dy,dz)+.25,0,0,pitch)
  }
  for (const s of [-1, 1]) {
    p.disc(ink,s*90,0,4,51,20)
    p.disc(shell,s*101,0,4,45,8)
    p.disc(orange,s*106,0,4,31,5)
    p.disc(ink,s*109,0,4,22,4)
    p.disc(trim,s*111,0,4,13,3,8)
    p.disc(lamp,s*113,0,4,5,2)
    p.box(ink,s*63,-57,-80,12,29,34,5,s*.33)
    p.box(orange,s*60,-58,-98,6,20,3,1,s*.33)
    p.box(lamp,s*29,31,-134,35,2,2)
    for (let i = 0; i < 3; i++) p.box(ink,s*(28+i*6),-63,-114+i*3,4,17,8,0,-s*.23)
  }
  return p.build('Aero helmet')
}

export function torso() {
  const p = new Panel()
  p.loft(rubber, [[-30,117,78],[74,126,90],[122,116,82],[247,132,93],
    [366,166,112],[468,182,100],[503,161,84],[534,73,68]], .87)
  for (let i = 0; i < 6; ++i) p.ring(i === 0 ? orange : soft, 83+i*24, 115+i*2, 92+i, 15)
  p.ring(ink,518,94,85,34)
  p.ring(edge,533,89,79,9)
  p.ring(orange,541,80,72,9)
  p.loft(soft, [[480,160,80],[514,132,89],[541,99,80],[582,72,70],[596,66,65]],.88)
  p.ring(orange,576,79,75,14)
  p.ring(rubber,590,74,72,15)
  p.ring(edge,597,71,69,5)
  p.box(ink,0,541,78,85,62,17,6,0,-.19)
  p.box(shell,0,546,87,72,49,8,3,0,-.19)
  for (let i = 0; i < 3; i++) p.box(trim,0,531+i*10,94-2*i,47,5,6)
  // Floating rib guards. The left and right pieces overlap a darker spine.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; ++i) {
      const y = 146+i*45, x = s*(83+i*5)
      p.loft(i === 1 ? edge : shell, [[y-22,21,63,x,0,.55],[y-16,39,77,x],[y+17,49,84,x+s*3],
        [y+38,47,85,x+s*6],[y+45,35,79,x+s*6,.6]],.78)
    }
    p.loft(shell, [[238,45,73,s*81,0,.45],[250,65,95,s*79],[333,79,112,s*89],
      [414,92,121,s*97,0],[479,86,106,s*102],[497,77,96,s*98],[525,42,75,s*82],[529,35,68,s*79]],.77)
    // Recessed vents and high visibility racing chevrons on both sides.
    for (const face of [-1,1]) {
      p.box(ink,s*99,379,face*115,91,27,10,4,s*.42)
      p.box(orange,s*99,380,face*121,84,16,4,2,s*.42)
      for (let i = 0; i < 3; i++) p.box(rubber,s*89,311+i*10,face*(110+i),46,5,6,0,s*.4)
      p.box(trim,s*111,457,face*111,56,8,5,1)
      p.box(ink,s*132,430,face*115,7,7,6,1)
    }
    p.box(ink,s*41,340,108,13,152,12,4,s*.07)
    p.box(orange,s*40,316,115,6,57,4,1,s*.07)
  }
  p.loft(ink, [[125,18,13,0,83],[163,33,26,0,88],[362,42,24,0,102],[449,50,28,0,99],
    [491,48,29,0,83],[517,40,18,0,74]],.54)
  for (let i = 0; i < 9; ++i) {
    p.box(i === 7 ? orange : trim,0,177+i*15,114+i,42,7,7,2)
  }
  // Race bib with raised stencil numerals and a narrow status light.
  p.box(rubber,0,409,127,108,136,18,8)
  p.box(orange,0,412,138,96,120,10,5)
  for (const x of [-31,1]) p.box(ink,x,416,144,10,57,3,1)
  for (const y of [384,448]) p.box(ink,-15,y,144,35,10,3,1)
  p.box(ink,25,416,144,12,74,3,1)
  p.box(ink,19,445,144,17,10,3,1,.4)
  for (let i = -4; i <= 4; i++) p.box(ink,8*i,366,144,i%2 ? 3 : 5,5,3)
  p.box(lamp,0,487,115,58,6,5,2)
  p.box(rubber,0,407,-110,65,142,22,8)
  p.box(orange,0,414,-123,49,111,9,4)
  p.box(ink,0,427,-129,24,64,5,2)
  p.box(lamp,0,437,-133,8,32,3,1)
  return p.build('Thorax 01')
}

export function pelvis() {
  const p = new Panel()
  p.loft(rubber,[[-87,73,71],[-65,122,93],[-15,159,107],[33,147,97],[79,126,89]], .8)
  for (const s of [-1,1]) {
    p.loft(shell,[[-53,23,82,s*84,0,.55],[-34,58,108,s*80],[12,61,111,s*82],
      [44,48,102,s*85],[48,34,90,s*87]], .76)
    p.disc(ink,s*163,0,0,48,20)
    p.disc(orange,s*174,0,0,34,6)
    p.disc(trim,s*179,0,0,23,6,8)
  }
  p.loft(soft,[[-81,50,75],[-40,49,106],[-9,42,111],[33,53,109],[48,62,100]],.65)
  for (const s of [-1,1]) {
    p.box(ink,0,-3,s*106,54,56,20,6)
    p.box(trim,0,-3,s*117,32,34,4,2)
    p.box(ink,0,-3,s*120,23,25,4,2)
    p.box(orange,0,-3,s*123,10,16,2)
  }
  p.ring(ink,63,144,104,28)
  p.ring(orange,74,144,103,8)
  for (const s of [-1,1]) {
    p.box(trim,0,54,s*101,92,41,15,5)
    p.box(ink,0,54,s*110,69,25,5,2)
    p.box(orange,0,54,s*113,35,12,3)
  }
  return p.build('Hip drive')
}
