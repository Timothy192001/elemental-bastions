// 3D visual layer for progressive siege wall damage, pooled impact debris/dust,
// flickering fire embers (<40% HP), and Defend repair-crew timber bracing + hammer sparks.
// Uses only InstancedMesh (no dynamic lights, no shader recompilation, zero per-frame allocations).
import * as THREE from 'three'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import type { WallPart } from '../../bases/siege/walls/index.ts'
import { WIND } from '../../game/wind.ts'
import { SIEGE_WALL_DAMAGE, SiegeWallDamageSim } from './rules.ts'

export interface SiegeDamageSource {
  readonly parent: THREE.Object3D
  readonly parts: readonly WallPart[]
  readonly wallHeight: number
  readonly seed: number
  readonly groundAt: (x: number, z: number) => number
  readonly isRepairLull: () => boolean
}

/** Creates a tiny 128x128 procedural crack & scorch decal texture (returns null in headless Node). */
function makeCrackTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')
  if (!g) return null

  g.clearRect(0, 0, 128, 128)

  // Soft radial scorch & soot smudge in the center
  const rad = g.createRadialGradient(64, 64, 4, 64, 64, 58)
  rad.addColorStop(0, 'rgba(18, 12, 10, 0.85)')
  rad.addColorStop(0.45, 'rgba(28, 20, 16, 0.45)')
  rad.addColorStop(1, 'rgba(28, 20, 16, 0)')
  g.fillStyle = rad
  g.fillRect(0, 0, 128, 128)

  // Jagged branching stone fissures
  g.strokeStyle = 'rgba(10, 8, 8, 0.95)'
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const branches: [number, number, number, number, number][] = [
    [64, 64, 24, 18, 3.2],
    [64, 64, 106, 28, 2.8],
    [64, 64, 18, 92, 3.0],
    [64, 64, 108, 102, 2.6],
    [64, 64, 58, 118, 2.4],
    [42, 38, 16, 48, 1.8],
    [84, 46, 112, 58, 1.6],
    [44, 78, 34, 112, 1.7],
    [86, 82, 92, 116, 1.5],
  ]
  for (const [x0, y0, x1, y1, w] of branches) {
    g.lineWidth = w
    g.beginPath()
    g.moveTo(x0, y0)
    const mx = (x0 + x1) * 0.5 + (y1 - y0) * 0.14
    const my = (y0 + y1) * 0.5 - (x1 - x0) * 0.12
    g.lineTo(mx, my)
    g.lineTo(x1, y1)
    g.stroke()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.needsUpdate = true
  return tex
}

const RUBBLE_PER_PART = 5
const BRACES_PER_PART = 2
const OVERLAYS_PER_PART = 2

export class SiegeWallDamageVisuals {
  readonly group = new THREE.Group()
  readonly sim: SiegeWallDamageSim

  private readonly source: SiegeDamageSource
  private readonly disposables: Array<{ dispose(): void }> = []

  // Instanced visual layers (one draw call per layer, zero dynamic lights)
  private readonly crackMesh: THREE.InstancedMesh
  private readonly rubbleMesh: THREE.InstancedMesh
  private readonly debrisMesh: THREE.InstancedMesh
  private readonly dustMesh: THREE.InstancedMesh
  private readonly emberMesh: THREE.InstancedMesh
  private readonly sparkMesh: THREE.InstancedMesh
  private readonly braceMesh: THREE.InstancedMesh

  // Pre-allocated scratch math objects (zero per-frame allocations)
  private readonly m4 = new THREE.Matrix4()
  private readonly pos = new THREE.Vector3()
  private readonly scl = new THREE.Vector3()
  private readonly quat = new THREE.Quaternion()
  private readonly eul = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly col = new THREE.Color()

  // Reusable palette colors
  private readonly cStone = new THREE.Color(0x888176)
  private readonly cScorched = new THREE.Color(0x3a312c)
  private readonly cTimber = new THREE.Color(0x7c5736)
  private readonly cDust = new THREE.Color(0xc2b59f)
  private readonly cSmoke = new THREE.Color(0x282422)
  private readonly cCrackMild = new THREE.Color(0x6b6058)
  private readonly cCrackDeep = new THREE.Color(0x322620)
  private readonly cCrackEmber = new THREE.Color(0xc44b1c)
  private readonly cEmberHot = new THREE.Color(0xff9230)
  private readonly cEmberDim = new THREE.Color(0xc83810)
  private readonly cSpark = new THREE.Color(0xffe184)
  private readonly cBrace = new THREE.Color(0x8c6239)

  // Cached per-part wall geometry metrics (pre-computed once)
  private readonly partCx: Float32Array
  private readonly partCz: Float32Array
  private readonly partGy: Float32Array
  private readonly partSpan: Float32Array
  private readonly partThick: Float32Array
  private readonly partYaw: Float32Array
  private readonly partOutX: Float32Array
  private readonly partOutZ: Float32Array

  private disposed = false

  constructor(source: SiegeDamageSource) {
    this.source = source
    this.group.name = 'siege-wall-damage'
    this.sim = new SiegeWallDamageSim(source.parts, {
      wallHeight: source.wallHeight,
      seed: source.seed,
      groundAt: source.groundAt,
      windX: WIND.dirX,
      windZ: WIND.dirZ,
    })

    const n = source.parts.length
    this.partCx = new Float32Array(n)
    this.partCz = new Float32Array(n)
    this.partGy = new Float32Array(n)
    this.partSpan = new Float32Array(n)
    this.partThick = new Float32Array(n)
    this.partYaw = new Float32Array(n)
    this.partOutX = new Float32Array(n)
    this.partOutZ = new Float32Array(n)

    for (let i = 0; i < n; i++) {
      const p = source.parts[i]
      const cx = (p.box.minX + p.box.maxX) * 0.5
      const cz = (p.box.minZ + p.box.maxZ) * 0.5
      const dx = p.box.maxX - p.box.minX
      const dz = p.box.maxZ - p.box.minZ
      this.partCx[i] = cx
      this.partCz[i] = cz
      this.partGy[i] = source.groundAt(cx, cz)
      this.partOutX[i] = p.outX
      this.partOutZ[i] = p.outZ
      // Along-wall length vs wall thickness
      if (Math.abs(p.outZ) >= Math.abs(p.outX)) {
        this.partSpan[i] = dx
        this.partThick[i] = dz
      } else {
        this.partSpan[i] = dz
        this.partThick[i] = dx
      }
      this.partYaw[i] = Math.atan2(p.outX, p.outZ)
    }

    // 1. Progressive crack & scorch decals on outer wall/gate faces
    const crackTex = makeCrackTexture()
    if (crackTex) this.disposables.push(crackTex)
    const crackGeo = new THREE.PlaneGeometry(1, 1)
    const crackMat = new THREE.MeshBasicMaterial({
      map: crackTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    })
    this.disposables.push(crackGeo, crackMat)
    this.crackMesh = new THREE.InstancedMesh(crackGeo, crackMat, Math.max(1, n * OVERLAYS_PER_PART))
    this.crackMesh.frustumCulled = false
    this.crackMesh.count = 0

    // 2. Chipped stone & breach rubble chunks anchored along damaged walls
    const stoneGeo = new THREE.DodecahedronGeometry(0.5, 0)
    const stoneMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.04 })
    this.disposables.push(stoneGeo, stoneMat)
    this.rubbleMesh = new THREE.InstancedMesh(stoneGeo, stoneMat, Math.max(1, n * RUBBLE_PER_PART))
    this.rubbleMesh.frustumCulled = false
    this.rubbleMesh.count = 0

    // 3. Pooled flying stone debris bursts
    this.debrisMesh = new THREE.InstancedMesh(stoneGeo, stoneMat, SIEGE_WALL_DAMAGE.debrisPool)
    this.debrisMesh.frustumCulled = false
    this.debrisMesh.count = 0

    // 4. Pooled rising dust plumes & dark siege fire smoke
    const puffGeo = new THREE.IcosahedronGeometry(0.55, 1)
    const puffMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
    this.disposables.push(puffGeo, puffMat)
    this.dustMesh = new THREE.InstancedMesh(puffGeo, puffMat, SIEGE_WALL_DAMAGE.dustPool)
    this.dustMesh.frustumCulled = false
    this.dustMesh.count = 0

    // 5. Flickering siege fire embers (<40% HP)
    const emberGeo = new THREE.OctahedronGeometry(0.5, 0)
    const emberMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    this.disposables.push(emberGeo, emberMat)
    this.emberMesh = new THREE.InstancedMesh(emberGeo, emberMat, SIEGE_WALL_DAMAGE.emberPool)
    this.emberMesh.frustumCulled = false
    this.emberMesh.count = 0

    // 6. Repair-crew hammer sparks
    const sparkGeo = new THREE.BoxGeometry(0.35, 1.3, 0.35)
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffe488,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    this.disposables.push(sparkGeo, sparkMat)
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SIEGE_WALL_DAMAGE.sparkPool)
    this.sparkMesh.frustumCulled = false
    this.sparkMesh.count = 0

    // 7. Defender repair-crew timber bracing beams
    const braceGeo = new THREE.BoxGeometry(0.32, 1, 0.32)
    const braceMat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 })
    this.disposables.push(braceGeo, braceMat)
    this.braceMesh = new THREE.InstancedMesh(braceGeo, braceMat, Math.max(1, n * BRACES_PER_PART))
    this.braceMesh.frustumCulled = false
    this.braceMesh.count = 0

    this.group.add(
      this.crackMesh,
      this.rubbleMesh,
      this.debrisMesh,
      this.dustMesh,
      this.emberMesh,
      this.sparkMesh,
      this.braceMesh,
    )
    source.parent.add(this.group)
  }

  update(dt: number, reduceMotion = false): void {
    if (this.disposed) return
    const parts = this.source.parts
    this.sim.step(parts, dt, this.source.isRepairLull(), reduceMotion)

    this.syncWallOverlays()
    this.syncDebris()
    this.syncDust()
    this.syncEmbers()
    this.syncSparks()
  }

  private syncWallOverlays(): void {
    const n = this.sim.partCount
    const h = this.source.wallHeight
    const t = this.sim.time

    let crackCount = 0
    let rubbleCount = 0
    let braceCount = 0

    for (let i = 0; i < n; i++) {
      const tier = this.sim.tier[i]
      const cx = this.partCx[i]
      const cz = this.partCz[i]
      const gy = this.partGy[i]
      const span = this.partSpan[i]
      const thick = this.partThick[i]
      const yaw = this.partYaw[i]
      const outX = this.partOutX[i]
      const outZ = this.partOutZ[i]
      // Tangent vector along wall length
      const tanX = outZ
      const tanZ = -outX

      // Progressive crack & scorch decals (tiers 1..4)
      if (tier >= 1) {
        const decals = tier >= 2 ? OVERLAYS_PER_PART : 1
        const eLevel = this.sim.emberLevel[i]
        const flicker = eLevel > 0 ? 0.5 + 0.5 * Math.sin(t * 11 + i * 2.1) : 0
        for (let k = 0; k < decals; k++) {
          const offset = decals === 1 ? 0 : (k === 0 ? -0.24 : 0.24) * span
          const ox = cx + outX * (thick * 0.5 + 0.08) + tanX * offset
          const oz = cz + outZ * (thick * 0.5 + 0.08) + tanZ * offset
          const oy = gy + h * (k === 0 ? 0.52 : 0.36)
          const scaleW = Math.min(span * 0.62, 2.2 + tier * 0.75)
          const scaleH = Math.min(h * 0.78, 1.8 + tier * 0.7)

          this.pos.set(ox, oy, oz)
          this.eul.set(0, yaw, (k === 0 ? 0.08 : -0.11) * tier)
          this.quat.setFromEuler(this.eul)
          this.scl.set(scaleW, scaleH, 1)
          this.m4.compose(this.pos, this.quat, this.scl)
          this.crackMesh.setMatrixAt(crackCount, this.m4)

          if (eLevel > 0 && k === 0) {
            this.col.copy(this.cCrackDeep).lerp(this.cCrackEmber, eLevel * (0.45 + 0.35 * flicker))
          } else if (tier >= 2) {
            this.col.copy(this.cCrackDeep)
          } else {
            this.col.copy(this.cCrackMild)
          }
          this.crackMesh.setColorAt(crackCount, this.col)
          crackCount++
        }
      }

      // Chipped stone geometry & breach rubble mound (tiers 1..4)
      if (tier >= 1) {
        const stones = tier === 4 ? RUBBLE_PER_PART : tier === 3 ? 4 : tier === 2 ? 2 : 1
        for (let k = 0; k < stones; k++) {
          const frac = stones > 1 ? (k / (stones - 1) - 0.5) * 0.76 : 0
          const push = thick * 0.5 + 0.55 + ((i * 7 + k * 13) % 5) * 0.28
          const rx = cx + outX * push + tanX * (frac * span)
          const rz = cz + outZ * push + tanZ * (frac * span)
          const size = tier === 4 ? 0.65 + (k % 3) * 0.28 : 0.34 + tier * 0.11 + (k % 2) * 0.12
          const ry = gy + size * 0.38

          this.pos.set(rx, ry, rz)
          this.eul.set(k * 0.9, yaw + k * 1.1, (i + k) * 0.5)
          this.quat.setFromEuler(this.eul)
          this.scl.set(size * 1.25, size * 0.75, size)
          this.m4.compose(this.pos, this.quat, this.scl)
          this.rubbleMesh.setMatrixAt(rubbleCount, this.m4)
          this.rubbleMesh.setColorAt(rubbleCount, tier >= 3 && (k & 1) === 1 ? this.cScorched : this.cStone)
          rubbleCount++
        }
      }

      // Repair-crew timber bracing on the defender (inner) face during Defend recovery
      const brace = this.sim.braceAlpha[i]
      if (brace > 0.05) {
        const inX = -outX
        const inZ = -outZ
        const beamLen = Math.min(h * 0.72, 4.4) * (0.45 + 0.55 * brace)
        for (let k = 0; k < BRACES_PER_PART; k++) {
          const offset = (k === 0 ? -0.26 : 0.26) * span
          const bx = cx + inX * (thick * 0.5 + 1.05) + tanX * offset
          const bz = cz + inZ * (thick * 0.5 + 1.05) + tanZ * offset
          const by = gy + beamLen * 0.42

          this.pos.set(bx, by, bz)
          // Lean the timber prop against the inner wall face
          this.eul.set(0.42, yaw, 0)
          this.quat.setFromEuler(this.eul)
          this.scl.set(1, beamLen, 1)
          this.m4.compose(this.pos, this.quat, this.scl)
          this.braceMesh.setMatrixAt(braceCount, this.m4)
          this.braceMesh.setColorAt(braceCount, this.cBrace)
          braceCount++
        }
      }
    }

    this.crackMesh.count = crackCount
    this.crackMesh.instanceMatrix.needsUpdate = true
    if (this.crackMesh.instanceColor) this.crackMesh.instanceColor.needsUpdate = true

    this.rubbleMesh.count = rubbleCount
    this.rubbleMesh.instanceMatrix.needsUpdate = true
    if (this.rubbleMesh.instanceColor) this.rubbleMesh.instanceColor.needsUpdate = true

    this.braceMesh.count = braceCount
    this.braceMesh.instanceMatrix.needsUpdate = true
    if (this.braceMesh.instanceColor) this.braceMesh.instanceColor.needsUpdate = true
  }

  private syncDebris(): void {
    const pool = this.sim.debris
    let count = 0
    for (let i = 0; i < pool.capacity; i++) {
      if (!pool.active[i]) continue
      const remain = 1 - pool.age[i] / pool.life[i]
      const shrink = remain < 0.25 ? remain / 0.25 : 1
      const s = pool.size[i] * shrink
      this.pos.set(pool.x[i], pool.y[i], pool.z[i])
      this.eul.set(pool.rx[i], pool.ry[i], pool.rz[i])
      this.quat.setFromEuler(this.eul)
      if (pool.kind[i] === 2) this.scl.set(s * 1.8, s * 0.45, s * 0.55)
      else this.scl.set(s, s * 0.85, s * 1.1)
      this.m4.compose(this.pos, this.quat, this.scl)
      this.debrisMesh.setMatrixAt(count, this.m4)
      const c = pool.kind[i] === 2 ? this.cTimber : pool.kind[i] === 1 ? this.cScorched : this.cStone
      this.debrisMesh.setColorAt(count, c)
      count++
    }
    this.debrisMesh.count = count
    this.debrisMesh.instanceMatrix.needsUpdate = true
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true
  }

  private syncDust(): void {
    const pool = this.sim.dust
    let count = 0
    for (let i = 0; i < pool.capacity; i++) {
      if (!pool.active[i]) continue
      const frac = pool.age[i] / pool.life[i]
      // Fade out visually by shrinking gently at end of life
      const envelope = frac < 0.15 ? frac / 0.15 : frac > 0.7 ? (1 - frac) / 0.3 : 1
      const s = pool.size[i] * envelope
      if (s <= 0.02) continue
      this.pos.set(pool.x[i], pool.y[i], pool.z[i])
      this.quat.identity()
      this.scl.set(s, s * 0.82, s)
      this.m4.compose(this.pos, this.quat, this.scl)
      this.dustMesh.setMatrixAt(count, this.m4)
      this.dustMesh.setColorAt(count, pool.kind[i] === 1 ? this.cSmoke : this.cDust)
      count++
    }
    this.dustMesh.count = count
    this.dustMesh.instanceMatrix.needsUpdate = true
    if (this.dustMesh.instanceColor) this.dustMesh.instanceColor.needsUpdate = true
  }

  private syncEmbers(): void {
    const pool = this.sim.embers
    const t = this.sim.time
    let count = 0
    for (let i = 0; i < pool.capacity; i++) {
      if (!pool.active[i]) continue
      const frac = pool.age[i] / pool.life[i]
      const pulse = 0.65 + 0.35 * Math.sin(t * 16 + pool.phase[i])
      const s = pool.size[i] * (1 - frac * 0.65) * pulse
      this.pos.set(pool.x[i], pool.y[i], pool.z[i])
      this.quat.identity()
      this.scl.set(s, s * 1.4, s)
      this.m4.compose(this.pos, this.quat, this.scl)
      this.emberMesh.setMatrixAt(count, this.m4)
      this.col.copy(this.cEmberDim).lerp(this.cEmberHot, pulse * (1 - frac * 0.5))
      this.emberMesh.setColorAt(count, this.col)
      count++
    }
    this.emberMesh.count = count
    this.emberMesh.instanceMatrix.needsUpdate = true
    if (this.emberMesh.instanceColor) this.emberMesh.instanceColor.needsUpdate = true
  }

  private syncSparks(): void {
    const pool = this.sim.sparks
    let count = 0
    for (let i = 0; i < pool.capacity; i++) {
      if (!pool.active[i]) continue
      const frac = pool.age[i] / pool.life[i]
      const s = pool.size[i] * (1 - frac * 0.7)
      this.pos.set(pool.x[i], pool.y[i], pool.z[i])
      this.eul.set(pool.vy[i] * 0.12, 0, pool.vx[i] * 0.12)
      this.quat.setFromEuler(this.eul)
      this.scl.set(s, s * 2.2, s)
      this.m4.compose(this.pos, this.quat, this.scl)
      this.sparkMesh.setMatrixAt(count, this.m4)
      this.sparkMesh.setColorAt(count, this.cSpark)
      count++
    }
    this.sparkMesh.count = count
    this.sparkMesh.instanceMatrix.needsUpdate = true
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.removeFromParent()
    this.sim.clear()
    for (const d of this.disposables) d.dispose()
    this.disposables.length = 0
  }
}

/** Attaches progressive wall damage visuals to a walkable city Defend raid. */
export function openCityRaidVisuals(raid: CityDefense): SiegeWallDamageVisuals {
  return new SiegeWallDamageVisuals({
    parent: raid.group,
    parts: raid.city.walls.parts,
    wallHeight: raid.city.layout.walls.height,
    seed: 101,
    groundAt: () => 0,
    isRepairLull: () => raid.raid.phase === 'rest' || raid.city.between,
  })
}

/** Attaches progressive wall damage visuals to a Stage 3 Attack/Defend base siege. */
export function openSiegeMatchVisuals(match: SiegeMatch, scene: THREE.Scene): SiegeWallDamageVisuals {
  return new SiegeWallDamageVisuals({
    parent: scene,
    parts: match.walls.parts,
    wallHeight: LAYOUT.wallHeight,
    seed: match.o.seed,
    groundAt: match.o.groundAt ?? (() => 0),
    isRepairLull: () => false,
  })
}
