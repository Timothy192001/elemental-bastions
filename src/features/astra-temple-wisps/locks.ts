import { BufferGeometry, Float32BufferAttribute, type Color } from 'three'
import type { BodyParts } from '../../game/body-parts.ts'
import type { CaptainLod } from '../../game/captain.ts'

type Parts = ReturnType<CaptainLod['parts']>

// On the exported sheet the cropped strip starts here, followed by
// brows and lashes. Only the two longer styles have loose ends.
const croppedV = 0.705

// Metres in the export's bind pose, +Z forward. Both the hood and the
// eyebrows can be joined to other parts. Check the label on each vertex.
function rimHeight(parts: Parts): number {
  let high = -Infinity
  for (const { geo } of parts) {
    const marks = geo.userData.parts as BodyParts | undefined
    if (!marks) continue
    const cloth = marks.names.map(n => /^(Hood|Helmet|Collar|Headband)/.test(n))
    const pos = geo.getAttribute('position')
    for (let i = 0; i < marks.of.length; i++) {
      if (cloth[marks.of[i]]) high = Math.max(high, pos.getY(i))
    }
  }
  return high
}

// Intersect a lateral ray with all layers of the haircut and take the
// outer surface. Even a sparse cap has triangles between its rows of hair.
function outline(geo: BufferGeometry, y: number, z: number, side: number): number {
  const marks = geo.userData.parts as BodyParts
  const hair = marks.names.indexOf('Hair')
  const pos = geo.getAttribute('position'), uv = geo.getAttribute('uv')
  const idx = geo.index!.array
  let outer = 0
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2]
    if (marks.of[a] !== hair || uv.getY(a) >= croppedV) continue
    const ay = pos.getY(a), az = pos.getZ(a)
    const by = pos.getY(b) - ay, bz = pos.getZ(b) - az
    const cy = pos.getY(c) - ay, cz = pos.getZ(c) - az
    const area = by * cz - cy * bz
    if (Math.abs(area) < 1e-10) continue
    const u = ((y - ay) * cz - (z - az) * cy) / area
    const v = (by * (z - az) - bz * (y - ay)) / area
    if (u < 0 || v < 0 || u + v > 1) continue
    outer = Math.max(outer, side * (pos.getX(a) * (1 - u - v) + pos.getX(b) * u + pos.getX(c) * v))
  }
  return outer
}

// Heights relative to the eyes, distance forward, drop, outward sweep,
// turn towards the cheek or nape, half width and bow, in millimetres.
// Stagger the long lock and its finer neighbour on opposite sides.
const cuts = [
  [ 1, 22,  16, 56, 12,   6, 5.5, 7],
  [ 1, 31,  30, 44,  5,  10, 3.5, 4],
  [ 1, 12, -47, 43, 12,  -7, 5.3, 6],
  [ 1, 19, -62, 37, 10, -14, 3.4, 3],
  [-1, 24,  13, 47, 15,   9, 5.0, 5],
  [-1, 32,  29, 55,  4,   5, 4.2, 6],
  [-1, 14, -46, 52,  8,  -5, 5.7, 8],
  [-1, 22, -60, 43, 13, -15, 3.2, 5],
] as const

// Ease in over the cards and leave a translucent edge on the last few hairs.
const density = [0, 0.09, 0.47, 0.86, 0.98, 0.94, 0.86, 0.48]
const sections = density.length - 1
const facets = 6

export function locks(parts: Parts, hair: BufferGeometry, colour: Color): BufferGeometry | null {
  const eyes = parts.find(p => p.mesh.name === 'Eyes')?.geo
  if (!eyes || !hair.index || !hair.userData.parts || !hair.getAttribute('uv')) return null
  if (!eyes.boundingBox) eyes.computeBoundingBox()
  const eye = (eyes.boundingBox!.min.y + eyes.boundingBox!.max.y) * 0.5
  const floor = rimHeight(parts) + 0.022
  if (floor > eye - 0.018) return null

  const positions: number[] = [], colours: number[] = [], triangles: number[] = []
  for (const [side, height, forward, length, out, sweep, width, bow] of cuts) {
    const y = eye + height * 0.001, z = forward * 0.001
    const x = outline(hair, y, z, side)
    // An empty ray, or a hit too close to the brow, gets no lock.
    if (x < 0.071 || x > 0.105) continue
    const drop = Math.min(y - floor, length * 0.001)
    const start = positions.length / 3
    for (let j = 0; j <= sections; j++) {
      const t = j / sections, arc = Math.sin(Math.PI * t)
      // Sink the root into the cards. Turn the flattened section along
      // the curve so the fine edge catches light as the head turns.
      const cx = side * (x + (-6 * (1 - t) + out * t + bow * arc * t * 1.7) * 0.001)
      const cy = y - drop * t
      const cz = z + (sweep * t + (forward > 0 ? -3.5 : 4) * arc) * 0.001
      if (j === sections) {
        positions.push(cx, cy, cz)
        colours.push(colour.r, colour.g, colour.b, density[j])
        break
      }
      const radius = width * 0.001 * (1 - t) * (1 + t * 0.65)
      const twist = side * (forward > 0 ? 1 : -1) * (0.28 + 0.64 * t)
      const cos = Math.cos(twist), sin = Math.sin(twist)
      for (let k = 0; k < facets; k++) {
        const angle = k * Math.PI * 2 / facets
        const across = radius * Math.sin(angle), thick = radius * 0.52 * Math.cos(angle)
        positions.push(cx + thick * cos - across * sin, cy, cz + thick * sin + across * cos)
        const tone = (0.68 + 0.42 * arc + 0.22 * t) * (k % 3 === 0 ? 1.16 : 0.83)
        colours.push(colour.r * tone, colour.g * tone, colour.b * tone, density[j])
        const a = start + j * facets + k, b = start + j * facets + (k + 1) % facets
        if (j + 1 === sections) triangles.push(a, b, start + sections * facets)
        else triangles.push(a, b, a + facets, b, b + facets, a + facets)
      }
    }
  }
  if (!positions.length) return null
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new Float32BufferAttribute(colours, 4))
  g.setIndex(triangles)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}
