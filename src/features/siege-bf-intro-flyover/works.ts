// Interim slit trenches for builds without the separate battlefield works.
// The floor stays on the real terrain. Two banks of excavated earth with
// timber facing put the floor below the firing step without cutting the map.
import * as T from 'three'
import { makeRng, toElement } from '../../bases/core/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { isOpen } from '../../bases/siege/field/index.ts'
import type { CutsceneOptions } from '../../bases/siege/cutscene/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { FLOW_TEX, noiseUniform } from '../../game/element-glsl.ts'

interface Guard { x: number; y: number; z: number; yaw: number; side: ElementId; seed: number }

// Share one mipmapped grain across the three batches. Leave the game's
// noise sampler alone: its other users need unfiltered seams.
function grit(seed: number): T.DataTexture {
  const source = noiseUniform().value!.image.data
  const pixels = new Uint8Array(source.length)
  const random = makeRng(seed + 63)
  for (let i = 0; i < pixels.length; i += 4) {
    const value = Math.min(255, 54 + source[i] * 0.57 + source[i + 3] * 0.32 + random() * 60)
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value
    pixels[i + 3] = 255
  }
  const map = new T.DataTexture(pixels, FLOW_TEX.size, FLOW_TEX.size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

export class Works {
  readonly group = new T.Group()
  readonly guards: Guard[] = []
  private readonly material: T.MeshStandardMaterial
  private readonly meshes: T.InstancedMesh[] = []

  constructor(m: SiegeMatch, o: CutsceneOptions, low: boolean) {
    const map = grit(m.o.seed)
    this.material = new T.MeshStandardMaterial({
      map, bumpMap: low ? null : map, bumpScale: 0.028, roughness: 0.98, vertexColors: true,
    })
    const random = makeRng(m.o.seed + 1210)
    const f = m.ground.field
    const gate = o.stage.gate.z
    const box = new T.BoxGeometry()
    const clod = new T.DodecahedronGeometry(0.5, low ? 0 : 1)
    const bag = new T.SphereGeometry(0.5, low ? 7 : 10, low ? 4 : 6)
    // Break up the silhouette with continuous displacement, so duplicated
    // corners on the UV seam move together. Darken the buried edges.
    const point = new T.Vector3()
    for (const g of [clod, bag, box]) {
      const pos = g.attributes.position
      const tones = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos, i)
        if (g === clod) {
          point.normalize()
          g.attributes.normal.setXYZ(i, point.x, point.y, point.z)
          point.multiplyScalar(0.5 + 0.055 * Math.sin(point.x * 7 + point.y * 4) * Math.cos(point.z * 6))
          pos.setXYZ(i, point.x, point.y, point.z)
        }
        const shade = 1 + point.y * (g === box ? 0.55 : 1.12)
        tones.setXYZ(i, shade, shade, shade)
      }
      g.setAttribute('color', tones)
    }
    const obj = new T.Object3D()
    const batch = (geometry: T.BufferGeometry, count: number) => {
      const mesh = new T.InstancedMesh(geometry, this.material, count)
      mesh.receiveShadow = true
      mesh.count = 0
      this.meshes.push(mesh)
      this.group.add(mesh)
      const tint = new T.Color()
      return (x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, color: number, tilt = 0) => {
        obj.position.set(x, y, z)
        obj.rotation.set(tilt, yaw, 0, 'YXZ')
        obj.scale.set(w, h, d)
        obj.updateMatrix()
        mesh.setMatrixAt(mesh.count, obj.matrix)
        mesh.setColorAt(mesh.count++, tint.setHex(color).multiplyScalar(0.75 + random() * 0.48))
      }
    }
    const timber = batch(box, 960), earth = batch(clod, 480), sacks = batch(bag, 320)
    for (let line = 0; line < 2; line++) {
      const sign = line ? -1 : 1
      const side = toElement(line ? m.o.defender : m.o.attacker)
      const z0 = gate - (line ? 57 : 78)
      for (const flank of [-1, 1]) {
        for (let i = 0; i < 20; i++) {
          const x = flank * (5.5 + i) - (line ? -2 : 2.8)
          const dz = (i % 8 < 4 ? 1 : -1) * 0.46
          const z = z0 + Math.abs((i + 0.5) % 8 - 4) * -0.46 + flank * 1.3
          // Keep the rally tent and the shield detail at the first turn clear.
          if (!line && x > -16 && x < 0) continue
          if (!isOpen(f, x, z, 1.25)) continue
          const yaw = -flank * Math.atan(dz)
          const y = o.ground(x, z)
          timber(x, y + 0.015, z, 1.16, 0.095, 1.54, yaw, 0x372620)
          for (const dir of [-1, 1]) {
            const face = dir === sign
            const h = face ? 0.94 : 0.68
            earth(x, y + 0.15, z + dir * 1.56, 2.15, h * 1.88, 1.98, yaw + 0.22 * Math.sin(i * 5), 0x815f43, dir * 0.4)
            timber(x, y + h * 0.42, z + dir * 0.84, 1.19, h, 0.14, yaw, 0x543928)
            timber(x - 0.42, y + h * 0.47, z + dir * 0.72 - dz * flank * 0.42, 0.13, h + 0.26, 0.14, yaw, 0x886744, dir * 0.09)
            if (!low) {
              timber(x, y + h * 0.78, z + dir * 0.79, 1.16, 0.14, 0.09, yaw, 0x876045)
              earth(x + random(), y + 0.08, z + dir * (2 + random()), 0.85, random() * 0.46 + 0.18, 0.61, yaw, 0x85644a)
            }
            sacks(x, y + h, z + dir * 1.05, 1.36, 0.39, 0.85, yaw, 0xb69b70, random() * 0.21)
            if (face && i % 4 !== 0) sacks(x + 0.18, y + h + 0.24, z + dir * 1.04, 1.24, 0.36, 0.8, yaw, 0xb59a72)
          }
          if (i % 2 === 0) {
            this.guards.push({ x, y: y + 0.065, z, yaw: (line ? Math.PI : 0) + yaw * 0.6, side, seed: random() })
            timber(x + 0.42, y + 1.15, z, 0.047, 2.32, 0.047, yaw, 0x624530, sign * 0.25)
          }
        }
      }
    }
    this.group.name = 'flyover-earthworks'
    for (const mesh of this.meshes) mesh.computeBoundingSphere()
  }

  draw(o: CutsceneOptions, t: number): void {
    for (let i = 0; i < this.guards.length; i++) {
      const s = this.guards[i]
      o.crowd.add(s.side, s.x, s.y, s.z, s.yaw, 1, 'idle', t + s.seed * 4, 0, 0, 0, 0, s.seed)
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of this.meshes) {
      m.geometry.dispose()
      m.dispose()
    }
    this.material.map?.dispose()
    this.material.dispose()
  }
}
