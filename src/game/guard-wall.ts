// The element guard's look (Tim 14 Dec): while a fighter holds block, their element's wall stands in front of
// them. Earth: three rock slabs burst up out of the ground. Fire: a curtain of flame. Water: a rolling sheet of
// water with a foaming top. Air: a wall of whirling wind. A blow on it flashes it, a parry brighter. The block's
// rules stay in guard.ts; the numbers for the look are in guard-look.ts. game.ts feeds `update` every frame.
import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import type { KitFx } from './kit-run.ts'
import { GUARD_LOOK, guardFlash, guardLevel, slabRise, slabSpot } from './guard-look.ts'
import { tall, wide } from './construct-look.ts'
import { rockGeometry, rockMaterial } from './earth-visuals.ts'
import { SHOCK_AIR, SHOCK_FIRE } from './shock-rings.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from './element-glsl.ts'

const EL_ID: Record<ElementId, number> = { fire: 0, water: 1, earth: 2, air: 3 }
const COLORS: Record<ElementId, [number, number, number]> = {
  fire: [0xff4a10, 0xffa63a, 0xfff2c8],
  water: [0x0f6270, 0x4cc0bc, 0xf4fcfb],
  earth: [0x6a5232, 0xb59a6a, 0xf0e2c0],
  air: [0xa9c4e4, 0xe4f1ff, 0xffffff],
}

/** A blocking fighter this frame. */
export interface GuardView {
  id: number
  el: ElementId
  x: number
  z: number
  /** ground height under the feet, and the feet's height above it */
  g: number
  y: number
  yaw: number
  /** guard held now */
  up: boolean
}

interface Slot {
  id: number
  mesh: THREE.Mesh
  u: { uTime: { value: number }; uLevel: { value: number }; uFlash: { value: number }; uEl: { value: number }; uA: { value: THREE.Color }; uB: { value: THREE.Color }; uC: { value: THREE.Color } }
}

interface State {
  level: number
  el: ElementId
  hitT: number
  parried: boolean
  seen: number
  /** where the fighter stands (for the sound of a blow on the wall) */
  x: number
  y: number
  z: number
}

export class GuardWalls {
  private slots: Slot[] = []
  private state = new Map<number, State>()
  private rocks: THREE.InstancedMesh
  private clock = 0
  private dummy = new THREE.Object3D()
  readonly made = { walls: 0, struck: 0 }

  constructor(scene: THREE.Scene, private fxs: KitFx) {
    const G = GUARD_LOOK
    const geo = new THREE.CylinderGeometry(G.reach, G.reach, G.height, 28, 6, true, -G.arc / 2, G.arc)
    geo.translate(0, G.height / 2, 0)
    for (let i = 0; i < G.most; i++) {
      const u = { uTime: { value: 0 }, uLevel: { value: 0 }, uFlash: { value: 0 }, uEl: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uC: { value: new THREE.Color() } }
      const mesh = new THREE.Mesh(geo, wallMaterial(u))
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.renderOrder = 6
      scene.add(mesh)
      this.slots.push({ id: -1, mesh, u })
    }
    this.rocks = new THREE.InstancedMesh(rockGeometry(1, 7), rockMaterial(), G.most * G.slabs)
    this.rocks.count = 0
    this.rocks.userData.construct = 'guard-slabs'
    this.rocks.castShadow = true
    this.rocks.frustumCulled = false
    scene.add(this.rocks)
  }

  /** This fighter's wall is still up or falling. */
  standing(id: number): boolean {
    return this.state.has(id)
  }

  /** A blow landed on a raised guard (from game.ts hurtFighter). */
  struck(id: number, parried: boolean): void {
    const s = this.state.get(id)
    if (!s || s.level <= 0) return
    s.hitT = this.clock
    s.parried = parried
    this.made.struck++
    this.fxs.audio.blockElement(s.el, { x: s.x, y: s.y + 1.2, z: s.z }, parried)
  }

  /** Every frame: the fighters with a guard up (or just let go: the wall falls), nearest the camera first. */
  update(dt: number, list: readonly GuardView[]): void {
    const G = GUARD_LOOK
    this.clock += dt
    let slot = 0
    let rock = 0
    for (const v of list) {
      let s = this.state.get(v.id)
      if (!s) {
        if (!v.up) continue
        s = { level: 0, el: v.el, hitT: -9, parried: false, seen: this.clock, x: v.x, y: v.g + v.y, z: v.z }
        this.state.set(v.id, s)
      }
      const was = s.level
      s.level = guardLevel(s.level, v.up, dt)
      s.el = v.el
      s.seen = this.clock
      s.x = v.x
      s.y = v.g + v.y
      s.z = v.z
      if (was <= 0 && s.level > 0) this.rising(v)
      if (s.level <= 0) {
        this.state.delete(v.id)
        continue
      }
      if (slot >= this.slots.length) continue
      const flash = guardFlash(this.clock - s.hitT, s.parried)
      const feet = v.g + v.y
      if (v.el === 'earth') {
        // rock slabs: rise out of the ground in an arc in front
        const c = Math.cos(v.yaw)
        const sn = Math.sin(v.yaw)
        // a one-on-one (construct-look.ts): a little taller and wider, never tall enough to hide the foe
        const kh = tall('guard')
        const kw = wide('guard')
        for (let i = 0; i < G.slabs; i++) {
          const sp = slabSpot(i, G.slabs, G.reach * kw)
          const r = slabRise(s.level, i)
          const wx = v.x + sp.x * c + sp.z * sn
          const wz = v.z - sp.x * sn + sp.z * c
          const h = G.height * kh * (i === 1 ? 1 : 0.85)
          this.dummy.position.set(wx, feet - h * 0.5 + h * r * 0.98 - 0.15, wz)
          this.dummy.rotation.set(0.12 * (i - 1) * 0.5 - 0.08, v.yaw + sp.yaw + 0.2 * (i - 1), 0.05 * (i - 1))
          this.dummy.scale.set(0.42 * kw, h * 0.5, 0.26 * kw)
          this.dummy.updateMatrix()
          this.rocks.setMatrixAt(rock++, this.dummy.matrix)
        }
        if (flash > 0.6 && Math.random() < 0.5) this.fxs.earth.puff(v.x + sn * G.reach, feet + 1, v.z + c * G.reach, sn * 2, 0.5, c * 2, 0.6)
        continue
      }
      const sl = this.slots[slot++]
      sl.id = v.id
      sl.mesh.visible = true
      sl.mesh.position.set(v.x, feet - 0.05, v.z)
      sl.mesh.rotation.set(0, v.yaw, 0)
      const [a, b, cc] = COLORS[v.el]
      sl.u.uA.value.setHex(a)
      sl.u.uB.value.setHex(b)
      sl.u.uC.value.setHex(cc)
      sl.u.uEl.value = EL_ID[v.el]
      sl.u.uLevel.value = s.level
      sl.u.uFlash.value = flash
      sl.u.uTime.value = this.clock
      // a little life at the wall's foot
      if (Math.random() < dt * (v.el === 'fire' ? 26 : 14) * s.level) this.foot(v, feet)
    }
    for (let i = slot; i < this.slots.length; i++) {
      this.slots[i].mesh.visible = false
      this.slots[i].id = -1
    }
    this.rocks.count = rock
    if (rock) this.rocks.instanceMatrix.needsUpdate = true
    // guards that stopped being reported (the fighter died or left view) go
    if (this.state.size) for (const [id, s] of this.state) if (this.clock - s.seen > 0.5) this.state.delete(id)
  }

  /** The wall going up: the element bursts out. */
  private rising(v: GuardView): void {
    this.made.walls++
    const c = Math.cos(v.yaw)
    const s = Math.sin(v.yaw)
    const x = v.x + s * GUARD_LOOK.reach
    const z = v.z + c * GUARD_LOOK.reach
    const feet = v.g + v.y
    this.fxs.audio.guardWall(v.el, { x, y: feet + 1, z })
    if (v.el === 'earth') {
      this.fxs.earth.dustBurst(x, z, this.fxs.earth.count(8), 1.2, 0.8)
      this.fxs.earth.chunksAt(x, feet + 0.2, z, this.fxs.earth.count(3), 0.18, 3, 3, s, c)
    } else if (v.el === 'fire') {
      this.fxs.air.shocks.light(SHOCK_FIRE, x, z, 2.2, 0.8, 0.4)
      for (let i = 0; i < 5; i++) this.fxs.fx.swirl('ember', x + c * (Math.random() - 0.5) * 1.6, feet + 0.3 + Math.random(), z - s * (Math.random() - 0.5) * 1.6, x, z, 2, 0.5, 1.6, 0.7, 4)
      for (let i = 0; i < 6; i++) this.fxs.fx.flame(x + c * (Math.random() - 0.5) * 1.6, feet + 0.2, z - s * (Math.random() - 0.5) * 1.6, s * 0.5, 3, c * 0.5, 0.4, 18)
    } else if (v.el === 'water') {
      for (let i = 0; i < 5; i++) this.fxs.fx.droplet(x + c * (Math.random() - 0.5) * 1.6, feet + 0.3, z - s * (Math.random() - 0.5) * 1.6, s, 3, c, feet, 4, 1)
    } else {
      this.fxs.air.ripple(x, feet + 1, z, 'gust', 0.5)
      this.fxs.air.shocks.ground(SHOCK_AIR, v.x, v.z, 2.4, 0.7)
    }
  }

  private foot(v: GuardView, feet: number): void {
    const c = Math.cos(v.yaw)
    const s = Math.sin(v.yaw)
    const side = (Math.random() - 0.5) * 1.6
    const x = v.x + s * GUARD_LOOK.reach + c * side
    const z = v.z + c * GUARD_LOOK.reach - s * side
    if (v.el === 'fire' && Math.random() < 0.35) this.fxs.fx.spark(x, feet + 0.3, z, (Math.random() - 0.5) * 1.5, 2 + Math.random() * 2, (Math.random() - 0.5) * 1.5, feet)
    if (v.el === 'fire') this.fxs.fx.flame(x, feet + 0.25, z, (Math.random() - 0.5) * 0.6, 2.6 + Math.random(), (Math.random() - 0.5) * 0.6, 0.45, 26 + Math.random() * 14)
    else if (v.el === 'water') this.fxs.smoke.mist(x, feet + 0.1, z, s * 0.3, 0.2, c * 0.3, 1, 14)
    else this.fxs.fx.leaf(x, feet + 0.3, z, c * 3, 1.6, -s * 3)
  }

  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    this.slots[0].mesh.visible = true
    this.rocks.count = 1
    await renderer.compileAsync(scene, camera)
    this.slots[0].mesh.visible = false
    this.rocks.count = 0
  }

  clear(): void {
    for (const s of this.slots) {
      s.mesh.visible = false
      s.id = -1
    }
    this.rocks.count = 0
    this.state.clear()
  }

  info(): { up: number; drawn: number; rocks: number; made: GuardWalls['made'] } {
    return { up: this.state.size, drawn: this.slots.filter((s) => s.mesh.visible).length, rocks: this.rocks.count, made: { ...this.made } }
  }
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

/** The guard's curtain of flame on its own, for any arc of wall (kit-run.ts's Fire Wall): uv.x along it, uv.y up. Same program. */
export function fireCurtain(): { mat: THREE.ShaderMaterial; level: { value: number }; time: { value: number } } {
  const c = COLORS.fire
  const u = { uTime: { value: 0 }, uLevel: { value: 0 }, uFlash: { value: 0 }, uEl: { value: EL_ID.fire }, uA: { value: new THREE.Color(c[0]) }, uB: { value: new THREE.Color(c[1]) }, uC: { value: new THREE.Color(c[2]) } }
  return { mat: wallMaterial(u), level: u.uLevel, time: u.uTime }
}

function wallMaterial(u: Record<string, { value: unknown }>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...u, uNoise: noiseUniform() },
    side: THREE.DoubleSide,
    ...OVER_AND_GLOW,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uLevel, uFlash, uEl;
      uniform vec3 uA, uB, uC;
      varying vec2 vUv;
      ${NOISE}
      ${FLOW_GLSL}
      // fire: tongues that tear off at the top, white at the foot, crimson at the tips
      void fireWall(float x, float y) {
        vec2 warp = ebNoise(vec2(x * 0.7, y * 0.4 - uTime * 0.6)).rg - 0.5;
        float n = ebNoise(vec2(x * 0.9 + warp.x * 0.16, y * 0.42 - uTime * 0.95)).r;
        float n2 = ebNoise(vec2(x * 1.9 - warp.y * 0.2, y * 0.9 - uTime * 1.6)).g;
        float side = min(x, 1.0 - x) * 4.0;
        float body = uLevel * 0.95 - y * 0.95 + (n - 0.5) * 1.25 + (n2 - 0.5) * 0.4 - smoothstep(0.7, 0.0, side) * 0.6 + uFlash * 0.25;
        float a = smoothstep(0.02, 0.3, body) * smoothstep(0.0, 0.3, uLevel);
        if (a < 0.01) discard;
        float k = body * 0.68 + (n2 - 0.5) * 0.5 + uFlash * 0.2;
        // (the tongues in front of it are plume cards)
        a *= 0.72;
        gl_FragColor = vec4(ebFire(clamp(k * 0.9, 0.0, 1.0)) * a * (1.0 + min(uFlash, 1.0) * 0.5), a * 0.8);
      }
      // air: bands of wind racing round it with hard white lines on them, dust along the foot
      void airWall(float x, float y) {
        float q = x * 0.35 - uTime * 0.8;
        float lift = y * 0.3 - x * 0.09 + sin(x * 6.0 - uTime * 5.0) * 0.012;
        float band = smoothstep(0.4, 0.76, ebNoise(vec2(q, lift)).r);
        float line = smoothstep(0.64, 0.95, ebNoise(vec2(q * 1.6 + 0.4, lift * 2.3)).b);
        float cloud = ebNoise(vec2(x * 0.5 - uTime * 0.5, y * 0.4)).g;
        float side = min(x, 1.0 - x) * 4.0;
        float in01 = smoothstep(0.0, 0.8, side + (cloud - 0.5) * 0.8) * smoothstep(0.0, 0.3, uLevel - y + (cloud - 0.5) * 0.4) * smoothstep(0.0, 0.06, y);
        float k = clamp(line + band * 0.45 + min(uFlash, 1.0) * 0.4, 0.0, 1.0);
        float a = clamp((line * 0.7 + band * 0.55 + 0.08) * (1.0 + uFlash * 0.7), 0.0, 1.0) * in01;
        if (a < 0.01) discard;
        float dust = smoothstep(0.3, 0.0, y) * 0.7;
        gl_FragColor = vec4(mix(ebWind(k), vec3(0.5, 0.42, 0.3), dust) * a, a * 0.85);
      }
      void main() {
        float x = vUv.x;
        float y = vUv.y;
        if (uEl < 0.5) { fireWall(x, y); return; }
        if (uEl > 2.5) { airWall(x, y); return; }
        // it grows up out of the ground: above the level there is nothing
        float top = uLevel * (0.92 + 0.08 * sin(x * 20.0 + uTime * 6.0));
        if (y > top) discard;
        float edge = smoothstep(0.0, 0.12, x) * smoothstep(1.0, 0.88, x);
        // water: a heavy sheet rolling up, dark where it is thick, white where its crest breaks and runs down again
        vec2 p = vec2(x * 1.5, y * 0.55);
        vec4 t = ebNoise(p * vec2(0.5, 0.36) - vec2(0.0, uTime * 0.34));
        vec4 t2 = ebNoise(p * vec2(1.3, 0.8) + (t.rg - 0.5) * 0.14 - vec2(uTime * 0.05, uTime * 0.6));
        vec4 t3 = ebNoise(p * vec2(3.1, 1.9) + (t2.rg - 0.5) * 0.1 - vec2(0.0, uTime * 0.85));
        float lace = t2.r * 0.55 + t3.g * 0.45;
        float crest = smoothstep(0.3, 0.0, top - y), foot = smoothstep(0.16, 0.0, y);
        float foam = smoothstep(0.6, 0.72, lace + crest * 0.34 + foot * 0.2);
        // the slope of the water throws the sun back in hard broken glints
        vec2 g = vec2(t2.r - t2.g, t3.r - t3.b) + (t.rg - 0.5) * 0.6;
        float glint = pow(clamp(1.0 - abs(g.x * 1.7 + g.y * 1.1 - 0.16) * 3.2, 0.0, 1.0), 14.0);
        float net = pow(clamp(1.0 - abs(t3.b - t2.g) * 4.5, 0.0, 1.0), 4.0);
        float thin = smoothstep(0.1, 0.9, y / max(top, 0.05));
        vec3 col = mix(uA * 0.32, uB * 0.62, thin * 0.6 + t.r * 0.25) + uB * net * 0.22;
        col = mix(col, uC * (0.62 + 0.5 * t3.r), foam);
        col += vec3(1.0, 1.02, 0.98) * glint * 1.5 + uC * min(uFlash, 1.0) * 0.4;
        float a = edge * clamp(0.5 + 0.16 * (1.0 - thin) + foam * 0.42 + glint * 0.4 + uFlash * 0.2, 0.0, 0.96);
        // it tears along its top
        a *= smoothstep(0.02, 0.16, (top - y) + (lace - 0.5) * 0.34);
        if (a < 0.01) discard;
        gl_FragColor = vec4(col * a, a * 0.94);
      }`,
  })
}
