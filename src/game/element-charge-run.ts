// The Element Charge in play (Tim 14 Dec). The rules are in element-charge.ts, the run itself in move.ts (the
// dodge at a sprint with `charge`). This finds the foes in the way each tick, throws them aside, disarms them,
// and wraps the charger in their element: Earth a boulder shell they burst through (cracks, dust, chunks), Fire a
// comet (a flame shell, a streaming tail, scorch), Water a breaking wave (spray, a wet track), Air a gust (a pale
// pressure shell, dust and leaves swept along).
import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import type { KitFx, KitHost, KitUnit } from './kit-run.ts'
import { heightAt } from './terrain.ts'
import { blast as elementBlast } from './impact-visuals.ts'
import { CHARGE, chargeShove, inPath } from './element-charge.ts'
import { rockGeometry, rockMaterial } from './earth-visuals.ts'

const rnd = (a: number): number => (Math.random() - 0.5) * 2 * a
const SLOTS = 4
const COLORS: Record<ElementId, number> = { fire: 0xff7a24, water: 0x56c8ff, earth: 0xc9a46a, air: 0xe6f2ff }

interface Run {
  c: KitUnit
  el: ElementId
  ux: number
  uz: number
  lastX: number
  lastZ: number
  hit: Set<number>
  t: number
  fxT: number
  slot: number
}

export class ChargeRunner {
  readonly made = { charges: 0, hits: 0, bots: 0 }
  private runs: Run[] = []
  private boulders: THREE.InstancedMesh
  private shells: THREE.Mesh[] = []
  private shellU: { uCol: { value: THREE.Color }; uK: { value: number }; uTime: { value: number } }[] = []
  private used = new Array<boolean>(SLOTS).fill(false)
  private dummy = new THREE.Object3D()
  private clock = 0

  /** `disarm(victim)`: game.ts cancels the swing, combo, heavy or cast the victim was winding up */
  constructor(scene: THREE.Scene, private host: KitHost, private fxs: KitFx, private disarm: (v: KitUnit) => void) {
    this.boulders = new THREE.InstancedMesh(rockGeometry(1, 11), rockMaterial(), SLOTS)
    this.boulders.count = 0
    this.boulders.castShadow = true
    this.boulders.frustumCulled = false
    scene.add(this.boulders)
    const geo = new THREE.SphereGeometry(1, 24, 16)
    for (let i = 0; i < SLOTS; i++) {
      const u = { uCol: { value: new THREE.Color() }, uK: { value: 0 }, uTime: { value: 0 } }
      const m = new THREE.Mesh(geo, shellMaterial(u))
      m.visible = false
      m.frustumCulled = false
      m.renderOrder = 7
      scene.add(m)
      this.shells.push(m)
      this.shellU.push(u)
    }
  }

  /** A charge began (move.ts `slid` with `charging`). */
  start(c: KitUnit, el: ElementId, ux: number, uz: number, bot: boolean): void {
    if (this.runs.some((r) => r.c === c)) return
    const slot = this.used.indexOf(false)
    if (slot >= 0) this.used[slot] = true
    this.runs.push({ c, el, ux, uz, lastX: c.x, lastZ: c.z, hit: new Set(), t: 0, fxT: 0, slot })
    this.made.charges++
    if (bot) this.made.bots++
    if (this.host.far(c.x, c.z)) return
    const g = heightAt(c.x, c.z) + c.mv.y
    const yaw = Math.atan2(ux, uz)
    this.fxs.audio.charge(el, { x: c.x, y: g + 1, z: c.z })
    if (el === 'earth') {
      this.fxs.earth.crack(c.x, c.z, 1.6, yaw)
      this.fxs.earth.dustBurst(c.x, c.z, this.fxs.earth.count(12), 1.8)
      this.host.spike(c.x - ux * 0.9, c.z - uz * 0.9, 0.9)
      this.host.shake(c.x, c.z, 0.25)
    } else if (el === 'fire') {
      this.fxs.fire.flash(c.x, g + 1, c.z)
      this.fxs.fire.scorchAt(c.x, c.z, 1.4)
    } else if (el === 'water') {
      this.fxs.water.wave(c.x + ux * 1.5, c.z + uz * 1.5, yaw, 'sweep', 3)
    } else {
      this.fxs.air.ripple(c.x, g + 1, c.z, 'blast', 0.8)
      this.host.pressGrass(c.x, c.z, 1.2)
    }
  }

  /** Every frame; `charging(c)` says whether that fighter's charge is still running. */
  update(dt: number, charging: (c: KitUnit) => boolean): void {
    this.clock += dt
    let boulders = 0
    for (let i = this.runs.length - 1; i >= 0; i--) {
      const r = this.runs[i]
      r.t += dt
      const c = r.c
      if (!c.alive || !charging(c)) {
        this.finish(r)
        if (r.slot >= 0) {
          this.used[r.slot] = false
          this.shells[r.slot].visible = false
        }
        this.runs.splice(i, 1)
        continue
      }
      // foes in the way this tick
      for (const o of this.host.units()) {
        if (!o.alive || o === c || r.hit.has(o.id) || !this.host.foe(o.faction, c.faction) || o.mv.y > 2.2) continue
        if (!inPath(o.x, o.z, o.radius, r.lastX, r.lastZ, c.x, c.z)) continue
        r.hit.add(o.id)
        this.strike(r, o)
      }
      r.lastX = c.x
      r.lastZ = c.z
      const g = heightAt(c.x, c.z) + c.mv.y
      const far = this.host.far(c.x, c.z)
      // the shape round the charger
      if (r.el === 'earth') {
        if (boulders < SLOTS) {
          this.dummy.position.set(c.x + r.ux * 0.75, g + 1.05, c.z + r.uz * 0.75)
          this.dummy.rotation.set(this.clock * 9, Math.atan2(r.ux, r.uz), this.clock * 3)
          const s = 0.95 + 0.08 * Math.sin(this.clock * 30)
          this.dummy.scale.set(s * 1.05, s, s * 0.8)
          this.dummy.updateMatrix()
          this.boulders.setMatrixAt(boulders++, this.dummy.matrix)
        }
      } else if (r.slot >= 0) {
        const m = this.shells[r.slot]
        const u = this.shellU[r.slot]
        m.visible = true
        m.position.set(c.x + r.ux * 0.35, g + 1.05, c.z + r.uz * 0.35)
        m.rotation.set(0, Math.atan2(r.ux, r.uz), 0)
        m.scale.set(0.95, 1.15, r.el === 'air' ? 1.9 : 1.6)
        u.uCol.value.setHex(COLORS[r.el])
        u.uK.value = Math.min(1, r.t / 0.06)
        u.uTime.value = this.clock
      }
      if (!far) this.trail(r, g, dt)
    }
    this.boulders.count = boulders
    if (boulders) this.boulders.instanceMatrix.needsUpdate = true
  }

  private strike(r: Run, o: KitUnit): void {
    const c = r.c
    const H = CHARGE.hit[r.el]
    const sh = chargeShove(r.el, r.ux, r.uz, o.x - c.x, o.z - c.z)
    this.host.hit(o, c, H.damage, { knock: 0, stun: H.stun, launch: H.launch, burn: H.burn / 2.5, slow: H.slow / 2.4, from: { x: c.x, z: c.z }, unblockable: true })
    if (!o.alive) return
    this.host.push(o, sh.vx, sh.vz)
    this.disarm(o)
    this.made.hits++
    if (this.host.far(o.x, o.z)) return
    const g = heightAt(o.x, o.z) + o.mv.y
    elementBlast(r.el, o.x, g + 0.4, o.z, 0.55, 0.5)
    if (r.el === 'earth') this.fxs.earth.chunksAt(o.x, g + 1, o.z, this.fxs.earth.count(5), 0.25, 6, 3, sh.vx / 15, sh.vz / 15)
    this.host.shake(o.x, o.z, 0.2)
  }

  /** The element streaming off the charge. */
  private trail(r: Run, g: number, dt: number): void {
    const c = r.c
    const fx = this.fxs.fx
    r.fxT += dt * 70
    const bx = c.x - r.ux * 0.4
    const bz = c.z - r.uz * 0.4
    const gr = heightAt(c.x, c.z)
    while (r.fxT >= 1) {
      r.fxT -= 1
      if (r.el === 'fire') {
        fx.jet(c.x + r.ux * 0.8 + rnd(0.3), g + 0.6 + Math.random(), c.z + r.uz * 0.8 + rnd(0.3), -r.ux * 9 + rnd(2), 0.8 + Math.random(), -r.uz * 9 + rnd(2), 0.35, 20 + Math.random() * 14)
        if (Math.random() < 0.2) this.fxs.smoke.smoke(bx, g + 1.2, bz, -r.ux * 2, 1, -r.uz * 2, 1.2, 18, 0.35)
      } else if (r.el === 'water') {
        fx.spray(c.x + r.ux * 0.8 + rnd(0.5), g + 0.3 + Math.random() * 1.2, c.z + r.uz * 0.8 + rnd(0.5), -r.ux * 4 + rnd(3), 2 + Math.random() * 3, -r.uz * 4 + rnd(3), 0.6, 14)
        if (Math.random() < 0.25) fx.droplet(bx + rnd(0.5), g + 1, bz + rnd(0.5), rnd(3), 2, rnd(3), gr, 4, 1)
      } else if (r.el === 'earth') {
        if (Math.random() < 0.5) fx.grit(bx + rnd(0.4), g + 0.4, bz + rnd(0.4), -r.ux * 3 + rnd(2), 2.5, -r.uz * 3 + rnd(2), gr)
        else this.fxs.earth.puff(bx, gr + 0.2, bz, -r.ux * 2, 0.4, -r.uz * 2, 0.8)
      } else {
        if (Math.random() < 0.5) fx.haze(c.x + rnd(0.6), g + 0.4 + Math.random() * 1.5, c.z + rnd(0.6), -r.ux * 8, 0.3, -r.uz * 8)
        else fx.leaf(c.x + rnd(0.6), g + 0.5, c.z + rnd(0.6), -r.ux * 6 + rnd(2), 1.5, -r.uz * 6 + rnd(2))
      }
    }
    // a mark on the ground along the way
    if (Math.random() < dt * 12) {
      if (r.el === 'fire') this.fxs.fire.scorchAt(c.x, c.z, 0.9)
      else if (r.el === 'water') this.fxs.water.wetAt(c.x, c.z, 1.2)
      else if (r.el === 'earth') this.fxs.earth.crack(c.x, c.z, 0.9, Math.atan2(r.ux, r.uz))
      else this.host.pressGrass(c.x, c.z, 0.9)
    }
  }

  /** The charge ends: the element bursts out in front. */
  private finish(r: Run): void {
    const c = r.c
    if (!c.alive || this.host.far(c.x, c.z)) return
    const x = c.x + r.ux * 0.8
    const z = c.z + r.uz * 0.8
    const g = heightAt(x, z)
    if (r.el === 'earth') {
      // (a one-on-one: up to 5 pieces of the burst boulder stay where they land, remains.ts)
      this.fxs.earth.chunksAt(x, g + 1, z, this.fxs.earth.count(9), 0.35, 7, 3, r.ux, r.uz, 5)
      this.fxs.earth.dustBurst(x, z, this.fxs.earth.count(10), 1.6)
    } else if (r.el === 'fire') this.fxs.fire.ring(x, z, g, 'ground', 1.6)
    else if (r.el === 'water') this.fxs.water.splash(x, g + 0.4, z, 0.8, g, false)
    else this.fxs.air.burst(x, z, 6, this.fxs.air.count(6, 'dust'), this.fxs.air.count(5, 'leaves'), 3)
  }

  charging(): number {
    return this.runs.length
  }

  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    this.shells[0].visible = true
    this.boulders.count = 1
    await renderer.compileAsync(scene, camera)
    this.shells[0].visible = false
    this.boulders.count = 0
  }

  clear(): void {
    this.runs.length = 0
    this.used.fill(false)
    for (const m of this.shells) m.visible = false
    this.boulders.count = 0
  }

  info(): { live: number; made: ChargeRunner['made'] } {
    return { live: this.runs.length, made: { ...this.made } }
  }
}

/** The pressure shell round a charge: bright at the front and the rim, streaming back. */
function shellMaterial(u: Record<string, { value: unknown }>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vP = position;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCol;
      uniform float uK, uTime;
      varying vec3 vP;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        float front = smoothstep(-0.6, 1.0, vP.z);
        float streak = 0.6 + 0.4 * sin(atan(vP.y, vP.x) * 9.0 + vP.z * 6.0 + uTime * 30.0);
        float a = uK * (fres * 0.9 + 0.15) * front * streak;
        gl_FragColor = vec4(mix(uCol, vec3(1.0), fres * front * 0.5) * a * 0.9, 1.0);
      }`,
  })
}
