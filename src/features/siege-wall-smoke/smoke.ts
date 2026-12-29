// Laid over one `SiegeWallDamageVisuals`: what its rules throw up (`sim.dust.spawn`) becomes soft cards of the game's own pool
// instead of see-through balls, and its stones are blocks of the wall instead of pale balls with twelve faces.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { patchRock, rockMaterial } from '../../game/earth-visuals.ts'
import { plumes } from '../../game/plumes.ts'
import type { WallPart } from '../../bases/siege/walls/index.ts'
import type { SiegeWallDamageVisuals } from '../siege-wall-damage/visuals.ts'
import { Dice, Meter, SMOKE, STONE, chipped, nearestPart, type Tier } from './rules.ts'

export interface WallSmokeOptions {
  faction: FactionId
  tier: Tier
  parts: readonly WallPart[]
  ground(x: number, z: number): number
  /** The eye, where the walls can be far away. */
  eye?: { readonly position: THREE.Vector3 }
}

/** The rock picture's grey and the older stones' own colour (`cStone`), taken out again so a block has the wall's. */
const ROCK_GREY = [5.6, 7, 9.2]
const WAS = 0x888176

export function blockGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2).toNonIndexed()
  const p = g.attributes.position as THREE.BufferAttribute
  const a = p.array as Float32Array
  for (let i = 0; i < a.length; i += 3) chipped(a[i], a[i + 1], a[i + 2], a, i)
  g.computeVertexNormals()
  // (the rock's look reads hollow, fresh split and soil per corner: some fresh faces, soil underneath)
  const n = g.attributes.normal as THREE.BufferAttribute
  const rock = new Float32Array(a.length)
  for (let i = 0; i < p.count; i++) {
    rock[i * 3 + 1] = Math.floor(i / 3) % 3 ? 0 : 0.22
    rock[i * 3 + 2] = Math.max(0, -n.getY(i)) * 0.6
  }
  g.setAttribute('aRock', new THREE.BufferAttribute(rock, 3))
  return g
}

/** The wall's own colour against the older stones' (their timber has it taken out again). */
function toneOf(faction: FactionId): THREE.Color {
  const wall = new THREE.Color(STONE[faction].block), was = new THREE.Color(WAS)
  return wall.setRGB(wall.r / was.r, wall.g / was.g, wall.b / was.b)
}

function blockMaterial(tone: THREE.Color): THREE.MeshStandardMaterial {
  const m = rockMaterial().clone(), k = SMOKE.block.tone
  patchRock(m)
  m.name = 'siege-wall-smoke-block'
  m.color.setRGB(m.color.r * tone.r * ROCK_GREY[0] * k, m.color.g * tone.g * ROCK_GREY[1] * k, m.color.b * tone.b * ROCK_GREY[2] * k)
  return m
}

/** The colour a stone is given (stone, sooty stone or the gate's timber), as a block of this wall has it. */
export function blockColor(c: THREE.Color, i: number, tone: THREE.Color, out: THREE.Color): THREE.Color {
  // (timber is far redder than any of the stones)
  if (c.r > c.b * 3) return out.setRGB(c.r / tone.r, c.g / tone.g, c.b / tone.b).multiplyScalar(1.6)
  // 0.25: the light stone's own brightness; what is darker comes up toward it
  const k = Math.pow(Math.max(0.02, c.g / 0.22), -SMOKE.block.soot) * (1 + SMOKE.block.vary * Math.sin(i * 12.9898))
  return out.copy(c).multiplyScalar(k)
}

type Spawn = SiegeWallDamageVisuals['sim']['dust']['spawn']

export class WallSmoke {
  /** Cards let go since it began (for checks). */
  made = 0
  readonly meter: Meter
  private readonly on: SiegeWallDamageVisuals
  private readonly o: WallSmokeOptions
  private readonly dice = new Dice(4177)
  private readonly dressed: { mesh: THREE.InstancedMesh; geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }[] = []
  private readonly own: { dispose(): void }[] = []
  private readonly was: Spawn
  private readonly mine: Spawn
  private readonly at = { x: 0, z: 0 }
  private nth = 0
  private off = false

  constructor(on: SiegeWallDamageVisuals, o: WallSmokeOptions) {
    this.on = on
    this.o = o
    this.meter = new Meter(o.tier)
    const { dust } = on.sim
    this.was = dust.spawn
    this.mine = (x, y, z, vx, vy, vz, size, grow, life, kind) => {
      // (no pool of cards, as in a picture without the game's effects: as it was)
      if (this.off || !plumes()) return this.was.call(dust, x, y, z, vx, vy, vz, size, grow, life, kind)
      if (!this.near(x, y, z)) return
      if (kind === 1) this.column(x, y, z, vx, vy, vz, size)
      else this.puff(x, y, z, vx, vy, vz, size)
    }
    dust.spawn = this.mine
    this.dress()
  }

  step(dt: number): void {
    this.meter.step(dt)
  }

  private near(x: number, y: number, z: number): boolean {
    const e = this.o.eye?.position
    if (!e) return true
    const dx = e.x - x, dy = e.y - y, dz = e.z - z
    return dx * dx + dy * dy + dz * dz < SMOKE.far * SMOKE.far
  }

  /** The place of a card so wide, clear of the face it comes from. */
  private clear(x: number, z: number, wide: number): { x: number; z: number } {
    const { at } = this, n = nearestPart(this.o.parts, x, z)
    at.x = x
    at.z = z
    if (n < 0) return at
    const { box, outX, outZ } = this.o.parts[n], off = wide * SMOKE.clear
    if (outX) at.x = outX > 0 ? Math.max(x, box.maxX + off) : Math.min(x, box.minX - off)
    else at.z = outZ > 0 ? Math.max(z, box.maxZ + off) : Math.min(z, box.minZ - off)
    return at
  }

  /** A blow's dust: a cloud off the face, and every so often one that falls down it and rolls out along the ground. */
  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void {
    if (!this.meter.take()) return
    const p = plumes()!, { dust, foot } = SMOKE, d = this.dice
    const hex = STONE[this.o.faction].dust, low = this.nth++ % foot.every === 0
    const wide = size * (low ? foot.size : dust.size), at = this.clear(x, z, wide), floor = this.o.ground(at.x, at.z)
    this.made++
    if (low) p.smoke(at.x, floor + 0.5, at.z, vx * foot.out, 0.35, vz * foot.out, d.in(foot.life), wide, floor, hex, foot.strength, 0.12)
    else p.smoke(at.x, y, at.z, vx * dust.out, vy * 0.7, vz * dust.out, d.in(dust.life), wide, floor, hex, dust.strength, dust.fall)
  }

  /** A wall that is nearly through smokes: a dark column that leans with the wind. */
  private column(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void {
    if (!this.meter.take(SMOKE.spare)) return
    const c = SMOKE.column, d = this.dice, wide = size * c.size, at = this.clear(x, z, wide)
    this.made++
    plumes()!.smoke(at.x, y, at.z, vx, vy * c.rise, vz, d.in(c.life), wide, this.o.ground(at.x, at.z), c.hexes[d.next() < 0.5 ? 0 : 1], c.strength, c.lift)
  }

  private dress(): void {
    const { group } = this.on
    const tone = toneOf(this.o.faction), scratch = new THREE.Color()
    let geometry: THREE.BufferGeometry | null = null
    let material: THREE.MeshStandardMaterial | null = null
    for (const mesh of group.children) {
      if (!(mesh instanceof THREE.InstancedMesh) || mesh.geometry.type !== 'DodecahedronGeometry') continue
      if (!geometry || !material) {
        geometry = blockGeometry()
        material = blockMaterial(tone)
        this.own.push(geometry, material)
      }
      this.dressed.push({ mesh, geometry: mesh.geometry, material: mesh.material })
      mesh.geometry = geometry
      mesh.material = material
      mesh.setColorAt = (i, c) => THREE.InstancedMesh.prototype.setColorAt.call(mesh, i, blockColor(c, i, tone, scratch))
    }
  }

  /** Gives everything back as it was. */
  dispose(): void {
    if (this.off) return
    this.off = true
    const { dust } = this.on.sim
    if (dust.spawn === this.mine) dust.spawn = this.was
    for (const d of this.dressed) {
      d.mesh.geometry = d.geometry
      d.mesh.material = d.material
      Reflect.deleteProperty(d.mesh, 'setColorAt')
    }
    this.dressed.length = 0
    for (const o of this.own) o.dispose()
    this.own.length = 0
  }
}
