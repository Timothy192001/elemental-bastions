// What a siege does to a base's walls, on screen: cracks that run as a part's health goes, fire that creeps over it,
// frost that closes over it, a whirl that turns on it; and when it falls, the pieces, the dust and the heap it leaves.
//
// It draws over walls somebody else draws and takes nothing away: hide a fallen part's own mesh (all of it for the
// gate, the gap for a wall) on the same `breach` event.
import * as THREE from 'three'
import { makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { rockMaterial } from '../../../game/earth-visuals.ts'
import { LOAD_SHED } from '../../../game/frame-budget.ts'
import { plumes } from '../../../game/plumes.ts'
import { waterMaterial } from '../../../game/water-visuals.ts'
import { CLING, DebrisPool, FLY, REST, WHIRL, throwFor, type Throw } from './debris.ts'
import { BREACH_TIERS, LOOK, makeLook, stepLook, styleOf, whirlOf, type BreachEvent, type BreachOpeningLike, type BreachPart, type BreachStyle, type BreachTier, type PartLook } from './look.ts'
import { WallSkin, Whirls } from './surface.ts'

export interface BreachOptions {
  /** The walls' height (m). */
  height?: number
  /** The ground's height at a place; flat at 0 without it. */
  ground?: (x: number, z: number) => number
  tier?: BreachTier
  /** The walls' own colour, for the pieces they break into. */
  wallColor?: number
}

const MAX_PARTS = 40
const POOL = { rock: 440, wood: 72, ice: 160 } as const
const TAU = Math.PI * 2
const WHIRL_HIGH = 12
const WHIRL_WIDE = 4.2
/** One over the rock material's own colour, a warm dark brown: with it a piece is the wall's colour. */
const ROCK_GREY = [5.6, 7, 9.2]
const DUST = 0xb3a48c

/** Pieces of one material: a pool and the instanced mesh it is drawn with. */
class Pieces {
  readonly pool: DebrisPool
  readonly mesh: THREE.InstancedMesh

  constructor(readonly geo: THREE.BufferGeometry, readonly mat: THREE.Material, max: number, name: string, lit: boolean, long: boolean) {
    this.pool = new DebrisPool(max, long)
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.name = name
    this.mesh.frustumCulled = false
    if (lit) {
      // (there from the start: a colour that came later would be another program)
      this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3)
      this.mesh.receiveShadow = true
    } else this.mesh.renderOrder = 3
    this.mesh.count = 0
  }

  draw(): void {
    const p = this.pool
    if (!p.dirty) return
    p.dirty = false
    this.mesh.count = p.used
    for (let i = 0; i < p.used; i++) {
      const o = i * 3, k = p.mode[i] === 0 ? 0 : p.scale[i]
      EULER.set(p.turn[o], p.turn[o + 1], p.turn[o + 2])
      PLACE.set(p.at[o], p.at[o + 1], p.at[o + 2])
      SIZE.set(p.size[o] * k, p.size[o + 1] * k, p.size[o + 2] * k)
      this.mesh.setMatrixAt(i, MATRIX.compose(PLACE, TURN.setFromEuler(EULER), SIZE))
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  tint(i: number, c: THREE.Color, k: number): void {
    const a = this.mesh.instanceColor
    if (!a) return
    a.setXYZ(i, c.r * k, c.g * k, c.b * k)
    a.needsUpdate = true
  }

  dispose(): void {
    this.geo.dispose()
    this.mesh.dispose()
  }
}

const MATRIX = new THREE.Matrix4()
const PLACE = new THREE.Vector3()
const SIZE = new THREE.Vector3()
const TURN = new THREE.Quaternion()
const EULER = new THREE.Euler(0, 0, 0, 'YXZ')
const WHITE = new THREE.Color(1, 1, 1)
const RIME = new THREE.Color(4.5, 5.6, 6.4)
const RIMED_WOOD = new THREE.Color(2.2, 3.6, 6)
const THROW: Throw = { along: 0, up: 0, into: 0, spin: 0, wait: 0, whirl: false }

/** A crystal: five-sided, thick low down, drawn to a point; its foot at 0, 1 m tall. */
function crystal(): THREE.BufferGeometry {
  const p = [[0.001, -0.12], [0.3, 0.02], [0.24, 0.55], [0.001, 1]].map(([x, y]) => new THREE.Vector2(x, y))
  return new THREE.LatheGeometry(p, 5)
}

/** A wall block with its corners knocked about: 1 m each way, flat-sided. (No `aRock`: the material reads plain stone.) */
function block(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2).toNonIndexed()
  const pos = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    // the same corner in every face it belongs to moves the same way
    const r = makeRng(Math.round((x * 2 + 1) * 2 + (y * 2 + 1) * 20 + (z * 2 + 1) * 200) + 5)
    const outer = (Math.abs(x) + Math.abs(y) + Math.abs(z)) * 2
    const k = 1 - (outer > 2.5 ? r() * 0.42 : outer > 1.5 ? r() * 0.14 : -r() * 0.06)
    pos.setXYZ(i, x * k + (r() - 0.5) * 0.08, y * k + (r() - 0.5) * 0.08, z * k + (r() - 0.5) * 0.08)
  }
  g.computeVertexNormals()
  return g
}

export class BreachVisuals {
  readonly group = new THREE.Group()
  private readonly time = { value: 0 }
  private readonly skin = new WallSkin(MAX_PARTS, this.time)
  private readonly whirls = new Whirls(BREACH_TIERS.whirls.high, this.time)
  private readonly iceMat = waterMaterial('ice', false, false, 0.75)
  private readonly woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.92 })
  private readonly rock = new Pieces(block(), rockMaterial(), POOL.rock, 'breach-rock', true, false)
  private readonly wood = new Pieces(new THREE.BoxGeometry(1, 1, 1), this.woodMat, POOL.wood, 'breach-wood', true, true)
  private readonly ice = new Pieces(crystal(), this.iceMat, POOL.ice, 'breach-ice', false, true)
  private readonly wall = new THREE.Color()
  private looks: PartLook[] = []
  private readonly byId = new Map<string, PartLook>()
  private rnd: Rng = makeRng(7)
  private tier: BreachTier
  private height: number
  private ground: (x: number, z: number) => number
  /** Soft cards owed, and whose turn it is to let one go. */
  private owed = 0
  private turnOf = 0

  constructor(private readonly scene: THREE.Scene, options: BreachOptions = {}) {
    this.tier = options.tier ?? 'high'
    this.height = options.height ?? 7
    this.ground = options.ground ?? (() => 0)
    this.setWallColor(options.wallColor ?? 0x8a8880)
    this.group.name = 'breach-visuals'
    this.group.add(this.skin.mesh, this.whirls.mesh, this.rock.mesh, this.wood.mesh, this.ice.mesh)
    this.setTier(this.tier)
    scene.add(this.group)
  }

  /** A new siege: these walls, with whatever has already fallen lying in its heap. */
  begin(parts: readonly BreachPart[], openings: readonly BreachOpeningLike[] = []): void {
    this.clear()
    this.looks = parts.slice(0, MAX_PARTS).map(makeLook)
    for (const l of this.looks) this.byId.set(l.part.id, l)
    for (const o of openings) {
      const l = this.byId.get(o.id)
      if (!l) continue
      l.fell = LOOK.tear.gone + LOOK.embers
      l.gapHalf = o.width / 2
      l.style = 'stone'
      l.crack = 1
      this.heap(l)
    }
    this.looks.forEach((l, i) => {
      this.skin.at.setXYZW(i, l.x, this.ground(l.x, l.z), l.z, Math.atan2(l.part.outX, l.part.outZ))
      this.skin.seat.setXY(i, l.seatU, l.seed)
    })
    this.skin.at.needsUpdate = this.skin.seat.needsUpdate = true
    this.skin.geo.instanceCount = this.looks.length
  }

  setTier(tier: BreachTier): void {
    this.tier = tier
    // (their shadow programs are made with the rest: a level that throws none only leaves them out)
    this.rock.mesh.castShadow = this.wood.mesh.castShadow = tier !== 'low'
  }

  setWallColor(hex: number): void {
    // against the rock picture's own grey, so a pale wall breaks into pale pieces
    this.wall.setHex(hex)
    this.wall.setRGB(this.wall.r * ROCK_GREY[0], this.wall.g * ROCK_GREY[1], this.wall.b * ROCK_GREY[2])
  }

  /** A blow landed: call it before that blow's events, so a part falls the way of what struck it. `null` = plain weapons. */
  hit(id: string, element: FactionId | null): void {
    const l = this.byId.get(id)
    if (!l || l.fell >= 0) return
    l.element = element
    if (element === 'gale') l.wind = Math.min(1, l.wind + LOOK.windPerHit)
    const p = plumes()
    if (!p || element === 'gale') return
    // a breath of grit where it struck
    const u = l.seatU + (this.rnd() - 0.5) * l.half, h = this.height * (0.25 + this.rnd() * 0.4)
    const g = this.ground(l.x, l.z)
    const hex = element === 'tide' ? 0xe2f2f8 : element === 'flame' ? 0x6a5c52 : DUST
    p.smoke(this.px(l, u, l.thick / 2 + 0.3), g + h, this.pz(l, u, l.thick / 2 + 0.3), l.part.outX * 2.4, 0.6, l.part.outZ * 2.4, 0.9, 1.5, g, hex, 0.5, -0.4)
  }

  /** The walls' events, in the order they came. */
  apply(events: readonly BreachEvent[]): void {
    for (const e of events) {
      const l = this.byId.get(e.id)
      if (!l) continue
      if (e.type === 'state') {
        if (e.to === 'breached') l.style = styleOf(e.from, l.element)
        else if (e.to === 'frozen') this.grow(l)
        else if (e.to === 'cracked' && e.from === 'intact') this.crumble(l)
      } else if (e.type === 'breach' && l.fell < 0) this.fall(l, e.opening.width / 2)
    }
  }

  update(dt: number): void {
    if (!(dt > 0)) return
    this.time.value = (this.time.value + dt) % 600
    this.iceMat.uniforms.uTime.value = this.time.value
    const look = this.skin.look, size = this.skin.size
    let whirls = 0
    const most = BREACH_TIERS.whirls[this.tier]
    let busy = 0
    for (let i = 0; i < this.looks.length; i++) {
      const l = this.looks[i]
      const frost = l.frost
      stepLook(l, dt)
      if (l.frost !== frost) this.ice.pool.cling(i, l.frost)
      look.setXYZW(i, l.crack, l.char, Math.max(l.heat, this.embers(l) * 0.3), l.frost)
      size.setXYZW(i, l.half, this.height, l.thick / 2, l.gapHalf)
      const w = whirlOf(l)
      if (w > 0.02 && whirls < most) {
        const off = l.fell < 0 ? l.thick / 2 + 2.2 : 0
        const x = l.x + l.part.outX * off, z = l.z + l.part.outZ * off
        this.whirls.at.setXYZW(whirls, x, this.ground(x, z), z, WHIRL_HIGH)
        this.whirls.look.setXYZW(whirls, w, l.seed, Math.min(1, l.heat + this.embers(l)) * 0.8, WHIRL_WIDE)
        whirls++
      }
      if (l.heat > 0.05 || w > 0.05 || this.embers(l) > 0.05 || (l.frost > 0.1 && l.fell < 0)) busy++
    }
    look.needsUpdate = size.needsUpdate = true
    this.whirls.geo.instanceCount = whirls
    if (whirls > 0) this.whirls.at.needsUpdate = this.whirls.look.needsUpdate = true
    if (busy > 0) this.breathe(dt, busy)
    this.rock.pool.step(dt, this.rnd)
    this.wood.pool.step(dt, this.rnd)
    this.ice.pool.step(dt, this.rnd)
    this.rock.draw()
    this.wood.draw()
    this.ice.draw()
  }

  clear(): void {
    this.looks = []
    this.byId.clear()
    this.rock.pool.clear()
    this.wood.pool.clear()
    this.ice.pool.clear()
    this.skin.geo.instanceCount = this.whirls.geo.instanceCount = 0
    this.owed = 0
    this.rnd = makeRng(7)
  }

  /** What is on screen now (for tests and the hook). */
  info(): { parts: number; pieces: number; moving: number; heaped: number; crystals: number; whirls: number } {
    const all = [this.rock, this.wood, this.ice]
    const sum = (f: (p: DebrisPool) => number): number => all.reduce((n, q) => n + f(q.pool), 0)
    return {
      parts: this.looks.length,
      pieces: sum((p) => p.used - p.count(0)),
      moving: sum((p) => p.count(FLY) + p.count(WHIRL)),
      heaped: sum((p) => p.kept.reduce((n, k) => n + k, 0)),
      crystals: this.ice.pool.count(CLING),
      whirls: this.whirls.geo.instanceCount,
    }
  }

  dispose(): void {
    this.scene.remove(this.group)
    this.skin.dispose()
    this.whirls.dispose()
    for (const p of [this.rock, this.wood, this.ice]) p.dispose()
    // (the rock's material is the game's own, shared)
    this.woodMat.dispose()
    this.iceMat.dispose()
  }

  // ---- places on a part: `u` m along it, `w` m out from its middle -----------------------------------------------------

  private px(l: PartLook, u: number, w: number): number {
    return l.x + u * l.part.outZ + w * l.part.outX
  }

  private pz(l: PartLook, u: number, w: number): number {
    return l.z - u * l.part.outX + w * l.part.outZ
  }

  private embers(l: PartLook): number {
    return l.fell >= 0 && l.style === 'flame' ? Math.max(0, 1 - l.fell / LOOK.embers) : 0
  }

  // ---- what happens once -----------------------------------------------------------------------------------------------

  /** The first cracks: grit runs down the face. */
  private crumble(l: PartLook): void {
    const p = plumes()
    if (!p) return
    const g = this.ground(l.x, l.z)
    for (let n = p.count(5); n > 0; n--) {
      const u = (this.rnd() - 0.5) * l.half * 1.6, w = l.thick / 2 + 0.3
      p.smoke(this.px(l, u, w), g + this.height * this.rnd(), this.pz(l, u, w), l.part.outX, -0.5, l.part.outZ, 1.3, 1.6, g, DUST, 0.5, -0.8)
    }
  }

  /** Ice stands out of a part that has just frozen, thickest at its foot. */
  private grow(l: PartLook): void {
    const pool = this.ice.pool
    if (pool.clinging(l.index)) return
    const n = BREACH_TIERS.crystals[this.tier]
    const g = this.ground(l.x, l.z)
    for (let k = 0; k < n; k++) {
      const i = pool.slot()
      if (i < 0) return
      const o = i * 3
      const foot = k % 3 !== 2
      const u = (((k + this.rnd()) / n) * 2 - 1) * l.half * 0.92
      const w = l.thick / 2 + (foot ? 0.25 + this.rnd() * 0.5 : -0.1)
      const h = foot ? -0.1 : this.height * (0.3 + this.rnd() * 0.65)
      const tall = foot ? 1.8 + this.rnd() * 2.4 : 1 + this.rnd() * 1.1
      pool.mode[i] = CLING
      pool.part[i] = l.index
      // (each comes as the frost gets to it)
      pool.wait[i] = Math.abs(u - l.seatU) / (l.half * 2.6)
      pool.scale[i] = 0
      this.set(pool.at, o, this.px(l, u, w), g + h, this.pz(l, u, w))
      const wide = tall * (0.5 + this.rnd() * 0.3)
      this.set(pool.size, o, wide, tall, wide)
      // leaning out from the wall: foot ones a little, those on the face nearly flat out
      const lean = foot ? 0.15 + this.rnd() * 0.4 : 1.15 + this.rnd() * 0.3
      this.set(pool.turn, o, l.part.outZ * lean, this.rnd() * 0.6, -l.part.outX * lean)
      pool.floor[i] = g
    }
  }

  private fall(l: PartLook, gapHalf: number): void {
    const style = l.style ?? styleOf('', l.element)
    l.style = style
    l.fell = 0
    l.gapHalf = gapHalf
    l.crack = 1
    if (style === 'flame') l.char = Math.max(l.char, 0.85)
    if (style === 'tide') l.frost = Math.max(l.frost, 0.8)
    const gate = l.part.kind === 'gate'
    const g = this.ground(l.x, l.z)
    const n = BREACH_TIERS.loose[this.tier]
    // the gap's own face, cut into pieces: they stand where they stood and leave from there
    const cols = Math.max(2, Math.round(Math.sqrt((n * gapHalf * 2) / this.height)))
    const rows = Math.ceil(n / cols)
    const wide = (gapHalf * 2) / cols, high = this.height / rows
    for (let k = 0; k < n; k++) {
      const cu = ((k % cols) + 0.5) / cols, ch = (Math.floor(k / cols) + 0.5) / rows
      const u = (cu * 2 - 1) * gapHalf
      const kind = style === 'tide' && k % 3 !== 0 ? this.ice : gate && this.rnd() < 0.78 ? this.wood : this.rock
      const i = kind.pool.slot()
      if (i < 0) continue
      const o = i * 3, p = kind.pool
      const t = throwFor(style, cu * 2 - 1, ch, this.rnd, THROW)
      const w = (this.rnd() - 0.5) * l.thick * 0.6
      this.set(p.at, o, this.px(l, u, w), g + ch * this.height, this.pz(l, u, w))
      this.set(p.v, o, t.along * l.part.outZ - t.into * l.part.outX, t.up, -t.along * l.part.outX - t.into * l.part.outZ)
      this.set(p.turn, o, this.rnd() * 0.5, Math.atan2(l.part.outX, l.part.outZ) + (this.rnd() - 0.5) * 0.6, this.rnd() * 0.5)
      this.set(p.spin, o, (this.rnd() - 0.5) * t.spin, (this.rnd() - 0.5) * t.spin, (this.rnd() - 0.5) * t.spin)
      const s = 0.75 + this.rnd() * 0.4
      if (kind === this.ice) this.set(p.size, o, wide * 0.95 * s, high * 1.25 * s, wide * 0.7 * s)
      else if (kind === this.wood) this.set(p.size, o, 0.6 + this.rnd() * 0.3, high * (1 + this.rnd() * 0.7), 0.2)
      else this.set(p.size, o, wide * 1.15 * s, high * 1.15 * s, Math.min(l.thick, 1.6) * s)
      p.mode[i] = t.whirl ? WHIRL : FLY
      p.part[i] = l.index
      p.wait[i] = t.wait
      p.floor[i] = g
      p.mid[i * 2] = l.x
      p.mid[i * 2 + 1] = l.z
      this.colour(kind, i, style)
    }
    this.ice.pool.letGo(l.index, l.x - l.part.outX * 2, l.z - l.part.outZ * 2, this.rnd)
    this.heap(l)
    this.burst(l, style)
  }

  private colour(kind: Pieces, i: number, style: BreachStyle): void {
    const k = 0.82 + this.rnd() * 0.36
    if (style === 'flame') kind.tint(i, WHITE, 0.3 + this.rnd() * 0.25)
    else if (style === 'tide') kind.tint(i, kind === this.rock ? RIME : RIMED_WOOD, k)
    else kind.tint(i, kind === this.rock ? this.wall : WHITE, k)
  }

  /** What stays: broken stone piled against each side of the gap, highest at the wall. The middle is clear to walk. */
  private heap(l: PartLook): void {
    const n = BREACH_TIERS.heap[this.tier]
    const g = this.ground(l.x, l.z)
    const style = l.style ?? 'stone'
    for (const side of [-1, 1]) {
      for (let k = 0; k < n; k++) {
        const kind = l.part.kind === 'gate' && k % 2 ? this.wood : this.rock
        const i = kind.pool.slot()
        if (i < 0) return
        const o = i * 3, p = kind.pool
        const s = kind === this.wood ? 1 : 1.9 - (k / n) * 0.8 + this.rnd() * 0.4
        const u = side * (l.gapHalf + 0.35 - (k % 2) * 0.75)
        const w = ((k + 0.5) / n - 0.5) * (l.thick + 2.2)
        this.set(p.at, o, this.px(l, u, w), g + (kind === this.wood ? 0.9 : s * 0.22 + (k % 2 ? 0 : 0.35)), this.pz(l, u, w))
        this.set(p.turn, o, this.rnd() * TAU, this.rnd() * TAU, this.rnd() * TAU)
        if (kind === this.wood) {
          this.set(p.size, o, 0.45, 3 + this.rnd() * 1.4, 0.22)
          this.set(p.turn, o, (this.rnd() - 0.5) * 0.9, this.rnd() * TAU, side * (0.6 + this.rnd() * 0.5))
        } else this.set(p.size, o, s * 1.15, s * 0.9, s)
        p.mode[i] = REST
        p.kept[i] = 1
        p.scale[i] = 0
        p.part[i] = l.index
        p.floor[i] = g
        this.colour(kind, i, style)
      }
    }
  }

  /** The moment it goes: dust, fire, frozen mist or a blast of wind, all along the gap. */
  private burst(l: PartLook, style: BreachStyle): void {
    const p = plumes()
    if (!p) return
    const g = this.ground(l.x, l.z), H = this.height
    if (style === 'flame') {
      p.fireball(l.x, g + H * 0.35, l.z, g, 2.6)
      for (let n = p.count(9); n > 0; n--) this.puff(l, 0x4a423d, 0.6, 2.4, 1.6)
    } else if (style === 'tide') {
      p.glow(l.x, g + H * 0.45, l.z, 0.35, 11, 0xbfe8ff, 0.7)
      for (let n = p.count(22); n > 0; n--) this.puff(l, this.rnd() < 0.6 ? 0xeaf6fb : 0xb4dcea, 0.42, 5, 0.1)
    } else if (style === 'gale') {
      p.gust(l.x, l.z, g, 3)
      for (let n = p.count(8); n > 0; n--) this.puff(l, 0xc9b899, 0.42, 3.4, 0.6)
    } else for (let n = p.count(34); n > 0; n--) this.puff(l, this.rnd() < 0.5 ? DUST : 0x93866f, 0.6, 3.6, 0.35)
  }

  private puff(l: PartLook, hex: number, strength: number, out: number, lift: number): void {
    const p = plumes()
    if (!p) return
    const u = (this.rnd() * 2 - 1) * l.gapHalf, h = this.rnd()
    const side = this.rnd() < 0.5 ? 1 : -1, v = out * (0.5 + this.rnd())
    const g = this.ground(l.x, l.z)
    p.smoke(this.px(l, u, side), g + 0.4 + h * h * this.height * 0.9, this.pz(l, u, side), l.part.outX * v * side + (this.rnd() - 0.5) * 2, 0.4 + this.rnd() * 1.2, l.part.outZ * v * side + (this.rnd() - 0.5) * 2, 1.5 + this.rnd() * 1.3, 2.2 + this.rnd() * 1.8, g, hex, strength, lift)
  }

  // ---- what goes on -----------------------------------------------------------------------------------------------------

  /** Flames, smoke, cold mist and streaks of air: one allowance a second, the busy parts taking turns. */
  private breathe(dt: number, busy: number): void {
    const p = plumes()
    if (!p) return
    const rate = Math.min(busy * 60, BREACH_TIERS.cards[this.tier]) * LOAD_SHED.share
    this.owed = Math.min(8, this.owed + rate * dt)
    while (this.owed >= 1) {
      this.owed--
      for (let n = 0; n < this.looks.length; n++) {
        this.turnOf = (this.turnOf + 1) % this.looks.length
        const l = this.looks[this.turnOf]
        const w = whirlOf(l), e = this.embers(l)
        if (w > 0.05) this.wind(l, w)
        else if (l.heat > 0.05 || e > 0.05) this.burn(l, Math.max(l.heat, e))
        else if (l.frost > 0.1 && l.fell < 0) this.chill(l)
        else continue
        break
      }
    }
  }

  private burn(l: PartLook, heat: number): void {
    const p = plumes()
    if (!p) return
    const g = this.ground(l.x, l.z), r = this.rnd()
    if (l.fell >= 0) {
      // in the heaps, clear of the way through
      const side = this.rnd() < 0.5 ? 1 : -1
      const u = side * (l.gapHalf - this.rnd() * 1.1), w = (this.rnd() - 0.5) * (l.thick + 1.6)
      if (r < 0.7) p.flame(this.px(l, u, w), g + 0.4 + this.rnd() * 0.6, this.pz(l, u, w), 0, 1.6, 0, 0.6, 0.9 + heat * 0.8, g, 1.7, 1.6, heat)
      else p.smoke(this.px(l, u, w), g + 1.4, this.pz(l, u, w), 0, 1.8, 0, 2.2, 2, g, 0x3d3733, 0.4 * heat, 1)
      return
    }
    // as far along as the fire has crept; out of the face, and over the top once it is there
    const reach = Math.min(1, 0.2 + l.char)
    const u = Math.max(-1, Math.min(1, l.seatU / l.half + (this.rnd() * 2 - 1) * reach)) * l.half
    const top = l.char > 0.6 && r < 0.45
    const w = top ? (this.rnd() - 0.5) * l.thick : l.thick / 2 + 0.25
    const h = top ? this.height : this.rnd() * this.height * 0.75 * reach
    if (r > 0.82) p.smoke(this.px(l, u, w), g + this.height + 0.8, this.pz(l, u, w), 0, 2.4, 0, 2.6, 3, g, 0x3d3733, 0.42 * heat, 1.2)
    else p.flame(this.px(l, u, w), g + h, this.pz(l, u, w), l.part.outX * 0.5, 2.6, l.part.outZ * 0.5, 0.7, 1.7 + this.rnd() * 0.9, g, 2, 2.4, heat)
  }

  private wind(l: PartLook, level: number): void {
    const p = plumes()
    if (!p) return
    const off = l.fell < 0 ? l.thick / 2 + 2.2 : 0
    const x = l.x + l.part.outX * off, z = l.z + l.part.outZ * off, g = this.ground(x, z)
    const h = this.rnd()
    if (h < 0.35) {
      const a = this.rnd() * TAU, r = 1.6 + this.rnd() * 1.4
      p.smoke(x + Math.sin(a) * r, g + 0.4, z + Math.cos(a) * r, Math.cos(a) * 4, 1.4, -Math.sin(a) * 4, 1.1, 1.8, g, 0xb9a888, 0.42 * level, 0.6)
    } else p.coil(x, g + h * WHIRL_HIGH * 0.7, z, WHIRL_WIDE * (0.25 + 0.65 * h * h) * level, 8 - 3 * h, 2.4, 0.7, 0.8 + h, g, 1.9, h < 0.55 ? 0xcdbb9c : 0xe8eef0, 0.6 * level, 0.3)
  }

  private chill(l: PartLook): void {
    const p = plumes()
    if (!p || this.rnd() < 0.55) return
    // cold air runs down the face and out along the ground
    const u = (this.rnd() * 2 - 1) * l.half, w = l.thick / 2 + 0.4, g = this.ground(l.x, l.z)
    p.smoke(this.px(l, u, w), g + this.rnd() * 1.6, this.pz(l, u, w), l.part.outX * 1.3, -0.2, l.part.outZ * 1.3, 1.9, 1.9, g, 0xdff1f7, 0.24 * l.frost, 0)
  }

  private set(a: Float32Array, o: number, x: number, y: number, z: number): void {
    a[o] = x
    a[o + 1] = y
    a[o + 2] = z
  }
}

