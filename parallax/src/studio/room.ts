import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { castSurface, floorSurface, stationNumber } from './room-surfaces'
import type { Block } from './types'

// These dimensions drive both the walkable space and the visible castings.
// The inner faces of the boundary walls sit at x ±8 and z -14, +9.
const walls: Block[] = [
  { x: 0, z: -14.2, w: 16.8, d: .4, h: 5.4 },
  { x: 0, z: 9.2, w: 16.8, d: .4, h: 3.6 },
  { x: -8.2, z: -2.5, w: .4, d: 23, h: 3.6 },
  { x: 8.2, z: -2.5, w: .4, d: 23, h: 3.6 },
]
const cover: Block[] = [
  { x: 1.75, z: 2, w: 1.8, d: .76, h: 1.31 },
  { x: -1.8, z: -1.35, w: 1.9, d: .86, h: 2.54 },
  { x: 3.25, z: -5.8, w: 3.2, d: .9, h: 2.25 },
  { x: -3, z: -8, w: 3.6, d: .9, h: 1 },
]
export const blocks: Block[] = [...cover, ...walls]

const chalk = 0xfffdf4, orange = 0xff6114, stone = 0xf2f4f4, zinc = 0x9ca4a6
const steel = 0x455057, recess = 0x242c33

type Piece = (x: number, y: number, z: number, w: number, h: number, d: number,
  tint: number, radius?: number) => void

// Preserve the size of every tie hole on the long walls, short ends and
// narrow returns. Both box geometries group vertices in +/- X, Y, Z pairs.
function batch(scene: THREE.Scene, name: string, material: THREE.MeshStandardMaterial) {
  const parts: THREE.BufferGeometry[] = []
  const add: Piece = (x, y, z, w, h, d, tint, radius = 0) => {
    const geo = radius ? new RoundedBoxGeometry(w, h, d, 1, radius)
      : new THREE.BoxGeometry(w, h, d).toNonIndexed()
    const { position, uv } = geo.attributes
    const colors = new Float32Array(position.count * 3)
    const color = new THREE.Color(tint)
    for (let i = 0; i < position.count; i++) {
      if (material.map) {
        const axis = Math.floor(i * 3 / position.count)
        const across = axis === 0 ? d : w
        const up = axis === 1 ? d : h
        uv.setXY(i, ((uv.getX(i) - .5) * across) / 3.6 + .25,
          (uv.getY(i) * up + .03) / 3.6)
      }
      const height = y + position.getY(i)
      const bounce = height < .14 ? .74 : 1
      colors.set([color.r * bounce, color.g * bounce, color.b * bounce], i * 3)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.translate(x, y, z)
    parts.push(geo)
  }
  function finish() {
    const solid = new THREE.Mesh(mergeGeometries(parts), material)
    solid.name = name
    solid.receiveShadow = solid.castShadow = true
    scene.add(solid)
    for (const part of parts) part.dispose()
  }
  return { add, finish }
}

function obstacle(b: Block, cast: Piece, trim: Piece) {
  const { x, z, w, d, h } = b
  const side = Math.sign(x)
  const inner = x - w * .5 * side
  // Inset plinth, a thin shadow reveal and a chamfer that catches the sun.
  trim(x, .046, z, w - .09, .092, d - .09, steel, .012)
  trim(x, .098, z, w - .036, .018, d - .036, recess)
  cast(x, (h + .105) / 2, z, w, h - .105, d, stone, .026)
  // Wrap the safety band over the top, so the low block remains legible
  // from behind and when the player looks down its near edge.
  const stripe = inner + side * .23
  for (const face of [-1, 1]) {
    const front = z + face * d / 2
    trim(stripe, (h + .108) / 2, front, .21, h - .15, .008, orange)
    trim(stripe + side * .15, (h + .108) / 2, front, .027, h - .15, .008, chalk)
    trim(x + side * (w * .5 - .21), h - .135, front, .21, .052, .009, steel)
  }
  trim(stripe, h, z, .21, .007, d - .036, orange)
  trim(stripe + side * .15, h, z, .027, .007, d - .036, chalk)
}

// Cantilevered sunbreaks deliberately leave the centre open. The denser
// west edge throws bands of shadow across the lane in the afternoon light.
function canopy(cast: Piece, trim: Piece) {
  for (const side of [-1, 1]) {
    const reach = side < 0 ? 6.05 : 2.15
    const center = side * (8.3 - reach * .5)
    const edge = side * (8.3 - reach)
    trim(8.18 * side, 3.65, -2.5, .42, .1, 23, recess)
    cast(8.05 * side, 3.87, -2.5, .72, .36, 23, chalk, .02)
    const count = side < 0 ? 8 : 12
    const length = (count - 1) * 2 + .31
    const middle = 8.5 - (count - 1)
    trim(edge, 4.18, middle, .16, .24, length, chalk, .012)
    trim(edge, 4.05, middle, .085, .025, length, steel)
    for (let i = 0; i < count; i++) {
      const z = 8.5 - i * 2
      trim(center, 4.24, z, reach, .37, .31, chalk, .018)
      trim(center, 4.06, z, reach - .29, .045, .145, zinc, .01)
    }
    // Slotted high-level vents between the wall's formwork courses.
    for (const z of [-10.8, -3.6, 3.6]) {
      trim(7.985 * side, 2.72, z, .04, .52, 3.6, recess)
      for (let i = -2; i <= 2; i++) {
        trim(7.948 * side, 2.72 + i * .096, z, .092, .035, 3.62, steel)
      }
    }
    trim(7.987 * side, .09, -2.5, .04, .18, 23, steel)
    trim(7.986 * side, .25, -2.5, .041, .046, 23, chalk)
  }
}

function endWall(scene: THREE.Scene, cast: Piece, trim: Piece) {
  // Prefabricated orange end bay and the deep reveal either side of it.
  const x = -2.35
  trim(x, 2.7, -13.987, 5.5, 5.4, .03, recess)
  cast(x, 2.76, -13.973, 5.4, 5.52, .064, orange, .012)
  const digits = new THREE.Mesh(new THREE.PlaneGeometry(3.12, 3.12),
    new THREE.MeshStandardMaterial({ map: stationNumber(), alphaTest: .48, roughness: .76 }))
  digits.name = 'Station 01'
  digits.position.set(x, 3.2, -13.934)
  digits.receiveShadow = true
  scene.add(digits)
  trim(x, .18, -13.939, 5.4, .09, .012, chalk)
  // A recessed clerestory above the solid lower wall and a capping slab.
  for (const [center, width] of [[-6.56, 2.8], [4.20, 7.46]]) {
    trim(center, 3.32, -13.973, width, 1.38, .06, recess)
    const pitch = width / 5
    for (let i = -2; i <= 2; i++) {
      const px = center + i * pitch
      trim(px, 3.32, -13.928, pitch - .056, 1.25, .04, 0x43606c)
      trim(px, 3.78, -13.903, pitch - .056, .16, .013, 0x657e88)
    }
    trim(center, 2.61, -13.907, width, .08, .2, steel)
    cast(center, 4.2, -13.57, width, .3, 1.04, chalk, .02)
    trim(center, 4.05, -13.24, width - .24, .04, .1, steel)
  }
  trim(0, .09, -13.937, 15.98, .18, .08, steel)
  trim(0, .09, 8.98, 15.98, .18, .05, steel)
}

export function buildRoom(scene: THREE.Scene): void {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 23),
    new THREE.MeshStandardMaterial({ map: floorSurface(blocks), roughness: .77 }))
  floor.name = 'Metric practice floor'
  floor.rotation.x = -Math.PI / 2
  floor.position.z = -2.5
  floor.receiveShadow = true
  scene.add(floor)

  const map = castSurface()
  const stonework = batch(scene, 'Cast concrete', new THREE.MeshStandardMaterial({
    map, bumpMap: map, bumpScale: .019, vertexColors: true, roughness: .89,
  }))
  const metal = batch(scene, 'Painted steel', new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .54, metalness: .13,
  }))
  for (const { x, z, w, d, h } of walls) stonework.add(x, h / 2, z, w, h, d, stone, .008)
  for (const b of cover) obstacle(b, stonework.add, metal.add)
  canopy(stonework.add, metal.add)
  endWall(scene, stonework.add, metal.add)
  stonework.finish()
  metal.finish()
}
