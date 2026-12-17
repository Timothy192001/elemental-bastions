// Runs the move kit (MASTER_PLAN 8.9; rules and numbers in kit.ts): the jabs, the Bending Walls, the
// control and utility moves and the ground pound's burst. Like techniques-run.ts it never reaches into
// the game: game.ts passes a small host for hits, heals and pushes, and asks back which fighters have a
// wall up (`wallOf`) or a buff (`takenK`, `speedK`).
import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import type { FxBus } from './fx.ts'
import type { FireVisuals } from './fire-visuals.ts'
import type { WaterVisuals } from './water-visuals.ts'
import { waterMaterial } from './water-visuals.ts'
import { stoneWall, rockGeometry, rockMaterial, type EarthVisuals } from './earth-visuals.ts'
import { airShotLook, type AirVisuals } from './air-visuals.ts'
import { fireballClock, fireballMaterial } from './technique-visuals.ts'
import type { AudioBus } from './audio.ts'
import { ELEMENT_SFX } from './element-sfx.ts'
import { heightAt } from './terrain.ts'
import { sweptHit } from './techniques.ts'
import { KIT, inCone, jabRadius, pickInCone, poundDamage, wallAhead, wallCoverDist, wallCovers, wallHalf, wallTouches } from './kit.ts'
import { constructOn, remainsLife, tall, wide } from './construct-look.ts'
import { REMAINS, within } from './remains.ts'
import { elementWallMaterial } from './guard-wall.ts'
import { GUARD_LOOK } from './guard-look.ts'
import { funnelMaterial } from './signature-visuals.ts'

export interface KitUnit {
  id: number
  faction: ElementId
  x: number
  z: number
  yaw: number
  radius: number
  alive: boolean
  hp: number
  maxHp: number
  mv: { y: number }
}

export interface KitHitOpts {
  knock?: number
  burn?: number
  slow?: number
  stun?: number
  launch?: number
  from?: { x: number; z: number } | null
  unblockable?: boolean
  /** combat-depth 18: one of Water's ice moves (Chills instead of Soaks) */
  ice?: boolean
}

export interface KitHost {
  units(): readonly KitUnit[]
  foe(a: ElementId, b: ElementId): boolean
  hit(victim: KitUnit, caster: KitUnit, damage: number, o: KitHitOpts): void
  heal(c: KitUnit, amount: number): void
  /** a shove on the knockback channel, m/s */
  push(c: KitUnit, vx: number, vz: number): void
  shake(x: number, z: number, strength: number): void
  far(x: number, z: number): boolean
  pressGrass(x: number, z: number, k: number): void
  /**
   * Tim 13 Dec: call right after `hit` on the one a shot struck. If that blow met a block or parry, the shot glances
   * off the guard: `obj` (its look, or null) is taken over and `done(obj)` called when the glance ends; true then,
   * and the caller skips its burst. (velocity in m/s)
   */
  glance?(obj: THREE.Object3D | null, el: ElementId, x: number, y: number, z: number, vx: number, vz: number,
    victim: { x: number; z: number }, done?: (o: THREE.Object3D) => void): boolean
  /** a rock spike bursting up out of the ground (the fissure's, signature-visuals.ts) */
  spike(x: number, z: number, size: number): void
  /** the share of a stun or freeze this victim takes from this caster (a bot's on the player is shorter) */
  stunK(victim: KitUnit, caster: KitUnit): number
  /** combat-depth 21: a Lightning reaching `victim`: undefined = it lands; otherwise it is caught and thrown back at
   * `to` (null: nobody in front, it flies off where the catcher faces) */
  redirect?(victim: KitUnit, caster: KitUnit): { to: KitUnit | null; damage: number } | undefined
}

export interface KitFx {
  fx: FxBus
  smoke: FxBus
  fire: FireVisuals
  water: WaterVisuals
  earth: EarthVisuals
  air: AirVisuals
  audio: AudioBus
}

import { blast } from './impact-visuals.ts'

const rnd = (a: number): number => (Math.random() - 0.5) * 2 * a
const HAND_Y = 1.3

/** shapes of each kind that can show at once */
const POOL = 4
/** rock plates in one suit of Stone Armour */
const ARMOUR_PLATES = 10
/** crystals in one Ice Prison */
const PRISON_ICE = 9
/** the Water Wall's sheet: its height, and how far the pooled Stone Wall starts under the ground (m) */
const SHEET_H = 2.6
const WALL_BURY = 2.2
// a one-on-one's Stone Wall crumbles down over its last 0.4 s to the share of its height its stumps stand
const WALL_CRUMBLE = 0.4
const WALL_STUMP = 0.13

interface Jab { el: ElementId; c: KitUnit; obj: THREE.Object3D; x: number; y: number; z: number; lift: number; dx: number; dz: number; went: number; power: number }
interface Wall {
  el: ElementId; c: KitUnit; fx: number; fz: number; t: number; life: number; obj: THREE.Object3D | null; touched: Map<number, number>; crumbled?: boolean
  /** duel modes' Fire Wall: where its last scar was laid, how many it laid, when a blow last struck it */
  scarX?: number; scarZ?: number; scars?: number; struckT?: number
  /** duel modes' Wind Shield: its whirling wall */
  whirl?: THREE.Mesh | null
  /** duel modes' Fire Wall: its curtain (found once at the cast, not every frame) */
  cur?: Curtain
}
interface Buff { armour: number; scooter: number; heal: number; healRate: number; jet: number; jetHit: Set<number>; jetX?: number; jetZ?: number }
/** Duel modes' Fire Wall: a standing curtain of flame (the guard's element wall shader) */
interface Curtain { mesh: THREE.Mesh; u: ReturnType<typeof elementWallMaterial>['u'] }
// the curtain's colours dimmed (additive flame on a bright sunlit field must not wash out to white)
const CURTAIN_DIM = 0.72
// a burnt scar along the Fire Wall's foot at the cast and every SCAR_STEP m it moves, at most SCAR_MOST a wall
const SCAR_STEP = 1.5
const SCAR_MOST = 6
interface Prison { c: KitUnit; v: KitUnit; t: number; life: number }
interface Pending { at: number; fn: () => void }

export class KitRunner {
  private time = 0
  private pending: Pending[] = []
  private jabs: Jab[] = []
  private walls: Wall[] = []
  private buffs = new Map<number, Buff>()
  private prisons: Prison[] = []
  private bolt: { t: number; line: THREE.Line[] } | null = null
  // one shape of each kind, made at the start (only the player uses the kit)
  // pools: the player and a few bots can each have one up at once (bots stop at BOT_KIT.live)
  private readonly shapes: {
    earthWall: THREE.Group[]
    waterWall: THREE.Mesh[]
    airShield: THREE.Object3D[]
    /** POOL Ice Prisons of PRISON_ICE crystals, one draw call */
    ice: THREE.InstancedMesh
    bolts: THREE.Line[]
    scooter: THREE.Object3D[]
    /** POOL sets of ARMOUR_PLATES rock plates */
    armour: THREE.InstancedMesh
    /** duel modes: POOL Fire Wall curtains */
    curtains: Curtain[]
    /** duel modes: POOL Wind Shield whirls (the Tornado funnel's dusty shader on an open cylinder) */
    whirls: THREE.Mesh[]
  }
  // the fire shot: a boiling ball of flame in a ragged shell (element look pass; the same shader as the
  // technique fireballs, so it is compiled in the menu warm-up)
  private readonly fireJabMat = fireballMaterial(1, false)
  private readonly fireJabShell = fireballMaterial(0.55, true)
  private readonly jabGeo = new THREE.SphereGeometry(1, 20, 14)
  private readonly rockGeo = rockGeometry(1, 23)
  private readonly rockMat = rockMaterial()
  private readonly m4 = new THREE.Matrix4()
  private readonly m4b = new THREE.Matrix4()
  private readonly wp = new THREE.Vector3()
  /** each Ice Prison crystal's place in its prison's own frame */
  private readonly iceLocal: THREE.Matrix4[] = []
  /** counts for the test hook */
  readonly made: Record<string, number> = {}
  hits = 0

  constructor(private readonly scene: THREE.Scene, private readonly host: KitHost, private readonly f: KitFx) {
    const hide = <T extends THREE.Object3D>(o: T): T => {
      o.visible = false
      o.frustumCulled = false
      scene.add(o)
      return o
    }
    const pool = <T extends THREE.Object3D>(make: () => T): T[] => Array.from({ length: POOL }, () => hide(make()))
    const earthWall = (): THREE.Group => {
      const w = stoneWall()
      w.scale.set(1.4, 1.45, 1.4)
      w.userData.construct = 'kit-wall'
      return w
    }
    // the water wall: a curved standing sheet of water, open toward the caster
    const sheet = new THREE.CylinderGeometry(3, 3, SHEET_H, 28, 4, true, -0.75, 1.5)
    sheet.translate(0, SHEET_H / 2, -3)
    const sheetMat = waterMaterial('jet', true, false, 0.55)
    // ice prison: cut crystals round the foe. One instanced mesh for every prison (it was nine meshes a prison);
    // the same ice shader the daggers and shards are drawn with, so no new program
    const iceMat = waterMaterial('ice', false, false, 0.7)
    const ice = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), iceMat, PRISON_ICE * POOL)
    ice.count = 0
    ice.userData.construct = 'ice-prison'
    const place = new THREE.Object3D()
    for (let i = 0; i < PRISON_ICE; i++) {
      const a = (i / PRISON_ICE) * Math.PI * 2
      const high = 1.1 + (i % 3) * 0.35
      place.scale.set(0.32, high, 0.32)
      place.position.set(Math.sin(a) * 0.55, high * 0.55, Math.cos(a) * 0.55)
      place.rotation.set(Math.cos(a) * 0.3, a, -Math.sin(a) * 0.3)
      place.updateMatrix()
      this.iceLocal.push(place.matrix.clone())
    }
    // duel modes' Fire Wall: a 1 x 1 m panel standing on its foot (scaled to the wall's width and 4 m tall)
    const curtainGeo = new THREE.PlaneGeometry(1, 1, 16, 4)
    curtainGeo.translate(0, 0.5, 0)
    // duel modes' Wind Shield: an open cylinder 1 m round and 1 m tall (scaled to the shield's radius, 4 m tall)
    const whirlGeo = new THREE.CylinderGeometry(1, 1.12, 1, 32, 4, true)
    whirlGeo.translate(0, 0.5, 0)
    // lightning: three jagged lines, white-blue and added on
    const boltMat = new THREE.LineBasicMaterial({ color: 0xcfe8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    const bolts = [0, 1, 2].map(() => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3))
      return hide(new THREE.Line(g, boltMat))
    })
    // stone armour: plates of rock that ride on the body
    const armour = new THREE.InstancedMesh(rockGeometry(0.18, 5), rockMaterial(), ARMOUR_PLATES * POOL)
    armour.castShadow = true
    armour.count = 0
    this.shapes = {
      earthWall: pool(earthWall),
      waterWall: pool(() => {
        const m = new THREE.Mesh(sheet, sheetMat)
        m.userData.construct = 'water-wall'
        return m
      }),
      airShield: pool(() => airShotLook(false, KIT.wall.airR)),
      ice: hide(ice),
      bolts,
      whirls: pool(() => {
        const m = new THREE.Mesh(whirlGeo, funnelMaterial(false))
        m.renderOrder = 4
        m.userData.construct = 'wind-shield'
        ;(m.material as THREE.ShaderMaterial).uniforms.uSeed.value = Math.random() * 9
        return m
      }),
      curtains: Array.from({ length: POOL }, () => {
        const { mat, u } = elementWallMaterial('fire', CURTAIN_DIM)
        const mesh = hide(new THREE.Mesh(curtainGeo, mat))
        mesh.renderOrder = 6
        mesh.userData.construct = 'fire-curtain'
        return { mesh, u }
      }),
      scooter: pool(() => airShotLook(false, 0.55)),
      armour: hide(armour),
    }
  }

  /** Compile every shape's shaders now (the menu warm-up), so a move's first use does not stall a phone. */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera): Promise<void> {
    const S = this.shapes
    const all = [...S.earthWall, ...S.waterWall, ...S.airShield, S.ice, ...S.scooter, S.armour, ...S.bolts, ...S.curtains.map((c) => c.mesh), ...S.whirls]
    const gen = this.clears
    for (const o of all) o.visible = true
    S.armour.count = ARMOUR_PLATES
    S.ice.count = PRISON_ICE
    try {
      // compiled in the background (compileAsync), so the menu does not freeze while it links
      await renderer.compileAsync(this.scene, camera)
    } finally {
      // (a match started meanwhile: its clear() already hid them, and its moves own them now)
      if (gen === this.clears) {
        for (const o of all) o.visible = false
        S.armour.count = 0
        S.ice.count = 0
      }
    }
  }

  /** Duel modes' Fire Wall curtain and Wind Shield whirl are not drawn on Low (no post, the weakest fill rate):
   *  Low keeps the walls' particles as in every other mode. */
  private bigShapes = true

  setTier(tier: 'low' | 'medium' | 'high'): void {
    this.bigShapes = tier !== 'low'
  }

  /** Counts clear() calls, so a warm-up that awaited across a match start leaves the shapes alone. */
  private clears = 0

  clear(): void {
    this.clears++
    this.pending = []
    for (const j of this.jabs) this.dropJab(j)
    this.jabs = []
    for (const w of this.walls) this.dropWall(w)
    this.walls = []
    this.buffs.clear()
    this.prisons = []
    this.bolt = null
    for (const b of this.shapes.bolts) b.visible = false
    for (const o of this.shapes.scooter) o.visible = false
    this.shapes.ice.visible = false
    this.shapes.ice.count = 0
    this.shapes.armour.visible = false
    this.shapes.armour.count = 0
  }

  info(): Record<string, number | Record<string, number>> {
    return { live: this.live(), jabs: this.jabs.length, walls: this.walls.length, prisons: this.prisons.length, buffs: this.buffs.size, hits: this.hits, made: { ...this.made } }
  }

  private count(id: string): void {
    this.made[id] = (this.made[id] ?? 0) + 1
  }

  private later(dt: number, fn: () => void): void {
    this.pending.push({ at: this.time + dt, fn })
  }

  private foes(c: KitUnit): KitUnit[] {
    return this.host.units().filter((o) => o.alive && this.host.foe(o.faction, c.faction))
  }

  private hit(o: KitUnit, c: KitUnit, damage: number, opts: KitHitOpts): void {
    this.hits++
    this.host.hit(o, c, damage, opts)
  }

  private buff(id: number): Buff {
    let b = this.buffs.get(id)
    if (!b) {
      b = { armour: 0, scooter: 0, heal: 0, healRate: 0, jet: 0, jetHit: new Set() }
      this.buffs.set(id, b)
    }
    return b
  }

  // ---------------- what the game asks ----------------

  /** The share of damage a fighter takes (Stone Armour halves it). */
  takenK(id: number): number {
    const b = this.buffs.get(id)
    return b && b.armour > 0 ? KIT.armour.taken : 1
  }

  /** A fighter's speed multiplier (Air Scooter, Stone Armour). */
  speedK(id: number): number {
    const b = this.buffs.get(id)
    if (!b) return 1
    return (b.scooter > 0 ? KIT.scooter.speed : 1) * (b.armour > 0 ? KIT.armour.speed : 1)
  }

  /** The Bending Wall a fighter has up and whether it stops a blow from (sx, sz); null when none. */
  wallOf(c: KitUnit, sx: number, sz: number): ElementId | null {
    for (const w of this.walls) {
      if (w.c.id !== c.id) continue
      if (wallCovers(w.el, w.fx, w.fz, sx - c.x, sz - c.z)) return w.el
    }
    return null
  }

  /** Walls, prisons and buffs up now (bots stop starting skill moves past `BOT_KIT.live`). */
  live(): number {
    return this.walls.length + this.prisons.length + this.buffs.size
  }

  /** A wall stopping a blow: a flash of its element where it was struck. */
  wallStruck(c: KitUnit, el: ElementId, sx: number, sz: number): void {
    // a duel Fire Wall's curtain flares where it eats a blow (20% still gets through: kit.ts KIT.wall.block)
    for (const w of this.walls) if (w.c.id === c.id && w.el === el) w.struckT = this.time
    const d = Math.hypot(sx - c.x, sz - c.z) || 1
    const r = el === 'air' ? KIT.wall.airR : wallAhead()
    const x = c.x + ((sx - c.x) / d) * r
    const z = c.z + ((sz - c.z) / d) * r
    const y = heightAt(x, z) + c.mv.y + 1.2
    if (this.host.far(x, z)) return
    if (el === 'fire') for (let i = 0; i < 8; i++) this.f.fx.flame(x, y, z, rnd(2), 1 + Math.random() * 2, rnd(2), 0.3, 10)
    else if (el === 'water') this.f.water.splash(x, y, z, 0.7, heightAt(x, z), false)
    else if (el === 'earth') this.f.earth.grit(x, y, z, 8, 3, 2)
    else this.f.air.ripple(x, y, z, 'gust', 0.6)
  }

  // ---------------- the moves ----------------

  /** A jab (power 0) or an Element Shot (power > 0: bigger, harder, slower). */
  jab(c: KitUnit, el: ElementId, yaw: number, power = 0): void {
    this.count(power > 0 ? 'shot' : 'jab')
    const r = jabRadius(el, power)
    const obj = this.jabLook(el, r)
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    // (a rock grown by the duel look leaves from that much further out, clear of the body)
    const out = 0.7 + (r - KIT.jab[el].radius * (1 + power * 1.3))
    const x = c.x + fx * out
    const z = c.z + fz * out
    const y = heightAt(c.x, c.z) + c.mv.y + HAND_Y
    obj.position.set(x, y, z)
    obj.rotation.set(0, yaw, 0)
    this.scene.add(obj)
    this.jabs.push({ el, c, obj, x, y, z, lift: Math.min(c.mv.y, 3) + HAND_Y, dx: fx, dz: fz, went: 0, power })
    const cast = ELEMENT_SFX[el].neutral.cast
    this.f.audio.elementCues(cast, 0.5 + power * 0.7)
  }

  private jabLook(el: ElementId, r: number): THREE.Object3D {
    if (el === 'fire') {
      const g = new THREE.Group()
      g.add(new THREE.Mesh(this.jabGeo, this.fireJabMat))
      const shell = new THREE.Mesh(this.jabGeo, this.fireJabShell)
      shell.scale.setScalar(1.45)
      g.add(shell)
      g.scale.setScalar(r)
      return g
    }
    if (el === 'water') return this.f.water.shotLook('neutral', r)
    if (el === 'earth') {
      const m = new THREE.Mesh(this.rockGeo, this.rockMat)
      m.scale.setScalar(r)
      m.castShadow = true
      m.userData.construct = 'rock-shot'
      return m
    }
    return airShotLook(false, r)
  }

  private dropJab(j: Jab): void {
    this.scene.remove(j.obj)
    j.obj.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      // shared shapes stay; per-shot ones (water, air) are freed
      if (m.geometry !== this.jabGeo && m.geometry !== this.rockGeo) m.geometry.dispose()
      const mat = m.material as THREE.Material
      if (j.el === 'air' && mat) mat.dispose()
    })
  }

  private stepJabs(dt: number): void {
    for (let i = this.jabs.length - 1; i >= 0; i--) {
      const j = this.jabs[i]
      const J = KIT.jab[j.el]
      const k = 1 + j.power
      const sp = J.speed * (1 - j.power * 0.25)
      const step = sp * dt
      const ax = j.x
      const az = j.z
      j.x += j.dx * step
      j.z += j.dz * step
      j.went += step
      // shots follow the lie of the land at the height they left the hand
      j.y = heightAt(j.x, j.z) + j.lift
      j.obj.position.set(j.x, j.y, j.z)
      j.obj.rotation.x += dt * 9
      const near = !this.host.far(j.x, j.z)
      if (near) this.trail(j)
      let struck: KitUnit | null = null
      const r = jabRadius(j.el, j.power)
      for (const o of this.host.units()) {
        if (!o.alive || !this.host.foe(o.faction, j.c.faction)) continue
        const feet = heightAt(o.x, o.z) + o.mv.y
        if (j.y < feet - r - 0.2 || j.y > feet + 2.1 + r) continue
        if (sweptHit(ax, az, j.x, j.z, o.x, o.z, r + o.radius)) {
          struck = o
          break
        }
      }
      if (struck || j.went >= J.range * (1 + j.power * 0.3)) {
        if (struck) {
          // the shot: up to ~3.4x the jab's damage at full charge, and a longer stun
          this.hit(struck, j.c, J.damage * (1 + j.power * 2.4), {
            knock: J.knock * (1 + j.power * 0.8), stun: J.stun * (1 + j.power), slow: J.slow, burn: J.burn * k, from: { x: ax, z: az },
          })
          // blocked: it glances off the guard, no burst, no splash
          if (this.host.glance?.(j.obj, j.el, j.x, j.y, j.z, j.dx * sp, j.dz * sp, struck, () => this.dropJab(j))) {
            this.jabs.splice(i, 1)
            continue
          }
        }
        if (j.power > 0.5) this.splashAround(j, struck)
        if (near) this.burst(j.el, j.x, j.y, j.z, 0.6 + j.power)
        // the Element Shot (not the jab) lands with its element's blast, bigger the longer it was charged
        if (near && j.power > 0) blast(j.el, j.x, j.y, j.z, 0.55 + j.power * 1.2)
        this.dropJab(j)
        this.jabs.splice(i, 1)
      }
    }
  }

  /** A strongly charged shot also hurts those round where it bursts. */
  private splashAround(j: Jab, struck: KitUnit | null): void {
    const R = 1.6 + j.power * 1.6
    for (const o of this.foes(j.c)) {
      if (o === struck) continue
      const d = Math.hypot(o.x - j.x, o.z - j.z)
      if (d > R + o.radius) continue
      this.hit(o, j.c, KIT.jab[j.el].damage * j.power * (1 - d / (R + o.radius)), { knock: 6, from: { x: j.x, z: j.z } })
    }
  }

  private trail(j: Jab): void {
    const f = this.f
    if (j.el === 'fire') f.fx.flame(j.x + rnd(0.1), j.y + rnd(0.1), j.z + rnd(0.1), -j.dx * 2, 0.4, -j.dz * 2, 0.18, 7 + j.power * 8)
    else if (j.el === 'water') {
      if (Math.random() < 0.6) f.fx.droplet(j.x, j.y, j.z, -j.dx * 2 + rnd(1), 0.5, -j.dz * 2 + rnd(1), heightAt(j.x, j.z))
    } else if (j.el === 'earth') {
      if (Math.random() < 0.3) f.fx.grit(j.x, j.y, j.z, rnd(1), 0.5, rnd(1), heightAt(j.x, j.z))
    } else f.air.pocket(j.x, j.y, j.z, 0.6 + j.power, 0.8)
  }

  private burst(el: ElementId, x: number, y: number, z: number, k: number): void {
    const f = this.f
    const g = heightAt(x, z)
    if (el === 'fire') {
      f.fire.flash(x, y, z, 0.8 * k)
      for (let i = 0; i < 10 * k; i++) f.fx.flame(x, y, z, rnd(4), rnd(3) + 1, rnd(4), 0.3, 9 + 6 * k)
      if (k > 1) f.fire.scorchAt(x, z, 0.8 * k)
    } else if (el === 'water') {
      f.water.splash(x, y, z, 0.6 * k, g, false)
      if (k > 1) f.water.wetAt(x, z, 1.2 * k)
    } else if (el === 'earth') {
      f.earth.chunksAt(x, y, z, Math.round(3 * k), 0.4, 4, 3)
      f.earth.puff(x, y, z, 0, 0.5, 0, k)
    } else {
      f.air.ripple(x, y, z, 'blast', 0.5 * k)
      for (let i = 0; i < 6 * k; i++) f.air.leaf(x, y, z, rnd(5), rnd(3) + 1, rnd(5))
    }
    this.f.audio.elementCues(ELEMENT_SFX[el].neutral.land ?? [], 0.4 + 0.5 * k, { x, y, z })
  }

  /** Bending Wall: up for its element's time in front of the caster (Air: round them). */
  wall(c: KitUnit, el: ElementId, yaw: number): void {
    this.count('wall')
    for (const w of this.walls) if (w.c.id === c.id) this.dropWall(w, true)
    this.walls = this.walls.filter((w) => w.c.id !== c.id)
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    // a free shape from the element's pool (none free: the wall still works, unseen)
    // (fire: no shape in other modes, only flames; in duel modes a standing curtain of flame, construct-look.ts)
    const curtains = el === 'fire' && constructOn() && this.bigShapes ? this.shapes.curtains.map((k) => k.mesh) : null
    const list = el === 'earth' ? this.shapes.earthWall : el === 'water' ? this.shapes.waterWall : el === 'air' ? this.shapes.airShield : curtains
    const obj = list?.find((o) => !o.visible) ?? null
    if (obj) obj.visible = true
    const ahead = wallAhead()
    if (el === 'earth' && obj) {
      // the pooled wall is sized where it is placed: taller and wider in a one-on-one (construct-look.ts)
      obj.scale.set(1.4 * wide('wall'), 1.45 * tall('wall'), 1.4 * wide('wall'))
      obj.position.set(c.x + fx * ahead, heightAt(c.x, c.z) - this.wallBury(), c.z + fz * ahead)
      obj.rotation.y = yaw
    }
    // a one-on-one's Wind Shield: a whirling wall of dust round the caster as well (construct-look.ts)
    const whirl = el === 'air' && constructOn() && this.bigShapes ? this.shapes.whirls.find((o) => !o.visible) ?? null : null
    if (whirl) whirl.visible = true
    const cur = curtains && obj ? this.shapes.curtains.find((k) => k.mesh === obj) : undefined
    this.walls.push({ el, c, fx, fz, t: 0, life: KIT.wall.life[el], obj, touched: new Map(), whirl, cur })
    const x = c.x + fx * ahead
    const z = c.z + fz * ahead
    const g = heightAt(x, z)
    blast(el, x, g + 1, z, el === 'air' ? 0.7 : 0.9)
    if (el === 'earth') {
      // a one-on-one: one long crack the whole wall's length along its foot (not a 2.5 m one under a 6 m wall)
      if (constructOn()) this.f.earth.crack(x, z, 2.2, yaw + Math.PI / 2, wallHalf() * 2 * 1.1)
      else this.f.earth.crack(x, z, 2.5, yaw + Math.PI / 2)
      if (constructOn()) {
        // the same 14 puffs, laid along the wide wall's five blocks instead of all at its middle
        const span = wallHalf() * 2
        for (let i = 0; i < 5; i++) {
          const u = (i + 0.5) / 5 - 0.5
          this.f.earth.dustBurst(x + fz * u * span, z - fx * u * span, i === 2 ? 2 : 3, 1.3)
        }
      } else this.f.earth.dustBurst(x, z, 14, 3)
      this.host.shake(x, z, 0.35)
      this.f.audio.elementCues(ELEMENT_SFX.earth.back.cast, 0.9)
    } else if (el === 'water') {
      this.f.water.splash(x, g + 0.5, z, 1.2, g, true)
      this.f.audio.elementCues(ELEMENT_SFX.water.back.cast, 0.9)
    } else if (el === 'fire') {
      this.f.fire.flash(x, g + 1, z, 1.2)
      // a one-on-one: the wall burns a scar along its foot (and more as it moves: stepWalls)
      if (constructOn()) {
        this.f.fire.scorchLine(x, z, 1.6, wallHalf() * 2, yaw + Math.PI / 2)
        const w = this.walls[this.walls.length - 1]
        w.scarX = x
        w.scarZ = z
        w.scars = 1
      }
      this.f.audio.elementCues(ELEMENT_SFX.fire.back.cast, 0.9)
    } else {
      this.f.air.burst(c.x, c.z, 5, 8, 10, 8)
      this.f.audio.elementCues(ELEMENT_SFX.air.back.cast, 0.9)
    }
  }

  /** A wall goes. `broken`: it ended in the fight (not a clear), so in a one-on-one a Stone Wall breaks. */
  private dropWall(w: Wall, broken = false): void {
    if (w.whirl) w.whirl.visible = false
    // a one-on-one: the Wind Shield leaves a scoured ring where it stood (its true 2.4 m) with clods blown out of it
    if (broken && w.el === 'air' && w.c.alive) this.f.air.scourRing(w.c.x, w.c.z, KIT.wall.airR)
    if (broken && w.el === 'water' && w.obj?.visible && remainsLife('crystal') > 0) this.freezeWall(w.obj)
    if (broken && w.el === 'earth' && w.obj?.visible && remainsLife('rubble') > 0) {
      // (a wall that ended on its own has crumbled down already and thrown its rubble: `stepWalls`)
      if (!w.crumbled) this.breakWall(w.obj, true)
      this.wallStumps(w.obj)
    }
    if (w.obj) w.obj.visible = false
  }

  /**
   * A one-on-one (remains.ts): the Stone Wall does not sink back whole. Its top breaks off as flying rubble in a
   * burst of dust and its five blocks stay as low stumps (0.4-0.7 m: fighters run over them) for a minute.
   */
  private breakWall(obj: THREE.Object3D, fx: boolean): void {
    if (!fx) return
    const E = this.f.earth
    obj.updateMatrixWorld(true)
    const sc = obj.scale
    for (const b of obj.children) {
      b.getWorldPosition(this.wp)
      const g = heightAt(this.wp.x, this.wp.z)
      // the top of each block breaks off and tumbles down beside it
      E.chunksAt(this.wp.x, g + 1.4 * sc.y, this.wp.z, 2, 0.42, 2.2, 1.5, 0, 0, 2)
      E.dustBurst(this.wp.x, this.wp.z, 3, 1.1, 1.1)
    }
    this.host.shake(obj.position.x, obj.position.z, 0.25)
    this.f.audio.elementCues(ELEMENT_SFX.earth.neutral.land ?? [], 0.8, { x: obj.position.x, y: heightAt(obj.position.x, obj.position.z), z: obj.position.z })
  }

  /**
   * A one-on-one: the Water Wall freezes for a moment as it goes. A line of short crystals rises along its arc,
   * shatters half a second later and leaves low stubs (look only: the cover rule and its time are unchanged).
   */
  private freezeWall(obj: THREE.Object3D): void {
    obj.updateMatrixWorld(true)
    const pts: { x: number; z: number }[] = []
    const n = 8
    for (let i = 0; i < n; i++) {
      // the sheet: radius 3 round (0, -3), from -0.75 to 0.75 radians (kit-run's CylinderGeometry)
      const a = -0.7 + (1.4 * (i + 0.5)) / n
      this.wp.set(Math.sin(a) * 3, 0, Math.cos(a) * 3 - 3).applyMatrix4(obj.matrixWorld)
      pts.push({ x: this.wp.x, z: this.wp.z })
    }
    this.f.water.iceLine(pts, obj.rotation.y)
    const mid = pts[n >> 1]
    this.f.audio.elementCues([{ cue: 'crack', size: 0.8 }], 0.8, { x: mid.x, y: heightAt(mid.x, mid.z), z: mid.z })
  }

  /** The broken wall's five blocks stay as low stumps where they stood. */
  private wallStumps(obj: THREE.Object3D): void {
    obj.updateMatrixWorld(true)
    const yaw = obj.rotation.y
    const sc = obj.scale
    for (const b of obj.children) {
      b.getWorldPosition(this.wp)
      const w = b.scale.x * sc.x * REMAINS.rockAcross
      const d = b.scale.z * sc.z * REMAINS.rockAcross
      this.f.earth.stump(this.wp.x, this.wp.z, w * 0.9, d * 0.85, within(REMAINS.rubble.stump, Math.random()), yaw + (Math.random() - 0.5) * 0.3)
    }
  }

  /** How far under the ground the Stone Wall starts and ends: all of its height, so it never pops in or out. */
  private wallBury(): number {
    return constructOn() ? 2.5 * tall('wall') : WALL_BURY
  }

  private stepWalls(dt: number): void {
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i]
      w.t += dt
      const c = w.c
      if (!c.alive || w.t >= w.life) {
        this.dropWall(w, true)
        this.walls.splice(i, 1)
        continue
      }
      // a fire or water wall turns with you, an earth wall stays where it rose
      const ahead = wallAhead()
      const x = (w.el === 'earth' ? (w.obj?.position.x ?? c.x) : c.x + w.fx * ahead)
      const z = (w.el === 'earth' ? (w.obj?.position.z ?? c.z) : c.z + w.fz * ahead)
      if (w.el !== 'earth' && w.el !== 'air') {
        w.fx = Math.sin(c.yaw)
        w.fz = Math.cos(c.yaw)
      }
      // a one-on-one's Stone Wall stands whole to the end and then breaks (`breakWall`) instead of sinking
      // (over its last WALL_CRUMBLE s it crumbles down to stump height, throwing its top off as rubble and dust)
      const breaks = w.el === 'earth' && remainsLife('rubble') > 0
      let rise = Math.min(1, w.t / 0.25) * Math.min(1, (w.life - w.t) / 0.3)
      if (breaks && w.obj) {
        const u = Math.max(0, Math.min(1, (w.t - (w.life - WALL_CRUMBLE)) / WALL_CRUMBLE))
        if (u > 0 && !w.crumbled) {
          w.crumbled = true
          this.breakWall(w.obj, true)
        }
        rise = Math.min(1, w.t / 0.25) * (1 - u * u * (1 - WALL_STUMP))
      }
      const yaw = Math.atan2(w.fx, w.fz)
      const g = heightAt(c.x, c.z)
      if (w.el === 'earth' && w.obj) {
        const wx = w.obj.position.x
        const wz = w.obj.position.z
        w.obj.position.y = heightAt(wx, wz) - this.wallBury() * (1 - rise)
        w.obj.rotation.y = yaw
        // the wall stays put: once you step out from behind it, it no longer covers you
        if (Math.hypot(c.x - wx, c.z - wz) > wallCoverDist()) w.t = Math.max(w.t, w.life - (breaks ? WALL_CRUMBLE : 0.3))
      } else if (w.el === 'water' && w.obj) {
        const kw = wide('sheet')
        const kh = tall('sheet')
        w.obj.scale.set(kw, kh, kw)
        if (constructOn()) {
          // a one-on-one: the tall sheet stands out in front of its caster and curves back round them
          w.obj.position.set(x, g + c.mv.y - SHEET_H * kh * (1 - rise), z)
          w.obj.rotation.y = yaw
        } else {
          w.obj.position.set(c.x, g + c.mv.y - SHEET_H * (1 - rise), c.z)
          w.obj.rotation.y = yaw + Math.PI
        }
        if (!this.host.far(x, z) && Math.random() < 0.5) this.f.fx.droplet(x + rnd(2 * kw) * w.fz, g + 2.4 * kh, z + rnd(2 * kw) * -w.fx, rnd(0.5), 0.5, rnd(0.5), g)
      } else if (w.el === 'air' && w.obj) {
        if (w.whirl) {
          // its whirling wall: up in 0.2 s, 4 m tall, the shield's own radius (the rule), dust thinning at the top
          const up = Math.min(1, w.t / 0.2) * Math.min(1, (w.life - w.t) / 0.3)
          const H = GUARD_LOOK.height * tall('shield')
          w.whirl.position.set(c.x, g + c.mv.y - 0.15, c.z)
          w.whirl.scale.set(KIT.wall.airR, H * (0.3 + 0.7 * up), KIT.wall.airR)
          w.whirl.rotation.y -= dt * 3.2
          const u = (w.whirl.material as THREE.ShaderMaterial).uniforms
          u.uTime.value = this.time
          u.uLevel.value = 0.62 * up
        }
        w.obj.position.set(c.x, g + c.mv.y + 1, c.z)
        w.obj.scale.setScalar(0.3 + 0.7 * rise)
        w.obj.rotation.y += dt * 4
        if (!this.host.far(c.x, c.z) && Math.random() < 0.6) {
          const a = Math.random() * Math.PI * 2
          const R = KIT.wall.airR
          this.f.air.leaf(c.x + Math.sin(a) * R, g + 0.3 + Math.random() * 2, c.z + Math.cos(a) * R, Math.cos(a) * 5, 1, -Math.sin(a) * 5)
        }
      } else if (w.el === 'fire') {
        const cur = w.cur
        const H = GUARD_LOOK.height * tall('flamewall')
        if (cur) {
          // the duel curtain: stands on the ground in front, turns with the caster, up in 0.15 s
          const gx = heightAt(x, z)
          cur.mesh.position.set(x, gx - 0.05, z)
          cur.mesh.rotation.set(0, yaw, 0)
          cur.mesh.scale.set(wallHalf() * 2 * 1.05, H, 1)
          cur.u.uLevel.value = Math.min(1, w.t / 0.15) * Math.min(1, (w.life - w.t) / 0.3)
          cur.u.uTime.value = this.time
          cur.u.uFlash.value = w.struckT !== undefined ? Math.max(0, 1 - (this.time - w.struckT) / 0.3) : 0
          // and a scar every SCAR_STEP m it is carried
          if (w.scarX !== undefined && w.scarZ !== undefined && (w.scars ?? 0) < SCAR_MOST && Math.hypot(x - w.scarX, z - w.scarZ) >= SCAR_STEP) {
            this.f.fire.scorchLine(x, z, 1.6, wallHalf() * 2, yaw + Math.PI / 2)
            w.scarX = x
            w.scarZ = z
            w.scars = (w.scars ?? 0) + 1
          }
        }
        if (!this.host.far(x, z)) {
          // a wall of fire: flames all along it, every frame (with a curtain, two of them tear off its top)
          for (let k = 0; k < 6; k++) {
            const s = rnd(wallHalf())
            const top = cur && k < 2 ? H * (0.7 + Math.random() * 0.3) : 0.2 + Math.random() * 0.6
            this.f.fx.flame(x + w.fz * s, g + top, z - w.fx * s, rnd(0.4), 2.6 + Math.random() * 2.2, rnd(0.4), 0.5, 16 + Math.random() * 10)
          }
          if (Math.random() < 0.3) this.f.fire.heat(x, g + 1, z, 2.2, cur ? H : 2.5)
        }
      }
      // what touching the wall does to foes
      for (const o of this.foes(c)) {
        const dx = o.x - x
        const dz = o.z - z
        if (w.el === 'air') {
          const d = Math.hypot(o.x - c.x, o.z - c.z)
          if (d < KIT.wall.airR + o.radius && d > 0.01) this.host.push(o, ((o.x - c.x) / d) * KIT.wall.airPush, ((o.z - c.z) / d) * KIT.wall.airPush)
          continue
        }
        if (!wallTouches(dx, dz, w.fx, w.fz, o.radius)) continue
        const last = w.touched.get(o.id) ?? -9
        if (w.el === 'fire' && this.time - last > 0.4) {
          w.touched.set(o.id, this.time)
          this.hit(o, c, KIT.wall.burnDps * 0.4, { burn: 1, knock: 3, from: { x, z }, unblockable: true })
        } else if (w.el === 'water' && this.time - last > 0.5) {
          w.touched.set(o.id, this.time)
          this.hit(o, c, 4, { knock: KIT.wall.push, slow: 1, from: { x: c.x, z: c.z }, unblockable: true })
        } else if (w.el === 'earth') this.host.push(o, w.fx * 6, w.fz * 6)
      }
    }
  }

  /** The control move (Lightning, Ice Prison, Earth Pillar, Updraft). False when there is no target. */
  control(c: KitUnit, el: ElementId, yaw: number, lockAim = false): boolean {
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    const foes = this.foes(c)
    const rel = foes.map((o) => ({ dx: o.x - c.x, dz: o.z - c.z }))
    if (el === 'fire') {
      this.count('lightning')
      const L = KIT.lightning
      // the wind-up: sparks gather round the fingertips
      for (let i = 0; i < 12; i++) {
        const h = heightAt(c.x, c.z) + c.mv.y + HAND_Y
        this.later(i * (L.windup / 12), () => this.f.fx.glint(c.x + fx * 0.5 + rnd(0.4), h + rnd(0.3), c.z + fz * 0.5 + rnd(0.4), 0, 0, 0, 0.15, 6))
      }
      // the player can turn during the wind-up to aim; a bot's bolt goes where it faced when it began
      this.later(L.windup, () => this.f.audio.recording('zap', 0.24, { x: c.x, y: heightAt(c.x, c.z) + c.mv.y + 1.4, z: c.z }))
      this.later(L.windup, () => this.fireBolt(c, lockAim ? fx : Math.sin(c.yaw), lockAim ? fz : Math.cos(c.yaw)))
      return true
    }
    if (el === 'water') {
      const P = KIT.prison
      const i = pickInCone(fx, fz, rel, P.range, P.cone)
      if (i < 0) return false
      this.count('prison')
      const v = foes[i]
      this.hit(v, c, P.damage, { stun: P.stun, slow: 1, unblockable: true, ice: true }) // combat-depth 18
      this.prisons = this.prisons.filter((p) => p.v.id !== v.id)
      this.prisons.push({ c, v, t: 0, life: P.stun * this.host.stunK(v, c) })
      const g = heightAt(v.x, v.z)
      this.f.water.splash(v.x, g + 0.4, v.z, 0.9, g, true)
      blast('water', v.x, g + 1, v.z, 1.1)
      this.f.audio.elementCues(ELEMENT_SFX.water.air.cast, 0.9)
      return true
    }
    if (el === 'earth') {
      const P = KIT.pillar
      const i = pickInCone(fx, fz, rel, P.range, P.cone)
      const v = i >= 0 ? foes[i] : null
      const x = v ? v.x : c.x + fx * P.range * 0.6
      const z = v ? v.z : c.z + fz * P.range * 0.6
      this.count('pillar')
      this.f.earth.crack(x, z, 1.6, yaw)
      this.f.audio.elementCues(ELEMENT_SFX.earth.neutral.cast, 0.8)
      this.later(P.delay, () => {
        this.host.spike(x, z, 1.5)
        this.f.earth.chunksAt(x, heightAt(x, z) + 0.5, z, 6, 0.4, 5, 6)
        blast('earth', x, heightAt(x, z), z, 1.2)
        this.host.shake(x, z, 0.5)
        for (const o of this.foes(c)) {
          if (Math.hypot(o.x - x, o.z - z) > P.radius + o.radius) continue
          this.hit(o, c, P.damage, { launch: P.launch, stun: P.stun, knock: 3, from: { x, z }, unblockable: true })
        }
      })
      return true
    }
    // Updraft: everyone in a wide cone in front is lifted off the ground
    const U = KIT.updraft
    this.count('updraft')
    let any = false
    for (let k = 0; k < foes.length; k++) {
      if (!inCone(fx, fz, rel[k].dx, rel[k].dz, U.range + foes[k].radius, U.cone)) continue
      any = true
      const o = foes[k]
      this.hit(o, c, U.damage, { launch: U.launch, stun: U.stun, knock: 2, from: { x: c.x, z: c.z } })
      this.f.air.spiral(o.x, o.z)
    }
    const ax = c.x + fx * U.range * 0.5
    const az = c.z + fz * U.range * 0.5
    this.f.air.burst(ax, az, 6, 10, 14, 10)
    blast('air', ax, heightAt(ax, az) + 1, az, 1.3)
    // a one-on-one: a dust devil rises in the middle of the fan and drifts on; the fan's true reach (8 m, wide) is
    // scoured in three streaks from the caster's feet out along it
    this.f.air.devil(ax, az, 1.3, fx, fz)
    for (const a of [-0.55, 0, 0.55]) {
      const dx = Math.sin(yaw + a)
      const dz = Math.cos(yaw + a)
      this.f.air.scourStreak(c.x + dx * U.range * 0.55, c.z + dz * U.range * 0.55, U.range * 0.8, yaw + a, 1.1)
    }
    this.f.air.ripple(ax, heightAt(ax, az) + 1, az, 'slam', 0.8)
    this.f.air.wave(ax, az, 0.9)
    this.f.audio.elementCues(ELEMENT_SFX.air.back.cast, 1)
    void any
    return true
  }

  private fireBolt(c: KitUnit, fx: number, fz: number): void {
    if (!c.alive) return
    const L = KIT.lightning
    const foes = this.foes(c)
    const i = pickInCone(fx, fz, foes.map((o) => ({ dx: o.x - c.x, dz: o.z - c.z })), L.range, L.cone)
    let v = i >= 0 ? foes[i] : null
    let h = heightAt(c.x, c.z) + c.mv.y + HAND_Y
    let sx = c.x + fx * 0.5
    let sz = c.z + fz * 0.5
    let damage: number = L.damage
    // combat-depth 21: caught (D7): the bolt starts again from the catcher, at their target
    let from: KitUnit = c
    const back = v ? this.host.redirect?.(v, c) : undefined
    if (v && back) {
      from = v
      h = heightAt(v.x, v.z) + v.mv.y + HAND_Y
      sx = v.x
      sz = v.z
      damage = back.damage
      fx = Math.sin(v.yaw)
      fz = Math.cos(v.yaw)
      v = back.to
    }
    const ex = v ? v.x : from.x + fx * L.range
    const ez = v ? v.z : from.z + fz * L.range
    const eh = v ? heightAt(v.x, v.z) + v.mv.y + 1.2 : heightAt(ex, ez) + 1
    if (v) this.hit(v, from, damage, { stun: L.stun, knock: 8, burn: 0.5, from: { x: from.x, z: from.z } })
    // the bolt: three jagged lines that flicker for a moment
    for (const line of this.shapes.bolts) {
      const pos = line.geometry.getAttribute('position') as THREE.BufferAttribute
      const n = pos.count
      for (let k = 0; k < n; k++) {
        const u = k / (n - 1)
        const j = k === 0 || k === n - 1 ? 0 : 0.45
        pos.setXYZ(k, sx + (ex - sx) * u + rnd(j), h + (eh - h) * u + rnd(j), sz + (ez - sz) * u + rnd(j))
      }
      pos.needsUpdate = true
      line.geometry.computeBoundingSphere()
      line.visible = true
    }
    this.bolt = { t: 0, line: this.shapes.bolts }
    this.f.fire.flash(ex, eh, ez, 2.2, 14)
    blast('fire', ex, eh, ez, 1.3)
    // a one-on-one: the strike scorches the ground under it, forks of burnt grass run out, and fire stands there a moment
    const eg = heightAt(ex, ez)
    if (constructOn() && eh - eg < 2.6) {
      this.f.fire.crater(ex, ez, 1.2)
      for (let k = 0; k < 3; k++) {
        const a = Math.random() * Math.PI * 2
        this.f.fire.scorchLine(ex + Math.sin(a) * 1.5, ez + Math.cos(a) * 1.5, 0.4, 2.6, a)
      }
      this.f.fire.pillar(ex, ez, 1.3)
    }
    this.f.fire.flash(sx, h, sz, 1.2)
    for (let k = 0; k < 14; k++) this.f.fx.spark(ex, eh, ez, rnd(6), Math.random() * 5, rnd(6), heightAt(ex, ez))
    this.host.shake(ex, ez, 0.45)
    this.f.audio.elementCues(ELEMENT_SFX.fire.air.land ?? ELEMENT_SFX.fire.neutral.cast, 1.3)
  }

  /** The utility move (Jet Dash, Healing Water, Stone Armour, Air Scooter). */
  utility(c: KitUnit, el: ElementId, yaw: number): void {
    const b = this.buff(c.id)
    const g = heightAt(c.x, c.z)
    if (el === 'fire') {
      this.count('jet')
      const J = KIT.jet
      b.jet = J.time
      b.jetHit = new Set()
      b.jetX = c.x
      b.jetZ = c.z
      this.host.push(c, Math.sin(yaw) * J.push, Math.cos(yaw) * J.push)
      this.f.fire.flash(c.x, g + 0.5, c.z, 1.2)
      blast('fire', c.x, g + 0.5, c.z, 0.6)
      this.f.audio.elementCues(ELEMENT_SFX.fire.forward.cast, 1)
    } else if (el === 'water') {
      this.count('heal')
      b.heal = KIT.heal.time
      b.healRate = (c.maxHp * KIT.heal.share) / KIT.heal.time
      this.f.water.gather(c.x, g + c.mv.y + 1.2, c.z, 0.4)
      this.f.audio.elementCues(ELEMENT_SFX.water.neutral.cast, 0.6)
      this.f.audio.recording('heal', 0.2, { x: c.x, y: g + 1.2, z: c.z }, 1, 0.1)
    } else if (el === 'earth') {
      this.count('armour')
      b.armour = KIT.armour.time
      this.f.earth.chunksAt(c.x, g + 0.2, c.z, 8, 0.25, 3, 4)
      this.f.earth.dustBurst(c.x, c.z, 10, 2)
      blast('earth', c.x, g, c.z, 0.7)
      this.f.audio.elementCues(ELEMENT_SFX.earth.neutral.cast, 0.7)
    } else {
      this.count('scooter')
      b.scooter = KIT.scooter.time
      this.f.air.burst(c.x, c.z, 4, 6, 6, 6)
      blast('air', c.x, g + 0.5, c.z, 0.6)
      this.f.audio.elementCues(ELEMENT_SFX.air.forward.cast, 0.8)
    }
  }

  private stepBuffs(dt: number): void {
    let scooters = 0
    let armours = 0
    const S = this.shapes
    for (const [id, b] of this.buffs) {
      const c = this.host.units().find((u) => u.id === id)
      if (!c || !c.alive) {
        this.buffs.delete(id)
        continue
      }
      const g = heightAt(c.x, c.z)
      const near = !this.host.far(c.x, c.z)
      if (b.heal > 0) {
        b.heal -= dt
        this.host.heal(c, b.healRate * dt)
        if (near && Math.random() < 0.7) {
          const a = Math.random() * Math.PI * 2
          this.f.fx.glint(c.x + Math.sin(a) * 0.6, g + c.mv.y + 0.3 + Math.random() * 1.6, c.z + Math.cos(a) * 0.6, 0, 1.2, 0, 0.5, 7)
        }
      }
      if (b.armour > 0) {
        b.armour -= dt
        if (armours < POOL && near) this.armourOn(c, armours++)
        if (b.armour <= 0 && near) this.f.earth.chunksAt(c.x, g + 1, c.z, 8, 0.25, 3, 2)
      }
      if (b.scooter > 0) {
        b.scooter -= dt
        if (scooters < POOL && near) {
          const sc = S.scooter[scooters++]
          sc.visible = true
          sc.position.set(c.x, heightAt(c.x, c.z) + c.mv.y + 0.35, c.z)
          sc.rotation.x += dt * 12
        }
        if (near && Math.random() < 0.5) this.f.air.dust(c.x, c.z, rnd(2), rnd(2), 0.7)
      }
      if (b.jet > 0) {
        b.jet -= dt
        if (near) for (let k = 0; k < 3; k++) this.f.fx.flame(c.x + rnd(0.3), g + c.mv.y + 0.3, c.z + rnd(0.3), rnd(1), 0.6, rnd(1), 0.35, 12)
        // a one-on-one: a burnt streak every 1.2 m of the dash, along it
        if (constructOn() && b.jetX !== undefined && b.jetZ !== undefined && c.mv.y < 0.6) {
          const dx = c.x - b.jetX
          const dz = c.z - b.jetZ
          const d = Math.hypot(dx, dz)
          if (d >= 1.2) {
            this.f.fire.scorchLine(b.jetX + dx * 0.5, b.jetZ + dz * 0.5, 0.9, d + 0.4, Math.atan2(dx, dz))
            b.jetX = c.x
            b.jetZ = c.z
          }
        }
        for (const o of this.foes(c)) {
          if (b.jetHit.has(o.id) || Math.hypot(o.x - c.x, o.z - c.z) > KIT.jet.radius + o.radius) continue
          b.jetHit.add(o.id)
          this.hit(o, c, KIT.jet.damage, { burn: KIT.jet.burn, knock: 8, from: { x: c.x, z: c.z } })
        }
      }
      if (b.heal <= 0 && b.armour <= 0 && b.scooter <= 0 && b.jet <= 0) this.buffs.delete(id)
    }
    // the scooter balls under the feet, the armour plates on the bodies (unused ones hidden)
    for (let k = scooters; k < POOL; k++) S.scooter[k].visible = false
    S.armour.count = armours * ARMOUR_PLATES
    S.armour.visible = armours > 0
    if (armours > 0) S.armour.instanceMatrix.needsUpdate = true
  }

  /** Set `k`'s rock plates round a fighter in Stone Armour. */
  private armourOn(c: KitUnit, k: number): void {
    const g = heightAt(c.x, c.z) + c.mv.y
    for (let n = 0; n < ARMOUR_PLATES; n++) {
      const a = (n / ARMOUR_PLATES) * Math.PI * 2 + c.yaw
      const y = 0.5 + (n % 5) * 0.28
      this.m4.makeRotationY(a)
      this.m4.setPosition(c.x + Math.sin(a) * 0.32, g + y, c.z + Math.cos(a) * 0.32)
      this.shapes.armour.setMatrixAt(k * ARMOUR_PLATES + n, this.m4)
    }
  }

  private stepPrisons(dt: number): void {
    const ice = this.shapes.ice
    // the crystals stand taller and wider in a one-on-one (construct-look.ts)
    const kw = wide('crystal')
    const kh = tall('crystal')
    let shown = 0
    for (let i = this.prisons.length - 1; i >= 0; i--) {
      const p = this.prisons[i]
      p.t += dt
      const g = heightAt(p.v.x, p.v.z)
      if (p.t >= p.life || !p.v.alive) {
        this.f.water.shatter(p.v.x, g + 1, p.v.z, 1, g)
        // a one-on-one: the prison breaks down to a ring of low stubs where it stood (remains.ts)
        this.f.water.iceCluster(p.v.x, p.v.z, 5, 0.3, 0.8, 0.7 * kw)
        this.prisons.splice(i, 1)
        continue
      }
      if (shown < POOL) {
        // the prison's frame (it grows up out of the ground in 0.15 s), then each crystal's place in it
        this.m4b.makeScale(kw, kh * Math.min(1, p.t / 0.15), kw).setPosition(p.v.x, g + p.v.mv.y - 0.1, p.v.z)
        for (let n = 0; n < PRISON_ICE; n++) ice.setMatrixAt(shown * PRISON_ICE + n, this.m4.multiplyMatrices(this.m4b, this.iceLocal[n]))
        shown++
      }
    }
    ice.count = shown * PRISON_ICE
    ice.visible = shown > 0
    if (shown > 0) ice.instanceMatrix.needsUpdate = true
  }

  /** The ground pound lands: a burst of the element round (x, z) and a hit on everyone near. */
  pound(c: KitUnit, el: ElementId, x: number, z: number): void {
    this.count('pound')
    const P = KIT.pound
    const g = heightAt(x, z)
    for (const o of this.foes(c)) {
      const d = Math.hypot(o.x - x, o.z - z)
      const dmg = poundDamage(el, Math.max(0, d - o.radius))
      if (dmg <= 0) continue
      this.hit(o, c, dmg, {
        knock: P.knock * P.knockK[el], launch: P.launch * P.launchK[el], stun: P.stun, from: { x, z }, unblockable: true,
        burn: el === 'fire' ? P.burn : 0, slow: el === 'water' ? P.slow : 0,
      })
    }
    const R = P.radius * P.reachK[el]
    this.host.shake(x, z, 0.75)
    blast(el, x, g + 0.5, z, 2.2)
    this.host.pressGrass(x, z, 1)
    const f = this.f
    if (el === 'air') {
      // a one-on-one: the ground scoured out to where the pound really reaches, clods thrown to its rim
      f.air.scourRing(x, z, R)
      f.air.burst(x, z, 12, 16, 20, 16)
      f.air.ripple(x, g + 0.6, z, 'slam', 1.4)
      f.air.wave(x, z, 1.2)
    } else if (el === 'earth') {
      f.earth.crater(x, z, 2.6)
      for (let k = 0; k < 4; k++) f.earth.crack(x, z, 3 + Math.random() * 2, (k / 4) * Math.PI + rnd(0.3))
      f.earth.spikes(x, z, 1.3)
      // a one-on-one: a second ring out near where the pound really reaches, so the standing rock shows the hit
      if (constructOn()) f.earth.spikes(x, z, 1.3, R * 0.8)
      // boulders heave up out of the ground round you
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rnd(0.3)
        const rr = R * (0.45 + Math.random() * 0.3)
        // (a one-on-one: one boulder of each heave stays where it lands, remains.ts)
        f.earth.chunksAt(x + Math.sin(a) * rr, g + 0.2, z + Math.cos(a) * rr, 2, 0.7 + Math.random() * 0.3, 2, 6, 0, 0, 1)
      }
      f.earth.dustBurst(x, z, 26, R)
    } else if (el === 'fire') {
      f.fire.ring(x, z, g, 'ground', R)
      f.fire.flash(x, g + 1, z, 2)
      f.fire.scorchAt(x, z, R * 0.7, true)
      for (let k = 0; k < 30; k++) {
        const a = Math.random() * Math.PI * 2
        f.fx.flame(x, g + 0.4, z, Math.sin(a) * 9, 1 + Math.random() * 2, Math.cos(a) * 9, 0.45, 18)
      }
    } else {
      for (let k = 0; k < 3; k++) f.water.wave(x, z, (k / 3) * Math.PI * 2, 'sweep', R)
      f.water.splash(x, g + 0.4, z, 2, g, false)
      f.water.wetAt(x, z, R)
    }
    this.f.audio.elementCues(ELEMENT_SFX[el].air.land ?? ELEMENT_SFX[el].neutral.cast, 1.4)
  }

  update(dt: number): void {
    this.time += dt
    fireballClock(this.time)
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i]
      if (this.time < p.at) continue
      this.pending.splice(i, 1)
      p.fn()
    }
    this.stepJabs(dt)
    this.stepWalls(dt)
    this.stepBuffs(dt)
    this.stepPrisons(dt)
    if (this.bolt) {
      this.bolt.t += dt
      const on = this.bolt.t < 0.18 && Math.floor(this.bolt.t * 40) % 3 !== 2
      for (const l of this.bolt.line) l.visible = on
      if (this.bolt.t > 0.2) this.bolt = null
    }
  }
}
