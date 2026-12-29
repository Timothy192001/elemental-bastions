import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionColors } from '../../bases/core/index.ts'
import { heightAt } from '../../game/terrain.ts'
import type { Army } from './army.ts'

const gold = 0xe5af58
const wood = 0x663522
const steel = 0xcadce1

// One indexed geometry per kit, including its fittings and heraldry.
function kit(kind: number, dye: FactionColors): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  function add(g: THREE.BufferGeometry, tint: number, x: number, y: number, z: number, pitch = 0, roll = 0) {
    const color = new THREE.Color(tint)
    const rgb = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)
    for (let j = 0; j < rgb.count; j++) rgb.setXYZ(j, color.r, color.g, color.b)
    parts.push(g.setAttribute('color', rgb).rotateX(pitch).rotateZ(roll).translate(x, y, z))
  }
  const bar = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
  const shaft = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 6)
  if (kind === 0) {
    // Curved shield with a raised rim, lozenge boss and a leather grip.
    for (let j = -1; j <= 1; j++) {
      const angle = j * 0.33
      const z = j ? -0.057 : 0
      const x = j * 0.307
      add(bar(0.32, j ? 1.14 : 1.28, 0.087).rotateY(angle), gold, x, 0, z)
      add(bar(0.294, j ? 1.05 : 1.19, 0.102).rotateY(angle), j ? dye.dark : dye.main, x, 0, z)
    }
    add(bar(0.32, 0.32, 0.05), gold, 0, 0, 0.068, 0, Math.PI / 4)
    add(shaft(0.115, 0.085), steel, 0, 0, 0.11, Math.PI / 2)
    add(bar(0.07, 0.46, 0.16), wood, 0, 0, -0.1)
  } else if (kind === 1) {
    add(shaft(0.029, 2.3), wood, 0, 0.41, 0)
    add(shaft(0.05, 0.16), gold, 0, 1.48, 0)
    add(new THREE.ConeGeometry(0.105, 0.42, 5), steel, 0, 1.77, 0)
    add(bar(0.052, 0.29, 0.43), dye.main, 0, 1.23, -0.22, 0.13)
    add(bar(0.055, 0.046, 0.43), gold, 0, 1.34, -0.2, 0.13)
  } else if (kind === 2) {
    add(shaft(0.042, 1.52), wood, 0, 0.31, 0)
    add(bar(0.22, 0.26, 0.51), 0x435366, 0, 1, 0)
    for (const z of [-0.23, 0.23]) add(bar(0.25, 0.3, 0.09), steel, 0, 1, z)
    add(bar(0.238, 0.28, 0.125), gold, 0, 1, 0)
    add(shaft(0.056, 0.2), dye.main, 0, 0.72, 0)
  } else if (kind === 3) {
    add(shaft(0.04, 0.38), gold, 0, 0, 0)
    for (const sign of [-1, 1]) {
      add(shaft(0.032, 0.38), wood, 0, sign * 0.35, -0.048, -sign * 0.28)
      add(shaft(0.022, 0.36), gold, 0, sign * 0.67, -0.212, -sign * 0.69)
    }
    add(shaft(0.009, 1.6), 0xe6dbba, 0, 0, -0.32)
  } else {
    add(shaft(0.028, 1.35), gold, 0, 0, 0)
    add(new THREE.ConeGeometry(0.075, 0.24, 5), steel, 0, 0.76, 0)
    add(bar(0.13, 0.34, 0.025), dye.accent, 0, -0.58, 0)
  }
  const result = mergeGeometries(parts)
  for (const g of parts) g.dispose()
  return result
}

export class Equipment {
  readonly group = new THREE.Group()
  readonly meshes: THREE.InstancedMesh[] = []
  private readonly metal = new THREE.MeshLambertMaterial({ vertexColors: true })
  private readonly arrow = new THREE.MeshBasicMaterial({ vertexColors: true })
  private readonly army: Army
  // The siege map is static. Sample its rolling ground once at metre intervals.
  private readonly heights = new Float32Array(128 * 160)
  private readonly base: number
  private readonly point = new Float64Array(3)
  private targetY = 0

  constructor(army: Army, ground = heightAt) {
    this.army = army
    this.base = army.match.ground.field.bounds.minZ - 1
    for (let i = 0; i < this.heights.length; i++) this.heights[i] = ground((i & 127) - 64, this.base + (i >> 7))
    this.group.name = 'Grand army'
    const dye = FACTION_COLORS[army.match.o.attacker]
    for (let i = 0; i < 5; i++) {
      const mesh = new THREE.InstancedMesh(kit(i, dye), i === 4 ? this.arrow : this.metal, army.size / 4)
      mesh.name = ['Shields', 'Pikes', 'Siege hammers', 'Longbows', 'Volley'][i]
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
      this.meshes.push(mesh)
    }
  }

  // Fill Y in place so a terrain lookup never passes doubles across a call.
  private sampleGround(): void {
    const h = this.heights
    const u = Math.max(0, Math.min(126, this.point[0] + 64))
    const v = Math.max(0, Math.min(158, this.point[2] - this.base))
    const j = (v | 0) * 128 + (u | 0)
    const dx = u - (u | 0)
    const dz = v - (v | 0)
    const a = h[j] + dx * (h[j + 1] - h[j])
    this.point[1] = a + dz * (h[j + 128] + dx * (h[j + 129] - h[j + 128]) - a)
  }

  update(): void {
    const a = this.army
    this.group.visible = a.match.phase !== 'intro_cutscene'
    if (!this.group.visible) return
    if (a.volley > 0) {
      this.point[0] = a.tx
      this.point[2] = a.tz
      this.sampleGround()
      this.targetY = this.point[1] + a.ty
    }
    for (let k = 0; k < 5; k++) this.meshes[k].count = 0
    for (let i = 0; i < a.figures.length; i++) {
      const f = a.figures[i]
      const kind = i % 4
      if (kind === 3 && a.volley > 0 && (!a.still || i % 12 === 3)) this.shot(i)
      if (!f.alive) continue
      this.point[0] = f.x
      this.point[2] = f.z
      this.sampleGround()
      const y = this.point[1]
      const s = Math.sin(f.yaw)
      const c = Math.cos(f.yaw)
      const bob = a.still ? 0 : Math.sin(a.time * (f.pace > 1 ? 12 : 2) + i * 4.38) * (f.pace > 1 ? 0.045 : 0.008)
      const blow = f.swing < 0 ? 0 : Math.sin(f.swing * 5.236)
      const brace = a.brace
      const reach = kind === 0 ? 0.45 + brace * 0.13 : kind === 3 ? 0.35 + blow * 0.19 : 0.13
      const side = kind === 0 ? 0.28 * (1 - brace) : kind === 3 ? 0.39 : -0.42
      const pitch = kind === 0 ? -0.21 + brace * 0.21 : kind === 1 ? 0.16 + 0.82 * brace + blow * 0.52 :
        kind === 2 ? -0.41 + blow * 1.88 : -0.3 - blow * 0.4
      const lift = kind === 0 ? 0.91 + brace * 0.22 : kind === 3 ? 1.06 + blow * 0.34 : 1.03
      const mesh = this.meshes[kind]
      const matrix = mesh.instanceMatrix.array
      const k = mesh.count++ * 16
      const u = Math.sin(pitch + bob) * f.scale
      const v = Math.cos(pitch + bob) * f.scale
      matrix[k] = c * f.scale
      matrix[k + 2] = -s * f.scale
      matrix[k + 4] = s * u
      matrix[k + 5] = v
      matrix[k + 6] = c * u
      matrix[k + 8] = s * v
      matrix[k + 9] = -u
      matrix[k + 10] = c * v
      matrix[k + 12] = f.x + c * side + s * reach
      matrix[k + 13] = y + lift * f.scale + bob
      matrix[k + 14] = f.z + c * reach - s * side
    }
    for (let k = 0; k < 5; k++) {
      const mesh = this.meshes[k]
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true
    }
  }

  private shot(i: number): void {
    const a = this.army
    const t = a.flight(i)
    if (t < 0 || t > 1) return
    const x = a.fromX(i)
    const z = a.fromZ(i)
    this.point[0] = x
    this.point[2] = z
    this.sampleGround()
    const y = this.point[1] + 1.47
    const dx = a.tx + Math.sin(i * 25.3) * 1.75 - x
    const dz = a.tz + Math.cos(i * 21) - z
    const dy = this.targetY - y
    const range = Math.sqrt(dx * dx + dz * dz)
    const arch = 4 + 0.12 * range + i % 3
    // Local Y follows the tangent of the ballistic arc.
    const rise = dy + arch * 4 * (1 - 2 * t)
    const length = Math.sqrt(range * range + rise * rise) || 1
    const c = range ? dz / range : 1
    const s = range ? dx / range : 0
    const mesh = this.meshes[4]
    const matrix = mesh.instanceMatrix.array
    const k = mesh.count++ * 16
    matrix[k] = c
    matrix[k + 2] = -s
    matrix[k + 4] = dx / length
    matrix[k + 5] = rise / length
    matrix[k + 6] = dz / length
    matrix[k + 8] = s * rise / length
    matrix[k + 9] = -range / length
    matrix[k + 10] = c * rise / length
    matrix[k + 12] = x + dx * t
    matrix[k + 13] = y + dy * t + arch * 4 * t * (1 - t)
    matrix[k + 14] = z + dz * t
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const mesh of this.meshes) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    this.metal.dispose()
    this.arrow.dispose()
  }
}
