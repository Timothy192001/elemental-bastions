// Chaos Siege's looks on Mars Hill (Tim, 11 Dec): dark blood pooling under the fallen, the two sides' war
// camps at each end of the field, and the litter of battle (spears and arrows stuck in the ground). Rules and
// numbers are in chaos.ts; game.ts decides who fell where.
import * as THREE from 'three'
import { bloodSize, bloodSpread, CHAOS } from './chaos.ts'
import { ELEMENTS, type ElementId } from './elements.ts'
import { surfaceAt } from './terrain.ts'

/** A soft, ragged blob (white = blood) drawn once in code: a few overlapping splats, darker in the middle. */
function bloodTexture(): THREE.Texture {
  const n = 128
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.clearRect(0, 0, n, n)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2
    const d = i === 0 ? 0 : rnd() * n * 0.22
    const x = n / 2 + Math.cos(a) * d
    const y = n / 2 + Math.sin(a) * d
    const r = n * (i === 0 ? 0.3 : 0.08 + rnd() * 0.13)
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, 'rgba(255,255,255,0.95)')
    grd.addColorStop(0.7, 'rgba(255,255,255,0.75)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  // droplets thrown off the edge
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2
    const d = n * (0.3 + rnd() * 0.16)
    g.fillStyle = 'rgba(255,255,255,0.8)'
    g.beginPath()
    g.arc(n / 2 + Math.cos(a) * d, n / 2 + Math.sin(a) * d, 1 + rnd() * 2.6, 0, Math.PI * 2)
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  return t
}

/**
 * Blood pools: one instanced quad mesh laid on the drawn ground, always in the scene (count 0 when empty, so no
 * program changes mid-match). It multiplies the ground by a dark red, so it reads as blood in any light and on
 * any ground colour. Each pool spreads after the fall (`bloodSpread`); the oldest is reused when the cap is reached.
 */
export class BloodPools {
  readonly mesh: THREE.InstancedMesh
  private readonly alpha: THREE.InstancedBufferAttribute
  private readonly birth: Float32Array
  private readonly size: Float32Array
  private readonly yaw: Float32Array
  private readonly px: Float32Array
  private readonly pz: Float32Array
  private n = 0
  private cap: number
  private growing = 0
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly qy = new THREE.Quaternion()
  private readonly nrm = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor(scene: THREE.Scene, readonly max: number) {
    this.cap = max
    const geo = new THREE.PlaneGeometry(1, 1)
    geo.rotateX(-Math.PI / 2)
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)
    this.alpha.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aAlpha', this.alpha)
    this.birth = new Float32Array(max)
    this.size = new Float32Array(max)
    this.yaw = new Float32Array(max)
    this.px = new Float32Array(max)
    this.pz = new Float32Array(max)
    const mat = new THREE.MeshBasicMaterial({
      map: bloodTexture(),
      transparent: true,
      depthWrite: false,
      fog: false,
      // ground x the pool's colour: a dark, wet red on grass, dirt or stone
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    })
    const dark = CHAOS.blood.darken.toFixed(3)
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vBloodA;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBloodA = aAlpha;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vBloodA;')
        .replace(
          '#include <opaque_fragment>',
          `float bA = diffuseColor.a * vBloodA * ${dark};
           // fresh blood is a deep red, the thick middle nearly black
           vec3 blood = mix(vec3(0.42, 0.035, 0.03), vec3(0.16, 0.01, 0.01), smoothstep(0.6, 0.95, diffuseColor.a));
           gl_FragColor = vec4(mix(vec3(1.0), blood, bA), 1.0);`,
        )
    }
    mat.customProgramCacheKey = () => 'eb-blood'
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.mesh.name = 'blood-pools'
    scene.add(this.mesh)
  }

  /** How many pools the device keeps (fewer on a phone); never more than built. */
  setCap(cap: number): void {
    this.cap = Math.max(1, Math.min(this.max, cap))
  }

  /** A new pool under a fallen body. `roll` 0..1 picks its size and turn. */
  add(x: number, z: number, time: number, roll: number): void {
    const i = this.n % this.cap
    this.n++
    this.birth[i] = time
    this.size[i] = bloodSize(roll)
    this.yaw[i] = roll * 40
    this.px[i] = x
    this.pz[i] = z
    this.place(i, 0.05)
    this.mesh.count = Math.min(this.n, this.cap)
    this.growing = Math.max(this.growing, time + CHAOS.blood.grow)
  }

  private place(i: number, share: number): void {
    const x = this.px[i], z = this.pz[i]
    const e = 0.6
    const hx = surfaceAt(x + e, z) - surfaceAt(x - e, z)
    const hz = surfaceAt(x, z + e) - surfaceAt(x, z - e)
    this.nrm.set(-hx, 2 * e, -hz).normalize()
    this.q.setFromUnitVectors(this.up, this.nrm)
    this.qy.setFromAxisAngle(this.up, this.yaw[i])
    this.q.multiply(this.qy)
    const sz = Math.max(0.05, this.size[i] * share)
    this.p.set(x, surfaceAt(x, z) + 0.03, z)
    this.s.set(sz, 1, sz * 0.8)
    this.m.compose(this.p, this.q, this.s)
    this.mesh.setMatrixAt(i, this.m)
    ;(this.alpha.array as Float32Array)[i] = Math.min(1, 0.4 + share)
  }

  /** Spreads the young pools; no work once every pool is full size. */
  update(time: number): void {
    if (time > this.growing + 0.1) return
    const live = Math.min(this.n, this.cap)
    for (let i = 0; i < live; i++) {
      const age = time - this.birth[i]
      if (age < CHAOS.blood.grow + 0.1) this.place(i, bloodSpread(age))
    }
    this.mesh.instanceMatrix.needsUpdate = true
    this.alpha.needsUpdate = true
  }

  clear(): void {
    this.n = 0
    this.growing = 0
    this.mesh.count = 0
  }

  get count(): number {
    return this.mesh.count
  }
}

// ---- The camps and the litter (built with the world on a battlefield map) ------------------------------------

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Merges simple parts per material into a few meshes. */
class Pile {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>()
  add(geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Vector3, yaw = 0, tilt = 0): void {
    const g = geo.clone()
    const m = new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ')), v3(1, 1, 1))
    g.applyMatrix4(m)
    const list = this.parts.get(mat) ?? []
    list.push(g.index ? g.toNonIndexed() : g)
    this.parts.set(mat, list)
  }
  build(into: THREE.Group, shadows: boolean): void {
    for (const [mat, list] of this.parts) {
      const geo = mergeAll(list)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = shadows
      mesh.receiveShadow = true
      into.add(mesh)
    }
  }
}

function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0
  for (const g of list) n += g.attributes.position.count
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  let o = 0
  for (const g of list) {
    pos.set(g.attributes.position.array as Float32Array, o * 3)
    nor.set(g.attributes.normal.array as Float32Array, o * 3)
    o += g.attributes.position.count
    g.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  return out
}

/**
 * Two war camps per side (one per bastion: tents, a war banner in the element's colour, a palisade of
 * stakes on the side facing the hill) and the litter over the field (spears and arrows stuck in the ground,
 * broken shields). `bases` are the camps; `yaw` faces each camp at the hill.
 */
export function buildBattlefield(scene: THREE.Scene, bases: Record<ElementId, { x: number; z: number; yaw: number }>, hill: { x: number; z: number; r: number }): THREE.Group {
  const root = new THREE.Group()
  root.name = 'battlefield'
  const canvas = new THREE.MeshStandardMaterial({ color: 0xcdbf9f, roughness: 0.95 })
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.9 })
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: 0.55, metalness: 0.6 })
  const pile = new Pile()
  const tent = new THREE.ConeGeometry(2.6, 3.2, 4, 1)
  tent.rotateY(Math.PI / 4)
  const pole = new THREE.CylinderGeometry(0.06, 0.08, 6.5, 5)
  const stake = new THREE.CylinderGeometry(0.1, 0.14, 2.2, 5)
  const spear = new THREE.CylinderGeometry(0.025, 0.03, 2.4, 4)
  const tip = new THREE.ConeGeometry(0.06, 0.28, 4)
  const arrow = new THREE.CylinderGeometry(0.012, 0.012, 0.8, 3)
  const shield = new THREE.CylinderGeometry(0.42, 0.42, 0.06, 10)
  let seed = 3
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const flags: THREE.Mesh[] = []
  for (const id of Object.keys(bases) as ElementId[]) {
    const b = bases[id]
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw)
    const rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw)
    // tents behind the spawn, in two loose rows
    for (let k = 0; k < 7; k++) {
      const across = (k - 3) * 6.5 + (rnd() - 0.5) * 2
      const back = -12 - (k % 2) * 7 - rnd() * 2
      const x = b.x + fx * back + rx * across
      const z = b.z + fz * back + rz * across
      pile.add(tent, canvas, v3(x, surfaceAt(x, z) + 1.5, z), rnd())
    }
    // the war banner: a tall pole and a long cloth in the element's colour, to the side of the spawn (6 m straight
    // behind it the camera, 6.7 m behind the player, started inside the cloth: a green see-through band on screen)
    const bx = b.x - fx * 8 + rx * 9, bz = b.z - fz * 8 + rz * 9
    const by = surfaceAt(bx, bz)
    pile.add(pole, wood, v3(bx, by + 3.25, bz))
    const flagMat = new THREE.MeshStandardMaterial({ color: ELEMENTS[id].armor, roughness: 0.85, side: THREE.DoubleSide })
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.2), flagMat)
    flag.position.set(bx + rx * 0.72, by + 4.6, bz + rz * 0.72)
    flag.rotation.y = b.yaw + Math.PI / 2
    flag.castShadow = true
    flags.push(flag)
    root.add(flag)
    // a palisade of leaning stakes in an arc before the camp, open in the middle for the army
    for (let k = -9; k <= 9; k++) {
      if (Math.abs(k) < 3) continue
      const a = k * 0.09
      const d = 30
      const x = b.x - fx * 4 + Math.sin(b.yaw + a) * d
      const z = b.z - fz * 4 + Math.cos(b.yaw + a) * d
      pile.add(stake, wood, v3(x, surfaceAt(x, z) + 0.7, z), b.yaw + a, -0.55)
    }
  }
  // the litter: spears, arrows and shields over the slopes of the hill and the ground between the armies
  for (let k = 0; k < 340; k++) {
    const a = rnd() * Math.PI * 2
    const d = Math.sqrt(rnd()) * (hill.r * 1.5)
    const x = hill.x + Math.cos(a) * d * 0.8
    const z = hill.z + Math.sin(a) * d
    const y = surfaceAt(x, z)
    const kind = rnd()
    const lean = 0.25 + rnd() * 0.7
    const yaw = rnd() * Math.PI * 2
    if (kind < 0.3) {
      const at = v3(x, y + 0.9, z)
      pile.add(spear, wood, at, yaw, lean)
      const up = new THREE.Vector3(0, 1.25, 0).applyEuler(new THREE.Euler(lean, yaw, 0, 'YXZ'))
      pile.add(tip, iron, at.clone().add(up), yaw, lean)
    } else if (kind < 0.85) {
      pile.add(arrow, wood, v3(x, y + 0.3, z), yaw, lean)
    } else {
      pile.add(shield, wood, v3(x, y + 0.08, z), yaw, 1.45 + rnd() * 0.2)
    }
  }
  pile.build(root, true)
  root.userData.flags = flags
  root.userData.onTerrain = true
  scene.add(root)
  return root
}

/** Sways the war banners in the wind (called each frame while the map stands). */
export function swayBattlefield(root: THREE.Group, time: number): void {
  const flags = root.userData.flags as THREE.Mesh[] | undefined
  if (!flags) return
  for (let i = 0; i < flags.length; i++) flags[i].rotation.z = Math.sin(time * 1.7 + i * 1.3) * 0.08
}
