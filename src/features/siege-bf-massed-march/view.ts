import * as THREE from 'three'
import { FACTION_COLORS, toElement, type FactionId } from '../../bases/core/index.ts'
import type { Stage3Host, SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { CROWD_GAIT } from '../../game/army.ts'
import { bakedOf, gaitsOf, type Baked, type Band } from '../ai-soldier-realism-armies/refit.ts'
import { gaitFor, STRIDE } from '../ai-soldier-realism-armies/rules.ts'
import { Arms, HOW } from '../siege-soldier-arms/arms.ts'
import { WorksLooks } from '../siege-field-works/looks.ts'
import type { Ranks } from './ranks.ts'

// A separate instance stream keeps the shared crowd's limited spaces for
// real fighters and specialists. Reuse its far indices, materials and VAT.
function stream(b: Baked, n: number): Band {
  const attr = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage)
  const matrix = attr(16), anim = attr(4), glow = attr(3), fade = attr(1)
  const source = b.bands[1]
  const meshes = source.meshes.map(part => {
    const g = part.geometry.clone()
    g.setAttribute('aAnim', anim)
    g.setAttribute('aGlow', glow)
    g.setAttribute('aFade', fade)
    const m = new THREE.InstancedMesh(g, part.material, n)
    m.instanceMatrix = matrix
    m.frustumCulled = false
    m.receiveShadow = true
    m.name = 'files-' + part.name
    m.count = 0
    return m
  })
  return { matrix, anim, glow, fade, meshes, count: 0, tris: source.tris }
}

class Company {
  private readonly band: Band
  private readonly baked: Baked
  private readonly arms = new Arms()
  private readonly flags: WorksLooks
  private readonly standards: THREE.InstancedMesh
  private readonly dye: Float32Array
  private readonly phase: Float64Array
  private readonly walked: Float64Array
  private readonly gait: Int8Array
  private readonly host: Stage3Host
  private readonly start: number
  private readonly transform = new THREE.Matrix4()

  constructor(root: THREE.Group, h: Stage3Host, faction: FactionId, baked: Baked, start: number, r: Ranks) {
    this.host = h
    this.start = start
    this.baked = baked
    const n = 3 * r.size
    this.phase = new Float64Array(n)
    this.walked = new Float64Array(n)
    this.gait = new Int8Array(n)
    this.band = stream(baked, n)
    this.dye = Float32Array.from(new THREE.Color(FACTION_COLORS[faction].main).toArray())
    const posts = [0, 1, 2].map(i => ({ stand: { id: 'standard-' + i, x: 0, z: 0 }, rows: [], flag: { x: 0, z: 0 } }))
    this.flags = new WorksLooks(faction, posts, h.heightAt)
    this.standards = this.flags.group.getObjectByName('field-standards') as THREE.InstancedMesh
    this.standards.name = 'march-standards'
    this.standards.frustumCulled = false
    this.standards.castShadow = false
    root.add(...this.band.meshes, this.arms.group, this.standards)
  }

  frame(r: Ranks, dt: number, frustum: THREE.Frustum, still: boolean): void {
    const b = this.baked, gaits = gaitsOf(b), band = this.band, arms = this.arms
    const matrix = band.matrix.array, anim = band.anim.array
    const h = this.host
    arms.begin(dt)
    let count = 0
    for (let lane = 0; lane < 3; lane++) {
      const block = this.start + lane, first = block * r.size
      const line = r.blocks[block], officer = first + r.files + (r.files >> 1)
      const x = r.x[officer], z = r.z[officer]
      const sway = still ? 0 : 0.05 * Math.sin(r.time * 3.1 + lane)
      this.transform.makeRotationY(line.wheel + sway)
      if (!line.strength) this.transform.makeScale(0, 0, 0)
      this.transform.setPosition(x - 0.36, h.heightAt(x, z) + 0.23, z)
      this.standards.setMatrixAt(lane, this.transform)
      const end = first + Math.ceil(line.strength * r.depth) * r.files
      soldier: for (let k = first; k < end; k++) {
        if (r.occupied[k]) continue
        const j = k - this.start * r.size
        const speed = r.speed[k]
        const gait = this.gait[j] = gaitFor(speed, this.gait[j])
        const clip = gait < 2 ? 'walk' : gait === 2 ? 'run' : 'sprint'
        const ground = gaits ? gaits.ground[gait] : gait < 2 ? CROWD_GAIT.ground.walk * b.dur.walk :
          gait === 2 ? CROWD_GAIT.ground.run * b.dur.run : CROWD_GAIT.ground.sprint * b.dur.sprint
        this.phase[j] += (r.travel[k] - this.walked[j]) / ground
        this.walked[j] = r.travel[k]
        const x = r.x[k], z = r.z[k], y = h.heightAt(x, z)
        for (let i = 0; i < 6; i++) {
          const plane = frustum.planes[i], normal = plane.normal
          if (normal.x * x + normal.y * (y + 1) + normal.z * z + plane.constant < -1.6) continue soldier
        }
        const c = Math.cos(r.yaw[k]), s = Math.sin(r.yaw[k])
        const p = count * 16
        matrix[p] = matrix[p + 10] = c
        matrix[p + 2] = -s
        matrix[p + 8] = s
        matrix[p + 5] = k === officer ? 1.09 : 0.97 + 0.06 * ((j * 0.618034) % 1)
        matrix[p + 12] = x
        matrix[p + 13] = y
        matrix[p + 14] = z
        matrix[p + 15] = 1
        const hit = r.swing[k]
        const moving = speed > 0.12 && hit < 0
        const span = hit >= 0 ? b.spans.punch : moving ? b.spans[clip] : b.spans.idle
        const firstFrame = moving && gaits ? gaits.start[gait] : span.start
        const length = moving && gaits ? STRIDE.frames : span.frames
        const f = hit >= 0 ? hit / 0.6 * (length - 1) : moving ? (this.phase[j] % 1) * length :
          ((r.time / b.dur.idle + j * 0.37) % 1) * length
        const frame = f | 0, a = count * 4
        anim[a] = firstFrame + frame
        anim[a + 1] = firstFrame + (frame + 1) % length
        anim[a + 2] = f - frame
        arms.how[HOW.pace] = speed
        arms.how[HOW.swing] = hit
        arms.how[HOW.struck] = 9
        const row = ((k - first) / r.files) | 0
        arms.carry(b, band, count++, k, row < 2 || row % 4 === 0 ? 'shieldbearer' :
          row % 4 === 3 ? 'breacher' : 'vanguard', this.dye)
      }
    }
    arms.end()
    this.standards.instanceMatrix.needsUpdate = true
    for (let i = 0; i < band.meshes.length; i++) band.meshes[i].count = count
    band.matrix.needsUpdate = band.anim.needsUpdate = true
  }

  dispose(): void {
    this.arms.dispose()
    this.standards.removeFromParent()
    this.flags.dispose()
    for (const mesh of this.band.meshes) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }
}


export class View {
  readonly root = new THREE.Group()
  private readonly sides: Company[] = []
  private readonly frustum: THREE.Frustum
  private readonly host: Stage3Host
  private readonly match: SiegeMatch
  private readonly ranks: Ranks

  constructor(h: Stage3Host, m: SiegeMatch, ranks: Ranks) {
    this.host = h
    // Stage3.draw runs inside Crowd.begin/end, after the camera update.
    this.frustum = (h.crowd as unknown as { frustum: THREE.Frustum }).frustum
    this.match = m
    this.ranks = ranks
    this.root.name = 'siege-bf-massed-march'
    h.scene.add(this.root)
  }

  frame(dt: number): void {
    const h = this.host, m = this.match
    this.root.visible = m.stage === 'outer'
    if (!this.root.visible) return
    while (this.sides.length < 2) {
      const f = this.sides.length ? m.o.defender : m.o.attacker
      const b = bakedOf(h.crowd, toElement(f))
      if (!b) return
      this.sides.push(new Company(this.root, h, f, b, this.sides.length * 3, this.ranks))
    }
    for (let i = 0; i < 2; i++) this.sides[i].frame(this.ranks, dt, this.frustum, h.reduceMotion())
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const side of this.sides) side.dispose()
  }
}
