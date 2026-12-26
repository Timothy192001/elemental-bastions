import * as T from 'three'
import { surfaceTextures } from '../../art/surface-textures.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { skyline, styles, type Corners } from './rules.ts'

/** One draw per shape, with colours and transforms baked once. */
function batch(geometry: T.BufferGeometry, material: T.Material) {
  const parts: T.Matrix4[] = []
  const colours: T.Color[] = []
  const part = new T.Object3D()
  return {
    put(x: number, y: number, z: number, w: number, h: number, d: number, colour: number, roll = 0, yaw = 0) {
      part.position.set(x, y, z)
      part.rotation.set(0, yaw, roll, 'YXZ')
      part.scale.set(w, h, d)
      part.updateMatrix()
      parts.push(part.matrix.clone())
      colours.push(new T.Color(colour))
    },
    finish(root: T.Group) {
      const mesh = new T.InstancedMesh(geometry, material, parts.length)
      parts.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, colours[i])
      })
      mesh.receiveShadow = true
      root.add(mesh)
      return mesh
    },
  }
}

function pennant() {
  const g = new T.PlaneGeometry(1, 1, 10, 8)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), drop = 0.5 - p.getY(i)
    p.setXYZ(i, x, p.getY(i) + 0.38 * Math.abs(x) * drop, drop * (0.08 + 0.07 * Math.sin(16 * x)))
  }
  g.computeVertexNormals()
  return g
}

export function scenery(root: T.Group, c: Corners, faction: FactionId, seed: number, visiting = false) {
  const rng = makeRng(seed ^ 893)
  const style = styles[faction]
  const maps = typeof ImageData === 'undefined' ? null : surfaceTextures('ashlar', 71)
  const stone = new T.MeshStandardMaterial({ ...maps, roughness: 0.94 })
  const matte = new T.MeshStandardMaterial({ roughness: 0.88 })
  const fabric = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 1 })
  const masonry = batch(new T.BoxGeometry(), stone)
  const trim = batch(new T.BoxGeometry(), matte)
  const cloth = batch(pennant(), fabric)
  const roof = batch(new T.CylinderGeometry(0.21, Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4), matte)
  const wood = 0x644330, brass = 0xd29b50, straw = 0xd6ab64
  for (const { x, z, width, height } of skyline(faction, seed)) {
    let y = 0
    for (let j = 0; j < style.tiers; j++) {
      const w = width * (1 - j * 0.135)
      const h = j === 0 ? height : 4.5
      masonry.put(x, y + h / 2, z, w, h, w, style.wall)
      y += h
      for (const s of [-1, 1]) {
        for (let k = -1; k <= 1; k++) {
          const light = rng() < 0.32 ? 0xffca76 : 0x322637
          trim.put(x + k * w / 4, y - 1.8, z + s * w / 2, w * 0.115, 2, 0.18, light)
          trim.put(x + s * w / 2, y - 1.8, z + k * w / 4, 0.18, 2, w * 0.115, light)
        }
      }
      trim.put(x, y - 3.2, z, w + 0.4, 0.38, w + 0.4, wood)
      trim.put(x, y, z, w + 1.8, 0.45, w + 1.8, style.roof)
      roof.put(x, y + style.pitch / 2, z, w + 2, style.pitch, w + 2, style.roof)
      y += style.pitch * 0.72
    }
    if (style.crown === 'gable') {
      roof.put(x, y + 1.6, z, width * 0.84, 4, 3.1, style.roof)
      trim.put(x, y + 3.65, z, width * 0.48, 0.35, 1, brass)
    } else if (style.crown === 'lantern') {
      trim.put(x, y + 1.6, z, 2.8, 3.2, 2.8, 0xffad47)
      roof.put(x, y + 4, z, 4.6, 2, 4.6, wood)
    } else if (style.crown === 'spire') {
      roof.put(x, y + 3, z, 2.6, 7, 2.6, brass)
      trim.put(x, y + 7, z, 0.25, 3, 0.25, brass)
    } else {
      trim.put(x, y + 3, z, 0.26, 7, 0.26, wood)
      trim.put(x, y + 6, z, 4, 0.22, 0.22, brass)
      cloth.put(x, y + 3.7, z + 0.16, 3.5, 4.6, 1, style.cloth)
    }
  }

  // Short courses of partly buried curb stones at the wall returns.
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      masonry.put(side * 36.46, 0, end * (23 + i * 1.22), 0.46, 0.19 + rng() * 0.12, 1.17, 0xa99780)
      masonry.put(side * (19 + i * 1.22), 0, end * 39.4, 1.17, 0.18 + rng() * 0.1, 0.4, 0x937e68)
    }
  }

  // A hanging trade colour on the end post of each canopy (`c.stalls`: those that stand here).
  for (const { x, z } of c.stalls) {
    const post = x - c.m * 0.78
    trim.put(post, 1.61, z + 1.17, 0.085, 3.22, 0.085, wood)
    trim.put(post, 3.12, z + 1.17, 0.09, 0.08, 0.92, brass)
    cloth.put(post - c.m * 0.06, 2.63, z + 1.17, 0.76, 0.97, 1, style.cloth, 0, -c.m * Math.PI / 2)
  }

  // Straw cuffs on the city's padded targets and leaning staves at the rack.
  const cuff = batch(new T.CylinderGeometry(0.25, 0.26, 1, 16), matte)
  for (const j of [-1, 0, 1]) {
    for (const y of [0.93, 1.46]) cuff.put(c.t * 30, y, c.yardZ + j * 5, 0.84, 0.104, 1, straw)
  }
  for (let k = -2; k <= 2; k++) {
    const x = c.t * (29 + k * 0.26)
    const z = c.rackZ
    trim.put(x, 1.16, z, 0.046, 2.36, 0.046, wood, 0.19, Math.PI / 2)
    trim.put(x, 2.34, z + 0.226, 0.075, 0.18, 0.075, brass, 0.19, Math.PI / 2)
  }

  // Feathered footprints of cart wheels and swept practice circles, flush with the earth.
  const dust = new T.MeshBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  })
  function wear(g: T.BufferGeometry, ring: boolean) {
    const p = g.attributes.position
    const rgba = []
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i)
      const edge = ring ? Math.abs(Math.hypot(x, z) - 1.62) / 0.11 : Math.max(Math.abs(x) * 2, Math.abs(z) * 2)
      rgba.push(1, 1, 1, Math.max(0, 1 - edge * edge) * (0.12 + rng() * 0.23))
      if (!ring) p.setX(i, x + Math.sin(z * 10) * 0.34)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(rgba, 4))
    return batch(g, dust)
  }
  const circle = wear(new T.RingGeometry(1.51, 1.73, 56, 3).rotateX(-Math.PI / 2), true)
  const rut = wear(new T.PlaneGeometry(1, 1, 6, 48).rotateX(-Math.PI / 2), false)
  for (const s of [-1, 1]) {
    circle.put(c.t * 29, 0, c.yardZ + s * 5, 1, 1, 1, 0xffdfaa)
    rut.put(c.m * (22 + s * 0.78), 0, c.marketZ, 0.49, 1, 21, 0x57351f)
    if (!visiting) rut.put(s * 1.3, 0, -10, 0.43, 1, 29, 0x673f24)
  }

  const meshes = [masonry, trim, roof, cloth, cuff, circle, rut].map(b => b.finish(root))
  return () => {
    for (const mesh of meshes) {
      mesh.dispose()
      mesh.geometry.dispose()
    }
    for (const m of [matte, fabric, stone, dust]) m.dispose()
    if (maps) for (const map of Object.values(maps)) map.dispose()
  }
}
