import * as THREE from 'three'
import type { Block } from './types'

// All markings are baked once. The floor receives the same light and moving
// shadows as the concrete, without transparent planes under the player's feet.
function surface(width: number, height = width) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}

function texture(c: CanvasRenderingContext2D) {
  const map = new THREE.CanvasTexture(c.canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

// The coarsest layers describe the different pours. Narrow vertical passes
// leave traces of water on the shuttering. The seed stays fixed across visits.
export function castSurface() {
  const c = surface(1024)
  let seed = 3581
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  c.fillStyle = '#e4e1d9'
  c.fillRect(0, 0, 1024, 1024)
  for (const [w, h, opacity] of [[12, 10, .105], [44, 40, .08], [124, 13, .065], [285, 272, .085], [1024, 1024, .14]]) {
    const field = surface(w, h)
    const pixels = field.createImageData(w, h)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const value = random() * 255
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
      pixels.data[i + 3] = 255
    }
    field.putImageData(pixels, 0, 0)
    c.globalAlpha = opacity
    c.globalCompositeOperation = 'soft-light'
    c.drawImage(field.canvas, 0, 0, 1024, 1024)
  }
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 1
  for (let i = 0; i < 4400; i++) {
    const x = random() * 1024, y = random() * 1024, r = .55 + random() ** 5 * 2.7
    c.fillStyle = 'rgba(42,36,28,' + (.06 + random() * .27) + ')'
    c.fillRect(x, y, r, r * .72)
    c.fillStyle = '#fff8'
    c.fillRect(x, y + r * .72, r, .7)
  }

  // 1.8 x 0.9 m panels with four recessed tie holes per sheet.
  for (let x = 0; x < 1024; x += 512) {
    for (let y = 0; y < 1024; y += 256) {
      c.fillStyle = random() > .5 ? '#7763480a' : '#fff1'
      c.fillRect(x, y, 512, 256)
      c.fillStyle = '#40382965'
      c.fillRect(x, y, 512, 2.2)
      c.fillRect(x, y, 2.2, 256)
      c.fillStyle = '#fff9'
      c.fillRect(x, y + 2.2, 512, 1.3)
      c.fillRect(x + 2.2, y, 1.3, 256)
      for (const u of [82, 430]) for (const v of [64, 192]) {
        const gradient = c.createLinearGradient(0, y + v - 6, 0, y + v + 6)
        gradient.addColorStop(0, '#3a3934')
        gradient.addColorStop(.35, '#716f69')
        gradient.addColorStop(.91, '#aaa79e')
        gradient.addColorStop(1, '#fffbeb')
        c.beginPath()
        c.arc(x + u, y + v, 5.8, 0, Math.PI * 2)
        c.fillStyle = gradient
        c.fill()
      }
    }
  }
  const map = texture(c)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  return map
}

export function floorSurface(blocks: Block[]) {
  const px = 96
  const c = surface(16 * px, 23 * px)
  const white = '#fffcf2', orange = '#ff671e', graphite = '#484e4c'
  c.fillStyle = '#bfbdb6'
  c.fillRect(0, 0, c.canvas.width, c.canvas.height)
  c.scale(px, px)
  c.translate(8, 14)
  for (let x = -8; x < 8; x++) for (let z = -14; z < 9; z++) {
    c.fillStyle = (x + z * 5) % 3 === 0 ? '#72674509' : '#fff1'
    c.fillRect(x, z, 1, 1)
    c.fillStyle = '#38352e50'
    c.fillRect(x, z, .011, 1)
    c.fillRect(x, z, 1, .011)
    c.fillStyle = '#fff7'
    c.fillRect(x + .011, z, .009, 1)
    c.fillRect(x, z + .011, 1, .009)
  }

  for (const sign of [-1, 1]) {
    c.fillStyle = white
    c.fillRect(.77 * sign - .022, -12.6, .044, 19.2)
    for (let i = -10; i <= 80; i++) {
      const major = i % 5 === 0
      c.fillStyle = major ? white : '#faf6e1b0'
      c.fillRect(.747 * sign, 4 - i * .2, (major ? -.19 : -.068) * sign, major ? .034 : .016)
    }
    for (const metre of [0, 5, 10, 15]) {
      const z = 4 - metre
      c.fillStyle = orange
      c.fillRect(.755 * sign, z - .043, 1.07 * sign, .086)
      c.fillRect(1.77 * sign, z, .055 * sign, .31)
      c.fillStyle = graphite
      c.font = 'bold 0.31px monospace'
      c.textAlign = 'center'
      c.fillText(String(metre).padStart(2, '0') + ' M', 1.25 * sign, z + .36)
    }
    c.fillStyle = white
    c.fillRect(7.24 * sign, -13.22, .06 * sign, 21.48)
  }
  // A directional chevron and the start line stay visible around the feet.
  for (const z of [2.84, -2.16, -7.16, -12.16]) {
    c.beginPath()
    c.moveTo(-.28, z + .2)
    c.lineTo(0, z)
    c.lineTo(.28, z + .2)
    c.strokeStyle = white
    c.lineWidth = .066
    c.stroke()
  }
  c.fillStyle = white
  c.fillRect(-.77, 4, 1.54, .075)

  // Soft contact darkening remains even when dynamic shadows are disabled.
  c.save()
  for (const b of blocks) {
    for (const [spread, alpha] of [[.44, .28], [.1, .5]]) {
      c.shadowColor = 'rgba(28,25,20,' + alpha + ')'
      c.shadowBlur = px * spread
      c.fillStyle = '#575550'
      c.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d)
    }
  }
  c.restore()
  const image = c.getImageData(0, 0, c.canvas.width, c.canvas.height)
  let seed = 421
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    const noise = (seed >>> 27) - 16
    image.data[i] += noise
    image.data[i + 1] += noise
    image.data[i + 2] += noise
  }
  c.putImageData(image, 0, 0)
  return texture(c)
}

export function stationNumber() {
  const c = surface(1024)
  c.fillStyle = '#fffdf1'
  c.beginPath()
  c.roundRect(70, 131, 527, 762, 261)
  c.roundRect(227, 282, 213, 460, 106)
  c.fill('evenodd')
  c.beginPath()
  c.moveTo(660, 271)
  c.lineTo(837, 146)
  c.lineTo(937, 146)
  c.lineTo(937, 878)
  c.lineTo(782, 878)
  c.lineTo(782, 355)
  c.lineTo(660, 436)
  c.fill()
  return texture(c)
}
