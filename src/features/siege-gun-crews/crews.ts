// The crews of one siege's turrets as they are seen: everybody in the body of their side's own fighter, near ones whole, those on
// a far wall as a silhouette. One material, one texture of bones and dyes, and a draw call for each trade and distance there is.
import * as THREE from 'three'
import { SLOT, SLOTS, outfitFor } from '../../bases/city-details/living-citizens/look.ts'
import { TEXELS, citizenDepthMaterial, citizenMaterial, crewTexture, surfaceTexture } from '../../bases/city-details/living-citizens/material.ts'
import { BONE, BONES } from '../../bases/city-details/living-citizens/rig.ts'
import type { CitizenRole } from '../../bases/city-details/living-citizens/types.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { STARTER_OUTFITS } from '../../bases/hero/index.ts'
import { LIMITS, type CrewPose } from '../../bases/siege/turrets-visuals/rules.ts'
import type { Shape } from '../hero-grade-npcs/bake.ts'
import { Cloth as Body } from '../hero-grade-npcs/dresser.ts'
import type { Hero } from '../hero-grade-npcs/hero.ts'
import { HeroLayer, flatPicture, heroUniforms } from '../hero-grade-npcs/layer.ts'
import { Outfitter } from '../hero-grade-npcs/outfit.ts'
import { BANDS, CROWD_TRIANGLES, FINE, bandOf, unseen, type Band, type Detail, type Quality } from '../realistic-ai-characters/rules.ts'
import { silhouette, without } from '../realistic-ai-characters/shapes.ts'
import { DETAIL, FALL, PER_TURRET, TRADES, fallTurn, wrap } from './rules.ts'
import { SIZE, TRACK, tracksOf, type Tracks } from './tracks.ts'

export const MOST = LIMITS.turrets * PER_TURRET

interface Man {
  row: number
  trade: CitizenRole
  tracks: Tracks
  band: Band
  away: number
  /** at their post in this frame; or fallen, and how long ago (s) */
  here: boolean
  seen: boolean
  known: boolean
  down: number
  /** how far through the reload they are, 1 where they stand by a loaded machine, eased; and their own place in the round of standing */
  work: number
  rests: number
  begins: number
  /** as they were when they were struck */
  was: Float32Array
  /** on the platform, and the way they face there; what is left of a jump from one place to another */
  x: number
  z: number
  yaw: number
  dx: number
  dz: number
  dyaw: number
  turn: number
  /** the turret's place in the world */
  at: THREE.Matrix4
}
interface Rank { trade: CitizenRole; band: Band; mesh: THREE.InstancedMesh; rows: THREE.InstancedBufferAttribute; worn: boolean }

const HELD = (bone: number): boolean => bone === BONE.propL || bone === BONE.propR
/** One corner that is nowhere, in the right format: a mesh with it compiles the shader everybody will be drawn with. */
const NOBODY: Shape = {
  position: new Float32Array(9), normal: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), uv: new Float32Array(6), bone: new Float32Array(9), part: new Float32Array(6),
  surf: new Float32Array(12).fill(0.5), hero: new Float32Array(12), heroUv: new Float32Array(6), index: new Uint32Array([0, 1, 2]),
}

/** The bodies of one faction's crews, cut once: a rematch wears them again. */
export class Wardrobe {
  private readonly tailor: Outfitter
  private readonly cut = new Map<string, Shape>()

  constructor(readonly hero: Hero, readonly faction: FactionId) {
    this.tailor = new Outfitter(hero, faction)
  }

  shape(trade: CitizenRole, band: Band, quality: Quality): Shape {
    const fine = band ? 'far' : FINE[quality], key = `${trade}|${band}|${fine}`
    let s = this.cut.get(key)
    if (s) return s
    // (their hands are the machine's: hammers and baskets stay at home)
    s = band === 2 ? silhouette(this.shape(trade, 1, quality), CROWD_TRIANGLES) : without(this.tailor.dress(trade, fine), HELD)
    this.cut.set(key, s)
    return s
  }
}

export class GunCrews {
  readonly group = new THREE.Group()
  /** the bodies are there: the siege's own dolls need not be drawn */
  ready = false
  private readonly ranks: Rank[] = []
  private readonly men: Man[] = []
  private readonly near: Man[] = []
  private readonly texture = crewTexture(MOST)
  private readonly data: Float32Array
  private readonly surface: THREE.DataArrayTexture
  private readonly flat = flatPicture()
  private readonly material: THREE.MeshStandardMaterial
  private readonly depth: THREE.MeshDepthMaterial
  private readonly pictures: Record<string, THREE.IUniform>
  private readonly detail: Detail
  private dt = 0
  /** 0-1 round their standing */
  private clock = 0
  private frame = 0
  private wrote = false
  private gone = false

  constructor(readonly faction: FactionId, readonly quality: Quality) {
    this.group.name = 'siege-gun-crews'
    this.detail = DETAIL[quality]
    this.data = this.texture.image.data as unknown as Float32Array
    this.surface = surfaceTexture(quality === 'low' ? 128 : 256)
    this.material = citizenMaterial(this.texture, this.surface)
    // (the pictures are the fighter's: put in when he is there, the shader is the same with or without them)
    this.pictures = heroUniforms({ skin: this.flat, skinNormal: null, eyes: this.flat, hair: this.flat }, this.flat, { skin: [1, 1, 1], hair: [1, 1, 1] })
    new HeroLayer(this.material, this.pictures)
    this.depth = citizenDepthMaterial(this.texture)
    for (const trade of new Set(TRADES[faction])) for (const band of BANDS) {
      const rows = rowNumbers(), mesh = new THREE.InstancedMesh(new Body(NOBODY).wear(rows), this.material, MOST)
      mesh.name = `siege-gun-crew-${trade}-${band}`
      mesh.count = 0
      mesh.customDepthMaterial = this.depth
      mesh.castShadow = DETAIL[quality].shadows[band]
      mesh.receiveShadow = true
      // (whoever is out of the picture is left out one by one)
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
      this.ranks.push({ trade, band, mesh, rows, worn: false })
    }
    for (let row = 0; row < MOST; row++) this.men.push(this.meet(row))
  }

  private meet(row: number): Man {
    const second = row % PER_TURRET > 0, trade = TRADES[this.faction][second ? 1 : 0]
    const o = outfitFor(this.faction, 97, trade, row), c = new THREE.Color()
    for (let i = 0; i < SLOTS; i++) {
      c.setHex(o.color[i])
      this.data.set([c.r, c.g, c.b, o.shown[i] && i !== SLOT.basket ? 1 : 0], (row * TEXELS + BONES.length * 3 + i) * 4)
    }
    return {
      row, trade, tracks: tracksOf(this.faction)[second ? 1 : 0], band: 2, away: 0, here: false, seen: false, known: false, down: 0, work: 1, rests: 1, begins: (row * 0.618034 + 0.31) % 1,
      was: new Float32Array(SIZE), x: 0, z: 0, yaw: 0, dx: 0, dz: 0, dyaw: 0, turn: 0, at: new THREE.Matrix4(),
    }
  }

  /** The fighter's body and pictures; `most`: shapes put on now, at most. True: everybody is dressed. */
  clothe(w: Wardrobe, most = Infinity): boolean {
    if (this.ready) return true
    const { skin, hair } = STARTER_OUTFITS[this.faction], u = heroUniforms(w.hero.pictures, this.flat, { skin, hair })
    for (const k of Object.keys(u)) this.pictures[k].value = u[k].value
    for (const r of this.ranks) {
      if (r.worn) continue
      if (most-- <= 0) return false
      const now = new Body(w.shape(r.trade, r.band, this.quality)).wear((r.rows = rowNumbers()))
      r.mesh.geometry.dispose()
      r.mesh.geometry = now
      r.worn = true
    }
    return (this.ready = true)
  }

  // ---- a tick: `begin`, each of them at their post or fallen, `end` ----
  // (Nothing is made here, and numbers are not handed from function to function: each would be a small thing left on the heap.)

  begin(dt: number): void {
    this.dt = dt
    this.clock = (this.clock + dt / TRACK.round) % 1
    this.frame++
    this.wrote = false
    for (let i = 0; i < MOST; i++) this.men[i].here = false
  }

  /** How far they are from the camera, and whether they are in the picture at all. */
  private met(s: Man, turret: THREE.Matrix4, eye: THREE.Matrix4): void {
    const e = eye.elements, t = turret.elements
    s.here = true
    s.at.copy(turret)
    const dx = t[0] * s.x + t[8] * s.z + t[12] - e[12], dy = t[13] + 1 - e[13], dz = t[2] * s.x + t[10] * s.z + t[14] - e[14]
    s.away = Math.sqrt(dx * dx + dy * dy + dz * dz)
    s.seen = !unseen(-(dx * e[8] + dy * e[9] + dz * e[10]), s.away)
  }

  /** Number `row` works as `w` says, on the turret at `turret`, `u.at` (0-1) through its reload; `eye` is the camera's place. */
  work(row: number, w: CrewPose, turret: THREE.Matrix4, u: { readonly at: number; readonly loaded: boolean }, eye: THREE.Matrix4): void {
    const s = this.men[row], { dt } = this
    // From the last moment of one reload to the first of the next is a jump: they take a step instead.
    const jx = s.x + s.dx - w.x, jz = s.z + s.dz - w.z
    if (!s.known || s.down > 0) s.dx = s.dz = s.dyaw = 0
    else if ((w.x - s.x) * (w.x - s.x) + (w.z - s.z) * (w.z - s.z) > 0.01 || Math.abs(w.yaw - s.yaw) > 0.35) {
      s.dx = jx
      s.dz = jz
      s.dyaw += wrap(s.yaw - w.yaw)
    }
    const k = Math.exp(-dt * 7)
    s.dx *= k
    s.dz *= k
    s.dyaw *= k
    s.x = w.x
    s.z = w.z
    s.yaw = w.yaw
    s.work = u.at
    const want = u.loaded ? 1 : 0
    s.rests = s.known ? want + (s.rests - want) * Math.exp(-dt * 9) : want
    const back = s.down > 0
    s.down = s.turn = 0
    this.met(s, turret, eye)
    if (s.known && !back && (!s.seen || (this.frame + s.row) % this.detail.every[s.band] !== 0)) return
    s.known = true
    this.lay(s)
  }

  /** Their turret has just been, or was, destroyed. */
  fall(row: number, turret: THREE.Matrix4, eye: THREE.Matrix4): void {
    const s = this.men[row]
    // (never seen at work: there is nobody to fall)
    if (!s.known || s.down >= FALL.gone) return
    if (!s.down) {
      const from = row * TEXELS * 4
      for (let i = 0; i < SIZE; i++) s.was[i] = this.data[from + i]
      s.x += s.dx
      s.z += s.dz
      s.yaw += s.dyaw
      s.dx = s.dz = s.dyaw = 0
      s.turn = fallTurn(s.x, s.z, s.yaw)
    }
    const before = s.down
    s.down += this.dt
    this.met(s, turret, eye)
    if (before < FALL.posed) this.lay(s)
  }

  /** Writes how they are now: between two moments of what was recorded, and between work and rest. */
  private lay(s: Man): void {
    const { data } = this, to = s.row * TEXELS * 4, { work, rest, fall } = s.tracks
    this.wrote = true
    if (s.down > 0) {
      const f = Math.min(1, s.down / FALL.posed) * (TRACK.fall - 1), i = Math.min(TRACK.fall - 2, Math.floor(f)), k = f - i, a = i * SIZE, b = a + SIZE
      const from = Math.max(0, 1 - s.down / 0.22)
      for (let j = 0; j < SIZE; j++) {
        const now = fall[a + j] + (fall[b + j] - fall[a + j]) * k
        data[to + j] = now + (s.was[j] - now) * from
      }
      return
    }
    const w = Math.min(1, Math.max(0, s.work)) * (TRACK.work - 1), i = Math.min(TRACK.work - 2, Math.floor(w)), k = w - i, a = i * SIZE, b = a + SIZE
    const r = ((this.clock + s.begins) % 1) * TRACK.rest, n = Math.floor(r) % TRACK.rest, q = r - Math.floor(r), c = n * SIZE, d = ((n + 1) % TRACK.rest) * SIZE
    const e = s.rests * s.rests * (3 - 2 * s.rests)
    for (let j = 0; j < SIZE; j++) {
      const x = work[a + j] + (work[b + j] - work[a + j]) * k
      data[to + j] = x + (rest[c + j] + (rest[d + j] - rest[c + j]) * q - x) * e
    }
  }

  end(): void {
    const { near, ranks, detail } = this
    let n = 0
    for (let i = 0; i < MOST; i++) if (this.men[i].here && this.men[i].seen) near[n++] = this.men[i]
    if (near.length > n) near.length = n
    // (nearest first; they hardly change places, and `sort` would leave two lists behind each time)
    for (let i = 1; i < near.length; i++) {
      const s = near[i]
      let j = i - 1
      for (; j >= 0 && near[j].away > s.away; j--) near[j + 1] = near[j]
      near[j + 1] = s
    }
    for (let i = 0; i < ranks.length; i++) ranks[i].mesh.count = 0
    for (let i = 0; i < near.length; i++) {
      const s = near[i]
      // (now and then is enough: nobody changes places in a tenth of a second)
      if (this.frame % 6 === 1) s.band = bandOf(detail, i, s.away, s.band)
      for (let j = 0; j < ranks.length; j++) {
        const r = ranks[j]
        if (r.band !== s.band || r.trade !== s.trade) continue
        const n = r.mesh.count++
        this.place(s, r.mesh.instanceMatrix.array as Float32Array, n * 16)
        r.rows.array[n] = s.row
      }
    }
    if (this.wrote) this.texture.needsUpdate = true
    for (let i = 0; i < ranks.length; i++) {
      const { mesh, rows } = ranks[i]
      // (all are in the first pictures, so that the shader is there before anybody is)
      mesh.visible = mesh.count > 0 || this.frame < 4
      if (!mesh.count) continue
      mesh.instanceMatrix.needsUpdate = true
      rows.needsUpdate = true
    }
  }

  /** Where they stand or lie: the turret's place and theirs on it, written out. */
  private place(s: Man, out: Float32Array, o: number): void {
    const f = Math.min(1, s.down / FALL.turn), yaw = s.yaw + s.dyaw + s.turn * f * f * (3 - 2 * f), sin = Math.sin(yaw), cos = Math.cos(yaw)
    const x = s.x + s.dx, z = s.z + s.dz, y = -Math.max(0, s.down - FALL.lie) * FALL.sink, m = s.at.elements
    for (let r = 0; r < 3; r++) {
      out[o + r] = m[r] * cos - m[8 + r] * sin
      out[o + 4 + r] = m[4 + r]
      out[o + 8 + r] = m[r] * sin + m[8 + r] * cos
      out[o + 12 + r] = m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]
    }
    out[o + 3] = out[o + 7] = out[o + 11] = 0
    out[o + 15] = 1
  }

  info(): { ready: boolean; bands: number[]; draws: number; triangles: number; fallen: number } {
    const bands = [0, 0, 0]
    let draws = 0, triangles = 0
    for (const { mesh, band } of this.ranks) {
      bands[band] += mesh.count
      if (mesh.count) draws++
      triangles += (mesh.count * mesh.geometry.index!.count) / 3
    }
    return { ready: this.ready, bands, draws, triangles, fallen: this.men.filter((s) => s.here && s.down > 0).length }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.ready = false
    this.group.removeFromParent()
    for (const { mesh } of this.ranks) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    for (const x of [this.material, this.depth, this.texture, this.surface, this.flat]) x.dispose()
  }
}

const rowNumbers = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1).setUsage(THREE.DynamicDrawUsage)
