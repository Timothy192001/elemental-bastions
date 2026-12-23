// Awakening in play (Tim 14 Dec: "more visual and more powerful as well with more moves inside of it and very
// fluid and detailed"). The rules and numbers are in awaken.ts; surge.ts still owns the timer. game.ts says who
// is awakened and calls `begin`, `blow` (an awakened melee hit landed) and `update` every frame.
//
// What shows: a flowing shell of the element round the body (rising flame tongues, a rolling water skin, slow
// grinding rock light, a fast spiral of wind), a turning ring of light on the ground at the feet, the element's
// particles rising off the body, the trail an awakened dash leaves on the ground. What it does: the shock going in,
// the Element Echo round every foe struck, the trail hurting foes who cross it.
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'
import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import type { KitFx, KitHost, KitUnit } from './kit-run.ts'
import { heightAt } from './terrain.ts'
import { blast as elementBlast } from './impact-visuals.ts'
import { ELEMENT_SFX } from './element-sfx.ts'
import { AWAKEN_FX, auraLevel, echoDamage, rgb, shockKnock, trailDrops, trailLevel } from './awaken.ts'

const rnd = (a: number): number => (Math.random() - 0.5) * 2 * a
const UP = new THREE.Vector3(0, 1, 0)
const TILT_N = new THREE.Vector3()
const SPIN_Q = new THREE.Quaternion()
const EL_ID: Record<ElementId, number> = { fire: 0, water: 1, earth: 2, air: 3 }
/** at most this many awakened bodies drawn at once (there are few: the player and some captains) */
const SLOTS = 4

/** One awakened fighter as game.ts sees it this frame. */
export interface AwakeView {
  c: KitUnit
  el: ElementId
  /** seconds of Awakening left */
  left: number
  /** dashing (lays the trail) */
  dashing: boolean
}

interface Slot {
  id: number
  el: ElementId
  t: number
  sinceBlow: number
  carry: number
  lastX: number
  lastZ: number
  emit: number
  shell: THREE.Mesh
  glyph: THREE.Mesh
  shellU: { uTime: { value: number }; uLevel: { value: number }; uEl: { value: number }; uA: { value: THREE.Color }; uB: { value: THREE.Color }; uC: { value: THREE.Color } }
  glyphU: { uTime: { value: number }; uLevel: { value: number }; uA: { value: THREE.Color }; uB: { value: THREE.Color } }
  used: boolean
}

interface Mark {
  x: number
  z: number
  g: number
  el: ElementId
  by: KitUnit
  age: number
  yaw: number
  fxT: number
}

export class AwakenRunner {
  /** true while an echo's hits are going out (game.ts does not echo an echo) */
  echoing = false
  readonly made = { shocks: 0, echoes: 0, echoHits: 0, marks: 0, trailHits: 0 }
  private slots: Slot[] = []
  private byId = new Map<number, Slot>()
  private marks: Mark[] = []
  /** foe id -> time it was last hurt by a trail (once per 0.45 s whatever marks it stands on) */
  private trailHit = new Map<number, number>()
  private echoAt = new Map<number, number>()
  private clock = 0
  private tier: 'low' | 'medium' | 'high' = 'high'
  private markMesh: THREE.InstancedMesh
  private markCol: THREE.InstancedBufferAttribute
  private markA: THREE.InstancedBufferAttribute
  private markU = { uTime: { value: 0 } }
  private dummy = new THREE.Object3D()

  constructor(scene: THREE.Scene, private host: KitHost, private fxs: KitFx) {
    const shellGeo = auraGeometry()
    const glyphGeo = new THREE.PlaneGeometry(1, 1)
    glyphGeo.rotateX(-Math.PI / 2)
    for (let i = 0; i < SLOTS; i++) {
      const shellU = { uTime: { value: 0 }, uLevel: { value: 0 }, uEl: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() } }
      const shell = new THREE.Mesh(shellGeo, shellMaterial(shellU))
      shell.frustumCulled = false
      shell.renderOrder = 7
      shell.visible = false
      const glyphU = { uTime: { value: 0 }, uLevel: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() } }
      const glyph = new THREE.Mesh(glyphGeo, glyphMaterial(glyphU))
      glyph.frustumCulled = false
      glyph.renderOrder = 3
      glyph.visible = false
      scene.add(shell, glyph)
      this.slots.push({ id: -1, el: 'fire', t: 0, sinceBlow: -1, carry: 0, lastX: 0, lastZ: 0, emit: 0, shell, glyph, shellU, glyphU, used: false })
    }
    // the trail's glowing patches: one instanced mesh for all
    const most = AWAKEN_FX.trail.most * SLOTS
    const mg = new THREE.PlaneGeometry(1, 1)
    mg.rotateX(-Math.PI / 2)
    this.markCol = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3)
    this.markA = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2)
    mg.setAttribute('aCol', this.markCol)
    mg.setAttribute('aA', this.markA)
    this.markMesh = new THREE.InstancedMesh(mg, markMaterial(this.markU), most)
    this.markMesh.count = 0
    this.markMesh.frustumCulled = false
    this.markMesh.renderOrder = 2
    scene.add(this.markMesh)
  }

  setTier(q: 'low' | 'medium' | 'high'): void {
    this.tier = q
  }

  /** Going in: the shock rolls out, foes are thrown back, the aura flares. */
  begin(c: KitUnit, el: ElementId): void {
    const g = heightAt(c.x, c.z) + c.mv.y
    this.made.shocks++
    const S = AWAKEN_FX.shock
    for (const o of this.host.units()) {
      if (!o.alive || o === c || !this.host.foe(o.faction, c.faction)) continue
      const dx = o.x - c.x
      const dz = o.z - c.z
      const d = Math.hypot(dx, dz)
      const k = shockKnock(d)
      if (k <= 0) continue
      this.host.hit(o, c, S.damage * (1 - 0.5 * d / S.r), { knock: k, from: { x: c.x, z: c.z }, launch: d < 3 ? 3 : 0, unblockable: true })
    }
    elementBlast(el, c.x, g, c.z, 1.5)
    this.ground(el, c.x, c.z, g, 1.4, c.yaw)
    this.host.shake(c.x, c.z, 0.55)
    this.host.pressGrass(c.x, c.z, 1.4)
    this.fxs.air.ripple(c.x, g + 1.1, c.z, 'blast', 1.2)
    this.fxs.audio.elementCues(ELEMENT_SFX[el].forward.land ?? ELEMENT_SFX[el].forward.cast, 1.2)
    const s = this.slotFor(c.id, el)
    if (s) s.sinceBlow = 0
  }

  /** An awakened melee blow landed on `victim` for `damage`: the Element Echo bursts round it. */
  blow(c: KitUnit, el: ElementId, victim: KitUnit, damage: number): void {
    const E = AWAKEN_FX.echo
    const last = this.echoAt.get(c.id) ?? -9
    const s = this.byId.get(c.id)
    if (s) s.sinceBlow = 0
    if (this.clock - last < E.every) return
    this.echoAt.set(c.id, this.clock)
    this.made.echoes++
    const g = heightAt(victim.x, victim.z) + victim.mv.y
    if (!this.host.far(victim.x, victim.z)) {
      elementBlast(el, victim.x, g + 0.2, victim.z, 0.7, 0.6)
      this.ground(el, victim.x, victim.z, g, 0.6, c.yaw)
    }
    // the foes beside the one struck
    let n = 0
    this.echoing = true
    try {
      for (const o of this.host.units()) {
        if (n >= E.most) break
        if (!o.alive || o === victim || o === c || !this.host.foe(o.faction, c.faction)) continue
        const d = Math.hypot(o.x - victim.x, o.z - victim.z)
        const dmg = echoDamage(damage, d)
        if (dmg <= 0) continue
        const T = AWAKEN_FX.trailHit[el]
        this.host.hit(o, c, dmg, { knock: 8 + T.knock * 0.4, from: { x: victim.x, z: victim.z }, burn: T.burn ? 0.6 : 0, slow: T.slow ? 0.6 : 0 })
        this.made.echoHits++
        n++
      }
    } finally {
      this.echoing = false
    }
  }

  /** Every frame with the awakened bodies (an empty list hides everything once it has faded). */
  update(dt: number, list: readonly AwakeView[]): void {
    this.clock += dt
    this.markU.uTime.value = this.clock
    for (const s of this.slots) s.used = false
    for (const v of list) {
      const s = this.slotFor(v.c.id, v.el)
      if (!s) continue
      s.used = true
      this.stepSlot(s, v, dt)
    }
    for (const s of this.slots) {
      if (s.used || s.id < 0) continue
      // gone: the shell and ring go out at once (a fade would hang round a dead body)
      this.byId.delete(s.id)
      s.id = -1
      s.shell.visible = false
      s.glyph.visible = false
    }
    this.stepMarks(dt)
  }

  private slotFor(id: number, el: ElementId): Slot | null {
    let s = this.byId.get(id)
    if (s) return s
    s = this.slots.find((o) => o.id < 0)
    if (!s) return null
    s.id = id
    s.el = el
    s.t = 0
    s.sinceBlow = -1
    s.carry = 0
    s.lastX = NaN
    s.emit = 0
    const [a, b, c] = AWAKEN_FX.colors[el]
    s.shellU.uA.value.setRGB(...rgb(a))
    s.shellU.uB.value.setRGB(...rgb(b))
    s.shellU.uC.value.setRGB(...rgb(c))
    s.shellU.uEl.value = EL_ID[el]
    s.glyphU.uA.value.setRGB(...rgb(b))
    s.glyphU.uB.value.setRGB(...rgb(c))
    this.byId.set(id, s)
    return s
  }

  private stepSlot(s: Slot, v: AwakeView, dt: number): void {
    const c = v.c
    s.t += dt
    if (s.sinceBlow >= 0) s.sinceBlow += dt
    const k = auraLevel(s.t, v.left, s.sinceBlow)
    const g = heightAt(c.x, c.z)
    const feet = g + c.mv.y
    const A = AWAKEN_FX.aura
    s.shell.visible = true
    s.shell.position.set(c.x, feet, c.z)
    s.shell.rotation.y = c.yaw
    const swell = 1 + 0.06 * Math.sin(s.t * 5.3) + (s.sinceBlow >= 0 && s.sinceBlow < 0.3 ? 0.18 * (1 - s.sinceBlow / 0.3) : 0)
    s.shell.scale.set(A.r * swell, A.h, A.r * swell)
    s.shellU.uTime.value = s.t
    s.shellU.uLevel.value = k
    // the ground ring: only near the ground (fades out as the body rises off it)
    const up = Math.max(0, 1 - c.mv.y / 3)
    s.glyph.visible = up > 0.02
    s.glyph.position.set(c.x, g + 0.07, c.z)
    // laid on the slope (flat, it sank into a hillside and showed as a broken arc)
    const dx = heightAt(c.x + 0.8, c.z) - heightAt(c.x - 0.8, c.z)
    const dz = heightAt(c.x, c.z + 0.8) - heightAt(c.x, c.z - 0.8)
    TILT_N.set(-dx / 1.6, 1, -dz / 1.6).normalize()
    s.glyph.quaternion.setFromUnitVectors(UP, TILT_N).multiply(SPIN_Q.setFromAxisAngle(UP, s.t * 0.9))
    const gr = 2.6 + 0.15 * Math.sin(s.t * 2.1)
    s.glyph.scale.set(gr, 1, gr)
    s.glyphU.uTime.value = s.t
    s.glyphU.uLevel.value = k * up
    // particles off the body
    if (!this.host.far(c.x, c.z)) {
      s.emit += dt * AWAKEN_FX.rate[this.tier] * Math.min(1, k + 0.2)
      while (s.emit >= 1) {
        s.emit -= 1
        this.particle(s.el, c, feet, s.t)
      }
    } else s.emit = 0
    // the dash trail
    if (v.dashing) {
      if (Number.isNaN(s.lastX)) {
        s.lastX = c.x
        s.lastZ = c.z
        s.carry = AWAKEN_FX.trail.spacing // a mark right where the dash starts
      }
      const r = trailDrops(s.lastX, s.lastZ, c.x, c.z, s.carry)
      s.carry = r.carry
      for (const m of r.marks) this.lay(m.x, m.z, s.el, c)
    }
    s.lastX = v.dashing ? c.x : NaN
    s.lastZ = c.z
  }

  /** One of the element's particles off an awakened body. */
  private particle(el: ElementId, c: KitUnit, feet: number, t: number): void {
    const fx = this.fxs.fx
    const a = Math.random() * Math.PI * 2
    const r = 0.35 + Math.random() * 0.35
    const x = c.x + Math.cos(a) * r
    const z = c.z + Math.sin(a) * r
    const h = feet + 0.15 + Math.random() * 1.9
    const g = heightAt(x, z)
    if (el === 'fire') {
      // tongues licking up off the body, sparks spat out
      if (Math.random() < 0.8) fx.flame(x, h, z, Math.cos(a) * 0.4, 1.8 + Math.random() * 1.6, Math.sin(a) * 0.4, 0.45 + Math.random() * 0.3, 16 + Math.random() * 14)
      else fx.spark(x, h, z, Math.cos(a) * 2.5, 2 + Math.random() * 2, Math.sin(a) * 2.5, g)
      if (Math.random() < 0.12) this.fxs.smoke.smoke(x, feet + 2.1, z, rnd(0.3), 0.9, rnd(0.3), 1.4, 18, 0.3)
    } else if (el === 'water') {
      // drops circling up the body in a spiral, mist at the feet, a glint now and then
      const sw = a + Math.PI / 2
      if (Math.random() < 0.65) fx.droplet(x, h, z, Math.cos(sw) * 2.2, 1.4 + Math.random(), Math.sin(sw) * 2.2, g, 3 + Math.random() * 3, 1.2)
      else if (Math.random() < 0.6) this.fxs.smoke.mist(x, feet + 0.15, z, Math.cos(a) * 0.8, 0.1, Math.sin(a) * 0.8, 1.3, 20)
      else fx.glint(x, h, z, 0, 0.6, 0, 0.6, 8)
    } else if (el === 'earth') {
      // grit lifting off the ground round the feet, pebbles floating up and falling back, dust
      if (Math.random() < 0.55) fx.pebble(x + Math.cos(a) * 0.4, feet + 0.1, z + Math.sin(a) * 0.4, g, Math.cos(a) * 0.6, Math.sin(a) * 0.6)
      else if (Math.random() < 0.6) fx.grit(x, feet + 0.2 + Math.random() * 0.6, z, Math.cos(a) * 0.5, 2.6 + Math.random() * 1.5, Math.sin(a) * 0.5, g)
      else this.fxs.earth.puff(x, feet + 0.1, z, Math.cos(a) * 0.6, 0.3, Math.sin(a) * 0.6, 0.7)
    } else {
      // wind winding round the body: leaves and haze carried round and up
      const sw = a + Math.PI / 2 + Math.sin(t) * 0.2
      if (Math.random() < 0.5) fx.leaf(x, h, z, Math.cos(sw) * 4, 1.2 + Math.random(), Math.sin(sw) * 4)
      else fx.haze(x, h, z, Math.cos(sw) * 3, 0.8, Math.sin(sw) * 3)
      if (Math.random() < 0.15) this.fxs.air.dust(x, z, Math.cos(sw) * 3, Math.sin(sw) * 3, 0.6)
    }
  }

  /** The element's mark on the ground (the shock, the echo). */
  private ground(el: ElementId, x: number, z: number, g: number, size: number, yaw: number): void {
    if (this.host.far(x, z)) return
    if (el === 'fire') {
      this.fxs.fire.ring(x, z, g, 'ground', 2.5 * size)
      this.fxs.fire.scorchAt(x, z, 1.6 * size, size > 1)
      this.fxs.fire.flash(x, g + 1, z)
    } else if (el === 'water') {
      this.fxs.water.splash(x, g + 0.3, z, size, g, false)
      this.fxs.water.wetAt(x, z, 2.2 * size)
      if (size > 1) this.fxs.water.wave(x, z, yaw, 'sweep', 3 * size)
    } else if (el === 'earth') {
      this.fxs.earth.crack(x, z, 1.4 * size, yaw)
      this.fxs.earth.dustBurst(x, z, this.fxs.earth.count(Math.round(10 * size)), 1.8 * size)
      this.fxs.earth.chunksAt(x, g + 0.3, z, this.fxs.earth.count(Math.round(5 * size)), 0.3, 5, 4)
      if (size > 1) for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        this.host.spike(x + Math.cos(a) * 2.6, z + Math.sin(a) * 2.6, 0.9)
      }
    } else {
      this.fxs.air.ripple(x, g + 1, z, 'gust', size)
      this.fxs.air.burst(x, z, 7 * size, this.fxs.air.count(8, 'dust'), this.fxs.air.count(6, 'leaves'), 4)
      this.host.pressGrass(x, z, size)
    }
  }

  private lay(x: number, z: number, el: ElementId, by: KitUnit): void {
    const T = AWAKEN_FX.trail
    const mine = this.marks.filter((m) => m.by === by)
    if (mine.length >= T.most) this.marks.splice(this.marks.indexOf(mine[0]), 1)
    const g = heightAt(x, z)
    this.marks.push({ x, z, g, el, by, age: 0, yaw: by.yaw, fxT: 0 })
    this.made.marks++
    if (this.host.far(x, z)) return
    // the element bursting out where the foot pushed off
    if (el === 'earth' && this.made.marks % 2 === 0) this.host.spike(x + rnd(0.4), z + rnd(0.4), 0.55)
    if (el === 'fire') this.fxs.fire.scorchAt(x, z, 1.1)
    if (el === 'water') this.fxs.water.wetAt(x, z, 1.4)
    if (el === 'air') this.host.pressGrass(x, z, 0.8)
  }

  private stepMarks(dt: number): void {
    const T = AWAKEN_FX.trail
    let n = 0
    const col = this.markCol.array as Float32Array
    const al = this.markA.array as Float32Array
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i]
      m.age += dt
      if (m.age >= T.life || !m.by.alive) {
        this.marks.splice(i, 1)
        continue
      }
    }
    const foes = this.marks.length ? this.host.units() : []
    for (const m of this.marks) {
      const k = trailLevel(m.age)
      // hurt foes standing in it (once per foe every 0.45 s, whatever marks they stand on)
      const H = AWAKEN_FX.trailHit[m.el]
      for (const o of foes) {
        if (!o.alive || o === m.by || !this.host.foe(o.faction, m.by.faction)) continue
        const dx = o.x - m.x
        const dz = o.z - m.z
        if (dx * dx + dz * dz > (T.r + o.radius) ** 2 || o.mv.y > 1.6) continue
        if (this.clock - (this.trailHit.get(o.id) ?? -9) < 0.45) continue
        this.trailHit.set(o.id, this.clock)
        this.host.hit(o, m.by, H.damage * Math.max(0.4, k), { knock: H.knock, burn: H.burn, slow: H.slow, launch: H.launch, from: { x: m.x, z: m.z }, unblockable: true })
        this.made.trailHits++
        if (m.el === 'earth' && !this.host.far(m.x, m.z)) this.host.spike(o.x, o.z, 0.8)
      }
      // the mark's own life: flames, mist, dust, swirling leaves
      m.fxT += dt * (this.tier === 'low' ? 3 : this.tier === 'medium' ? 6 : 10) * k
      while (m.fxT >= 1) {
        m.fxT -= 1
        if (this.host.far(m.x, m.z)) continue
        const x = m.x + rnd(0.6)
        const z = m.z + rnd(0.6)
        if (m.el === 'fire') this.fxs.fx.flame(x, m.g + 0.1, z, rnd(0.3), 1.4 + Math.random(), rnd(0.3), 0.5, 14 + Math.random() * 10)
        else if (m.el === 'water') {
          if (Math.random() < 0.5) this.fxs.smoke.mist(x, m.g + 0.1, z, rnd(0.4), 0.15, rnd(0.4), 1.2, 16)
          else this.fxs.fx.glint(x, m.g + 0.15, z, 0, 0.3, 0, 0.5, 7)
        } else if (m.el === 'earth') this.fxs.fx.grit(x, m.g + 0.1, z, rnd(0.5), 1.8 + Math.random(), rnd(0.5), m.g)
        else this.fxs.fx.leaf(x, m.g + 0.2, z, Math.cos(this.clock * 6 + x) * 3, 1.5, Math.sin(this.clock * 6 + z) * 3)
      }
      if (n >= this.markMesh.instanceMatrix.count) continue
      this.dummy.position.set(m.x, m.g + 0.05, m.z)
      this.dummy.rotation.set(0, m.yaw + m.x * 3.1, 0)
      const sz = T.r * 2.3 * (0.8 + 0.2 * Math.min(1, m.age / 0.15))
      this.dummy.scale.set(sz, 1, sz)
      this.dummy.updateMatrix()
      this.markMesh.setMatrixAt(n, this.dummy.matrix)
      const [, b] = AWAKEN_FX.colors[m.el]
      const [r, gg, bb] = rgb(b)
      col[n * 3] = r
      col[n * 3 + 1] = gg
      col[n * 3 + 2] = bb
      al[n * 2] = k
      al[n * 2 + 1] = EL_ID[m.el] + (m.x * 7.3 + m.z * 3.1) % 1 * 0.5
      n++
    }
    this.markMesh.count = n
    if (n) {
      this.markMesh.instanceMatrix.needsUpdate = true
      this.markCol.needsUpdate = true
      this.markA.needsUpdate = true
    }
    if (this.trailHit.size > 64) for (const [id, t] of this.trailHit) if (this.clock - t > 1) this.trailHit.delete(id)
  }

  /** Compile every shader in the menu warm-up. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const s = this.slots[0]
    s.shell.visible = true
    s.glyph.visible = true
    this.markMesh.count = 1
    await renderer.compileAsync(scene, camera)
    s.shell.visible = false
    s.glyph.visible = false
    this.markMesh.count = 0
  }

  clear(): void {
    for (const s of this.slots) {
      s.id = -1
      s.shell.visible = false
      s.glyph.visible = false
    }
    this.byId.clear()
    this.marks.length = 0
    this.markMesh.count = 0
    this.trailHit.clear()
    this.echoAt.clear()
    this.echoing = false
  }

  info(): { auras: number; marks: number; made: AwakenRunner['made'] } {
    return { auras: this.byId.size, marks: this.marks.length, made: { ...this.made } }
  }
}

/** The aura's shell: a body-shaped open tube (wider at the shoulders, closing over the head), unit size. */
function auraGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = []
  const prof = [
    [0.0, 0.85], [0.08, 0.95], [0.3, 0.9], [0.5, 0.95], [0.68, 1.08], [0.8, 1.0], [0.9, 0.7], [0.97, 0.35], [1.0, 0.05],
  ]
  for (const [y, r] of prof) pts.push(new THREE.Vector2(r, y))
  const g = new THREE.LatheGeometry(pts, 32)
  return g
}

const NOISE = /* glsl */ `
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
`

function shellMaterial(u: Record<string, { value: unknown }>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...u, uNoise: noiseUniform() },
    side: THREE.DoubleSide,
    ...OVER_AND_GLOW,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uLevel, uEl;
      uniform vec3 uA, uB, uC;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      ${NOISE}
      ${FLOW_GLSL}
      // fire licks up the body in torn tongues; wind winds round it in bands with hard lines on them
      void flowShell(bool wind) {
        float y = vUv.y, k, a;
        float face = abs(dot(normalize(vN), normalize(vV)));
        float ends = smoothstep(0.0, 0.1, y);
        if (wind) {
          float q = vUv.x - y * 0.8 - uTime * 0.8;
          float band = smoothstep(0.42, 0.78, ebNoise(vec2(q, y * 0.25)).r);
          float line = smoothstep(0.66, 0.96, ebNoise(vec2(q * 2.0 + 0.3, y * 0.4 - uTime * 0.05)).b);
          k = clamp(line + band * 0.4, 0.0, 1.0);
          a = (line * 0.65 + band * 0.38 + (1.0 - face) * (1.0 - face) * 0.3) * ends * (1.0 - smoothstep(0.6, 1.0, y)) * (gl_FrontFacing ? 1.0 : 0.4);
          a = clamp(a * uLevel, 0.0, 1.0);
          gl_FragColor = vec4(ebWind(k) * a, a * 0.75);
          return;
        }
        vec2 warp = ebNoise(vec2(vUv.x, y * 0.4 - uTime * 0.6)).rg - 0.5;
        float n = ebNoise(vec2(vUv.x * 2.0 + warp.x * 0.16, y * 0.5 - uTime * 0.95)).r;
        float n2 = ebNoise(vec2(vUv.x * 4.0 - warp.y * 0.2, y * 1.1 - uTime * 1.6)).g;
        // clear in front of the body, burning along its outline
        float body = 0.42 - y * 0.55 + (n - 0.5) * 1.5 + (n2 - 0.5) * 0.45 - face * 0.3;
        a = clamp(smoothstep(0.08, 0.4, body) * ends * uLevel, 0.0, 1.0);
        gl_FragColor = vec4(ebFire(clamp(body * 0.8 + (n2 - 0.5) * 0.4, 0.0, 1.0)) * a, a * 0.65);
      }
      void main() {
        if (uEl < 0.5 || uEl > 2.5) { flowShell(uEl > 2.5); return; }
        float x = vUv.x * 6.2832;
        float y = vUv.y;
        vec2 cyl = vec2(cos(x), sin(x));
        float n;
        float flow;
        if (uEl < 1.5) {
          // water: a skin of slow rolling waves, bright crests
          float w = sin(vUv.x * 18.8 + y * 9.0 - uTime * 2.2) * 0.5 + 0.5;
          n = fbm(vec2(vUv.x * 7.0 + uTime * 0.25, y * 4.0 - uTime * 0.8));
          flow = smoothstep(0.45, 0.9, n * 0.7 + w * 0.45) * (0.75 + 0.25 * sin(uTime * 3.0 + y * 6.0));
        } else {
          // earth: slow grinding veins of light, like cracks in rock
          n = fbm(vec2(vUv.x * 8.0, y * 5.0 - uTime * 0.35));
          float vein = 1.0 - abs(n * 2.0 - 1.0);
          flow = smoothstep(0.82, 0.98, vein) + 0.25 * smoothstep(0.5, 0.9, n);
        }
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float top = 1.0 - smoothstep(0.55, 1.0, y);
        float bottom = smoothstep(0.0, 0.12, y);
        float a = uLevel * bottom * top * (flow * (0.6 + 1.3 * fres) + fres * 0.45 + 0.05);
        vec3 col = mix(uA, uB, smoothstep(0.1, 0.6, flow));
        col = mix(col, uC, smoothstep(0.7, 1.0, flow) * 0.8);
        gl_FragColor = vec4(col * a * 1.6, 0.0);
      }`,
  })
}

function glyphMaterial(u: Record<string, { value: unknown }>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uLevel;
      uniform vec3 uA, uB;
      varying vec2 vUv;
      float ring(float r, float at, float w) { return smoothstep(w, 0.0, abs(r - at)); }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        // outer double ring, twelve ticks, an inner ring of three arcs turning the other way, a soft glow
        float g = ring(r, 0.9, 0.018) + ring(r, 0.82, 0.01) * 0.7;
        float tick = step(0.82, r) * step(r, 0.9) * smoothstep(0.035, 0.0, abs(fract(a / 6.2832 * 12.0) - 0.5) - 0.44);
        float arcs = ring(r, 0.58, 0.022) * step(0.0, sin(a * 3.0 - uTime * 2.6));
        float dots = ring(r, 0.7, 0.03) * smoothstep(0.08, 0.0, abs(fract(a / 6.2832 * 8.0 + uTime * 0.15) - 0.5));
        float glow = smoothstep(1.0, 0.2, r) * 0.18;
        float pulse = 0.75 + 0.25 * sin(uTime * 4.0 - r * 9.0);
        float k = (g + tick * 0.9 + arcs + dots + glow) * pulse * uLevel * step(r, 1.0);
        vec3 col = mix(uA, uB, clamp(g + arcs * 0.5, 0.0, 1.0));
        gl_FragColor = vec4(col * k, 1.0);
      }`,
  })
}

function markMaterial(u: Record<string, { value: unknown }>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      attribute vec3 aCol;
      attribute vec2 aA;
      varying vec2 vUv;
      varying vec3 vCol;
      varying vec2 vA;
      void main() {
        vUv = uv; vCol = aCol; vA = aA;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vCol;
      varying vec2 vA;
      ${NOISE}
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float el = floor(vA.y);
        float seed = fract(vA.y) * 20.0;
        float n = fbm(p * 2.5 + seed + vec2(0.0, el < 0.5 ? -uTime * 1.2 : uTime * 0.2));
        float body = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.6);
        float hot = smoothstep(0.55, 0.85, n) * body;
        float k = el > 1.5 && el < 2.5 ? smoothstep(0.7, 0.95, 1.0 - abs(n * 2.0 - 1.0)) * body * 1.6 + body * 0.2 : body * 0.55 + hot;
        gl_FragColor = vec4(mix(vCol, vec3(1.0), hot * 0.5) * k * vA.x, 1.0);
      }`,
  })
}
