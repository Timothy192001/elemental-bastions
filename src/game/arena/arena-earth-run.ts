// Arena Duel's earth moves (m4): draws and runs the Rock Throw and the Slab Shield (rules in arena-earth.ts). Like
// kit-run.ts it never reaches into the game: game.ts hands it the same host and effects the kit uses.
import * as THREE from 'three'
import { rockGeometry, rockMaterial, patchRock } from '../earth-visuals.ts'
import { blast } from '../impact-visuals.ts'
import { ELEMENT_SFX } from '../element-sfx.ts'
import { heightAt } from '../terrain.ts'
import { sweptHit } from '../techniques.ts'
import type { KitFx, KitHost, KitUnit } from '../kit-run.ts'
import { ARENA_EARTH, SLABS, hoverSpot, lobVelocity, makeSlab, rockCount, rockDamage, rockSize, slabBlock, slabRise, type Slab } from './arena-earth.ts'

const rnd = (a: number): number => (Math.random() - 0.5) * 2 * a
const ROCK_SEEDS = [21, 22, 23, 24]
const SLAB_PIECES = 5

type RockState = 'lift' | 'armed' | 'fly'
interface Rock {
  c: KitUnit
  mesh: THREE.Mesh
  state: RockState
  i: number
  n: number
  /** seconds in the lift / until launch */
  t: number
  wait: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  size: number
  level: number
  hit: Set<number>
  /** where the rock hovers (x, z) and the ground it rose from */
  hx: number
  hz: number
  trailT: number
}
interface Made { rocks: number; throws: number; slabs: number; blocked: number; broken: number; rockHits: number; landed: number }
interface SlabLook { slab: Slab; group: THREE.Group; shudder: number; blocks: THREE.Mesh[] }

export class ArenaEarth {
  private rocks: Rock[] = []
  private looks: SlabLook[] = []
  private readonly geos = ROCK_SEEDS.map((s) => rockGeometry(1, s))
  private readonly mat: THREE.MeshStandardMaterial
  private free: THREE.Mesh[] = []
  private freeGroups: THREE.Group[] = []
  private made: Made = { rocks: 0, throws: 0, slabs: 0, blocked: 0, broken: 0, rockHits: 0, landed: 0 }

  constructor(private readonly scene: THREE.Scene, private readonly host: KitHost, private readonly f: KitFx) {
    // dark, rough stone: the scanned rock, darkened
    this.mat = rockMaterial().clone()
    patchRock(this.mat)
    this.mat.color.multiplyScalar(0.55)
  }

  // ---------------- Rock Throw ----------------

  private takeMesh(): THREE.Mesh {
    let m = this.free.pop()
    if (!m) {
      m = new THREE.Mesh(this.geos[this.made.rocks++ % this.geos.length], this.mat)
      m.castShadow = true
    }
    m.visible = true
    this.scene.add(m)
    return m
  }

  private giveMesh(m: THREE.Mesh): void {
    m.removeFromParent()
    m.visible = false
    this.free.push(m)
  }

  private heldOf(c: KitUnit): Rock[] {
    return this.rocks.filter((r) => r.c.id === c.id && r.state === 'lift')
  }

  /** The button is held: pull rocks up out of the ground in front of the caster (more of them, bigger, the longer it is held). */
  hold(c: KitUnit, level: number, yaw: number, dt: number): void {
    const R = ARENA_EARTH.rock
    const held = this.heldOf(c)
    const want = Math.min(R.max - (this.rocks.length - held.length), rockCount(level))
    while (held.length < want) {
      const r = this.pull(c, held.length, want, level)
      held.push(r)
    }
    held.forEach((r, i) => {
      r.n = want
      r.i = i
      r.level = level
      r.size = rockSize(level)
      const spot = hoverSpot(c.x, c.z, yaw, i, want)
      r.hx += (spot.x - r.hx) * Math.min(1, dt * 12)
      r.hz += (spot.z - r.hz) * Math.min(1, dt * 12)
      r.t += dt
      const u = Math.min(1, r.t / R.lift)
      const g = heightAt(r.hx, r.hz)
      const bob = Math.sin(r.t * 5 + i * 2) * 0.06
      r.x = r.hx
      r.z = r.hz
      r.y = g - r.size * 0.8 + (R.hoverHeight + r.size * 0.8) * u * (2 - u) + bob
      r.mesh.position.set(r.x, r.y, r.z)
      r.mesh.scale.setScalar(r.size)
      r.mesh.rotation.x += dt * 1.6
      r.mesh.rotation.y += dt * 1.1
      // loose grit falls from a lifted rock
      if (u < 1 || Math.random() < dt * 8) if (!this.host.far(r.x, r.z)) this.f.earth.grit(r.x, r.y - r.size * 0.4, r.z, 1, 1.5, 0.5)
    })
  }

  private pull(c: KitUnit, i: number, n: number, level: number): Rock {
    const spot = hoverSpot(c.x, c.z, c.yaw, i, n)
    const g = heightAt(spot.x, spot.z)
    const mesh = this.takeMesh()
    const size = rockSize(level)
    mesh.position.set(spot.x, g - size, spot.z)
    mesh.scale.setScalar(size)
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
    const r: Rock = { c, mesh, state: 'lift', i, n, t: 0, wait: 0, x: spot.x, y: g, z: spot.z, vx: 0, vy: 0, vz: 0, size, level, hit: new Set(), hx: spot.x, hz: spot.z, trailT: 0 }
    this.rocks.push(r)
    // the ground tears open where the rock comes up
    this.f.earth.crack(spot.x, spot.z, 0.9 + size * 1.1, Math.random() * 6)
    this.f.earth.dustBurst(spot.x, spot.z, 4, 1.8, 0.7)
    this.f.earth.chunksAt(spot.x, g + 0.2, spot.z, 5, 0.22, 2.2, 4.5)
    this.f.audio.elementCues(ELEMENT_SFX.earth.neutral.cast ?? [], 0.7, { x: spot.x, y: g, z: spot.z })
    return r
  }

  /** Let go: every held rock is thrown at the rival (a short gap between them). A tap with nothing held still throws one. */
  release(c: KitUnit, level: number, yaw: number): void {
    this.hold(c, level, yaw, 0.001)
    const held = this.heldOf(c)
    this.made.throws++
    held.forEach((r, i) => {
      r.state = 'armed'
      r.i = i
      r.n = held.length
      r.level = level
      // a rock that has barely left the ground finishes rising first
      const lifted = Math.min(1, r.t / ARENA_EARTH.rock.lift)
      r.wait = i * ARENA_EARTH.rock.gap + Math.max(0, 0.55 - lifted) * ARENA_EARTH.rock.lift
    })
  }

  hasHeld(c: KitUnit): boolean {
    return this.heldOf(c).length > 0
  }

  /** The caster lost control (stunned, killed): drop what is held. */
  cancel(c: KitUnit): void {
    for (const r of this.heldOf(c)) {
      this.crumble(r.x, r.y, r.z, r.size)
      this.dropRock(r)
    }
  }

  /** nearest foe to the aim, within a wide cone; null when none */
  private aimAt(c: KitUnit, x: number, z: number): KitUnit | null {
    const yaw = Math.atan2(Math.sin(c.yaw), Math.cos(c.yaw))
    let best: KitUnit | null = null
    let bestScore = 1e9
    for (const o of this.host.units()) {
      if (!o.alive || !this.host.foe(o.faction, c.faction)) continue
      const d = Math.hypot(o.x - x, o.z - z)
      let a = Math.atan2(o.x - x, o.z - z) - yaw
      a = Math.atan2(Math.sin(a), Math.cos(a))
      if (Math.abs(a) > 1.4) continue
      const score = d + Math.abs(a) * 8
      if (score < bestScore) {
        bestScore = score
        best = o
      }
    }
    return best
  }

  private launch(r: Rock): void {
    const R = ARENA_EARTH.rock
    const c = r.c
    const foe = this.aimAt(c, r.x, r.z)
    let tx: number
    let ty: number
    let tz: number
    if (foe) {
      tx = foe.x
      tz = foe.z
      ty = heightAt(foe.x, foe.z) + foe.mv.y + 1.0
    } else {
      tx = r.x + Math.sin(c.yaw) * 16
      tz = r.z + Math.cos(c.yaw) * 16
      ty = heightAt(tx, tz) + 0.6
    }
    // a spread across the target for several rocks (the middle one is aimed true)
    const side = (r.i - (r.n - 1) / 2) * 0.9
    const dx0 = tx - r.x
    const dz0 = tz - r.z
    const dl = Math.hypot(dx0, dz0) || 1
    const dx = dx0 + (dz0 / dl) * side
    const dz = dz0 - (dx0 / dl) * side
    const v = lobVelocity(dx, ty - r.y, dz, R.speed, R.gravity)
    r.vx = v.vx
    r.vy = v.vy
    r.vz = v.vz
    r.state = 'fly'
    r.hit.clear()
    const g = heightAt(r.x, r.z)
    this.f.earth.dustBurst(r.x, r.z, 3, 1.6, 0.7)
    this.f.earth.chunksAt(r.x, r.y, r.z, 3, 0.18, 3, 3, Math.sin(c.yaw), Math.cos(c.yaw))
    this.f.audio.elementCues([{ cue: 'thump', size: 0.5 }], 0.8, { x: r.x, y: g, z: r.z })
  }

  private dropRock(r: Rock): void {
    this.giveMesh(r.mesh)
    const i = this.rocks.indexOf(r)
    if (i >= 0) this.rocks.splice(i, 1)
  }

  private crumble(x: number, y: number, z: number, size: number): void {
    this.f.earth.chunksAt(x, y, z, 6, 0.2 + size * 0.2, 3, 3)
    this.f.earth.grit(x, y, z, 6, 3, 2)
  }

  private stepRocks(dt: number): void {
    const R = ARENA_EARTH.rock
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i]
      if (!r.c.alive && r.state !== 'fly') {
        this.crumble(r.x, r.y, r.z, r.size)
        this.dropRock(r)
        continue
      }
      if (r.state === 'lift') {
        // a held rock the player never lets go of falls after a while
        if (r.t > R.holdMax) {
          this.crumble(r.x, r.y, r.z, r.size)
          this.dropRock(r)
        }
        continue
      }
      if (r.state === 'armed') {
        r.wait -= dt
        // keep hovering in front of the caster until its turn
        r.mesh.rotation.x += dt * 3
        if (r.wait <= 0) this.launch(r)
        continue
      }
      // ---- in flight: a heavy lob ----
      const ax = r.x
      const az = r.z
      r.vy -= R.gravity * dt
      r.x += r.vx * dt
      r.y += r.vy * dt
      r.z += r.vz * dt
      r.mesh.position.set(r.x, r.y, r.z)
      r.mesh.rotation.x += dt * 5
      r.mesh.rotation.z += dt * 3
      const near = !this.host.far(r.x, r.z)
      r.trailT -= dt
      if (near && r.trailT <= 0) {
        r.trailT = 0.04
        this.f.earth.puff(r.x, r.y, r.z, rnd(0.4), 0.3, rnd(0.4), 0.7)
        if (Math.random() < 0.5) this.f.earth.grit(r.x, r.y, r.z, 1, 2, 1)
      }
      const dmg = rockDamage(r.level)
      const stop = slabBlock(ax, az, r.x, r.z, R.radius * r.size, r.c.faction, dmg)
      if (stop) {
        this.burst(r, stop.x, r.y, stop.z, false)
        this.dropRock(r)
        continue
      }
      let struck: KitUnit | null = null
      const rad = R.radius * (0.6 + r.size * 0.5)
      for (const o of this.host.units()) {
        if (!o.alive || !this.host.foe(o.faction, r.c.faction) || r.hit.has(o.id)) continue
        const feet = heightAt(o.x, o.z) + o.mv.y
        if (r.y < feet - rad - 0.2 || r.y > feet + 2.2 + rad) continue
        if (sweptHit(ax, az, r.x, r.z, o.x, o.z, rad + o.radius)) {
          struck = o
          break
        }
      }
      const g = heightAt(r.x, r.z)
      if (struck) {
        r.hit.add(struck.id)
        this.made.rockHits++
        this.host.hit(struck, r.c, dmg, { knock: R.knock, stun: R.stun, from: { x: ax, z: az } })
        this.burst(r, r.x, r.y, r.z, true, struck)
        this.dropRock(r)
      } else if (r.y <= g + 0.25 || Math.hypot(r.x, r.z) > 190) {
        this.made.landed++
        this.burst(r, r.x, Math.max(r.y, g + 0.25), r.z, true)
        this.dropRock(r)
      }
    }
  }

  /** The rock bursts where it struck or landed: dust, flung stone, a shake, and a splash round it. */
  private burst(r: Rock, x: number, y: number, z: number, splash: boolean, struck: KitUnit | null = null): void {
    const R = ARENA_EARTH.rock
    const g = heightAt(x, z)
    if (!this.host.far(x, z)) {
      blast('earth', x, g + 0.3, z, 0.4 + r.size * 0.6, 0.5)
      this.f.earth.dustBurst(x, z, 7, 2.6, 0.8)
      this.f.earth.chunksAt(x, y, z, 9, 0.26 + r.size * 0.2, 4.5, 5)
      this.f.earth.grit(x, y, z, 10, 5, 3)
      if (splash && !struck) this.f.earth.crater(x, z, 1.6 + r.size)
    }
    this.host.shake(x, z, 0.28 + r.level * 0.3)
    this.f.audio.elementCues(ELEMENT_SFX.earth.neutral.land ?? [], 0.7 + r.size * 0.5, { x, y: g, z })
    if (!splash) return
    for (const o of this.host.units()) {
      if (!o.alive || o === struck || !this.host.foe(o.faction, r.c.faction) || r.hit.has(o.id)) continue
      if (Math.hypot(o.x - x, o.z - z) > R.splash + o.radius) continue
      r.hit.add(o.id)
      this.host.hit(o, r.c, rockDamage(r.level) * R.splashShare, { knock: R.knock * 0.6, stun: R.stun * 0.5, from: { x, z } })
    }
  }

  // ---------------- Slab Shield ----------------

  private takeGroup(): THREE.Group {
    let g = this.freeGroups.pop()
    if (!g) {
      g = new THREE.Group()
      const S = ARENA_EARTH.slab
      for (let i = 0; i < SLAB_PIECES; i++) {
        const mesh = new THREE.Mesh(this.geos[i % this.geos.length], this.mat)
        const w = (S.half * 2) / SLAB_PIECES
        const tall = S.height * (0.86 + ((i * 7) % 3) * 0.07)
        mesh.scale.set(w * 0.78, tall * 0.56, S.thick * 0.72)
        mesh.position.set(-S.half + w * (i + 0.5), tall * 0.5 - 0.1, i % 2 ? 0.08 : -0.08)
        mesh.rotation.set(0, (i % 3) * 0.14 - 0.14, ((i * 5) % 3 - 1) * 0.05)
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.userData.base = mesh.position.clone()
        g.add(mesh)
      }
    }
    g.visible = true
    this.scene.add(g)
    return g
  }

  /** Raise a rough stone slab in front of the caster, facing `yaw`: it stops shots from the other team. */
  slab(c: KitUnit, yaw: number): void {
    const S = ARENA_EARTH.slab
    // locked on to the rival: the slab stands square between you and them whichever way the camera looks
    const foe = this.aimAt(c, c.x, c.z)
    if (foe) yaw = Math.atan2(foe.x - c.x, foe.z - c.z)
    // one slab each: raising another lets the old one crumble
    for (const l of this.looks) if (l.slab.team === c.faction && !l.slab.broken) l.slab.t = Math.max(l.slab.t, l.slab.life - 0.4)
    const x = c.x + Math.sin(yaw) * S.ahead
    const z = c.z + Math.cos(yaw) * S.ahead
    const slab = makeSlab(x, z, yaw, c.faction)
    SLABS.push(slab)
    const group = this.takeGroup()
    group.rotation.y = yaw
    group.position.set(x, heightAt(x, z) - S.height, z)
    this.looks.push({ slab, group, shudder: 0, blocks: group.children as THREE.Mesh[] })
    this.made.slabs++
    const g = heightAt(x, z)
    this.f.earth.crack(x, z, 4, yaw + Math.PI / 2)
    this.f.earth.crack(x, z, 3, yaw + Math.PI / 2 + 0.3)
    this.f.earth.dustBurst(x, z, 9, 3.2, 0.9)
    this.f.earth.chunksAt(x, g + 0.3, z, 10, 0.3, 4, 6)
    blast('earth', x, g + 0.5, z, 0.6, 0.5)
    this.host.shake(x, z, 0.4)
    this.f.audio.elementCues(ELEMENT_SFX.earth.back.cast ?? [], 1, { x, y: g, z })
  }

  private stepSlabs(dt: number): void {
    const S = ARENA_EARTH.slab
    for (let i = this.looks.length - 1; i >= 0; i--) {
      const l = this.looks[i]
      const s = l.slab
      s.t += dt
      const g = heightAt(s.x, s.z)
      // a hit since last frame: it shudders and spits rock
      const seen = (l.group.userData.seen as number | undefined) ?? 0
      if (s.struck > seen) {
        l.group.userData.seen = s.struck
        l.shudder = S.shudder
        this.made.blocked++
        const y = g + 1.2
        if (!this.host.far(s.hitX, s.hitZ)) {
          this.f.earth.chunksAt(s.hitX, y, s.hitZ, 5, 0.22, 4, 4, Math.sin(s.yaw), Math.cos(s.yaw))
          this.f.earth.grit(s.hitX, y, s.hitZ, 8, 5, 2)
          this.f.earth.dustBurst(s.hitX, s.hitZ, 3, 1.6, 0.7)
        }
        this.host.shake(s.hitX, s.hitZ, 0.25)
        this.f.audio.elementCues([{ cue: 'thump', size: 0.7 }, { cue: 'crumble', size: 0.6 }], 0.9, { x: s.hitX, y: g, z: s.hitZ })
        // the hit leaves a visible dent: the nearest piece sinks a little
        let near: THREE.Mesh | null = null
        let nd = 1e9
        for (const b of l.blocks) {
          const w = new THREE.Vector3()
          b.getWorldPosition(w)
          const d = Math.hypot(w.x - s.hitX, w.z - s.hitZ)
          if (d < nd) { nd = d; near = b }
        }
        if (near) near.userData.dent = ((near.userData.dent as number | undefined) ?? 0) + 0.18
      }
      l.shudder = Math.max(0, l.shudder - dt)
      const rise = slabRise(s.t, s.life)
      const wob = l.shudder > 0 ? Math.sin(s.t * 90) * 0.06 * (l.shudder / S.shudder) : 0
      l.group.position.set(s.x + Math.cos(s.yaw) * wob, g - S.height * (1 - rise) - 0.02, s.z - Math.sin(s.yaw) * wob)
      l.blocks.forEach((b) => {
        const base = b.userData.base as THREE.Vector3
        b.position.y = base.y - ((b.userData.dent as number | undefined) ?? 0) * Math.min(1, (b.userData.dent as number) ?? 0) * 0.5
      })
      const ended = s.broken || s.t >= s.life
      if (ended) {
        this.made.broken++
        this.shatter(l, s.broken)
        const k = SLABS.indexOf(s)
        if (k >= 0) SLABS.splice(k, 1)
        l.group.removeFromParent()
        l.group.visible = false
        l.group.userData.seen = 0
        l.blocks.forEach((b) => { b.userData.dent = 0 })
        this.freeGroups.push(l.group)
        this.looks.splice(i, 1)
      }
    }
  }

  /** The slab breaks (shot to pieces) or crumbles (time is up): rock falls out along its length. */
  private shatter(l: SlabLook, violent: boolean): void {
    const S = ARENA_EARTH.slab
    const s = l.slab
    const ux = Math.cos(s.yaw)
    const uz = -Math.sin(s.yaw)
    const g = heightAt(s.x, s.z)
    if (this.host.far(s.x, s.z)) return
    for (let k = -2; k <= 2; k++) {
      const x = s.x + ux * k * (S.half * 0.45)
      const z = s.z + uz * k * (S.half * 0.45)
      this.f.earth.chunksAt(x, g + 1 + Math.random(), z, violent ? 7 : 4, 0.34, violent ? 5 : 2.4, violent ? 5 : 2)
      this.f.earth.dustBurst(x, z, violent ? 5 : 3, 2.2, 0.8)
    }
    this.f.earth.grit(s.x, g + 1, s.z, violent ? 20 : 10, 5, 3)
    blast('earth', s.x, g + 0.5, s.z, violent ? 0.8 : 0.5, 0.5)
    this.host.shake(s.x, s.z, violent ? 0.45 : 0.2)
    this.f.audio.elementCues(violent ? [{ cue: 'shatter', size: 0.8 }, { cue: 'crumble', size: 1 }] : [{ cue: 'crumble', size: 1 }], 1, { x: s.x, y: g, z: s.z })
  }

  update(dt: number): void {
    this.stepRocks(dt)
    this.stepSlabs(dt)
  }

  clear(): void {
    for (const r of [...this.rocks]) this.dropRock(r)
    for (const l of this.looks) {
      l.group.removeFromParent()
      l.group.visible = false
      l.group.userData.seen = 0
      l.blocks.forEach((b) => { b.userData.dent = 0 })
      this.freeGroups.push(l.group)
    }
    this.looks.length = 0
    SLABS.length = 0
  }

  info(): { rocks: number; held: number; flying: number; slabs: number; slab: { x: number; z: number; yaw: number; hp: number; struck: number }[]; made: Made } {
    return {
      rocks: this.rocks.length,
      held: this.rocks.filter((r) => r.state !== 'fly').length,
      flying: this.rocks.filter((r) => r.state === 'fly').length,
      slabs: this.looks.length,
      slab: this.looks.map((l) => ({ x: l.slab.x, z: l.slab.z, yaw: l.slab.yaw, hp: l.slab.hp, struck: l.slab.struck })),
      made: { ...this.made },
    }
  }
}
