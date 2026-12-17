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

const EL_ID: Record<ElementId, number> = { fire: 0, water: 1, earth: 2, air: 3 }
const COLORS: Record<ElementId, [number, number, number]> = {
  fire: [0xff4a10, 0xffa63a, 0xfff2c8],
  water: [0x1a6cff, 0x5fd0ff, 0xf0fdff],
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
        s = { level: 0, el: v.el, hitT: -9, parried: false, seen: this.clock }
        this.state.set(v.id, s)
      }
      const was = s.level
      s.level = guardLevel(s.level, v.up, dt)
      s.el = v.el
      s.seen = this.clock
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
      // a one-on-one: as wide as Earth's slabs stand (construct-look.ts guard), never taller: head height
      sl.mesh.scale.set(wide('guard'), 1, wide('guard'))
      const [a, b, cc] = COLORS[v.el]
      sl.u.uA.value.setHex(a)
      sl.u.uB.value.setHex(b)
      sl.u.uC.value.setHex(cc)
      sl.u.uEl.value = EL_ID[v.el]
      sl.u.uLevel.value = s.level
      sl.u.uFlash.value = flash
      sl.u.uTime.value = this.clock
      // a little life at the wall's foot
      if (Math.random() < dt * 14 * s.level) this.foot(v, feet)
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
    const x = v.x + s * GUARD_LOOK.reach * wide('guard')
    const z = v.z + c * GUARD_LOOK.reach * wide('guard')
    const feet = v.g + v.y
    this.fxs.audio.guardWall(v.el, { x, y: feet + 1, z })
    if (v.el === 'earth') {
      this.fxs.earth.dustBurst(x, z, this.fxs.earth.count(8), 1.2, 0.8)
      this.fxs.earth.chunksAt(x, feet + 0.2, z, this.fxs.earth.count(3), 0.18, 3, 3, s, c)
    } else if (v.el === 'fire') {
      for (let i = 0; i < 6; i++) this.fxs.fx.flame(x + c * (Math.random() - 0.5) * 1.6, feet + 0.2, z - s * (Math.random() - 0.5) * 1.6, s * 0.5, 3, c * 0.5, 0.4, 18)
    } else if (v.el === 'water') {
      for (let i = 0; i < 5; i++) this.fxs.fx.droplet(x + c * (Math.random() - 0.5) * 1.6, feet + 0.3, z - s * (Math.random() - 0.5) * 1.6, s, 3, c, feet, 4, 1)
    } else {
      this.fxs.air.ripple(x, feet + 1, z, 'gust', 0.5)
    }
  }

  private foot(v: GuardView, feet: number): void {
    const c = Math.cos(v.yaw)
    const s = Math.sin(v.yaw)
    const side = (Math.random() - 0.5) * 1.6
    const x = v.x + s * GUARD_LOOK.reach * wide('guard') + c * side
    const z = v.z + c * GUARD_LOOK.reach * wide('guard') - s * side
    if (v.el === 'fire') this.fxs.fx.flame(x, feet + 0.1, z, 0, 2.2, 0, 0.45, 14 + Math.random() * 8)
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

/** The guard's element wall shader on another shape (the duel Fire Wall's curtain, kit-run.ts): the same program
 *  (identical source), so nothing new compiles; colours dimmed by `dim` (additive on a bright field). */
export function elementWallMaterial(el: ElementId, dim = 1): { mat: THREE.ShaderMaterial; u: Slot['u'] } {
  const [a, b, c] = COLORS[el]
  const u = {
    uTime: { value: 0 }, uLevel: { value: 0 }, uFlash: { value: 0 }, uEl: { value: EL_ID[el] },
    uA: { value: new THREE.Color(a).multiplyScalar(dim) }, uB: { value: new THREE.Color(b).multiplyScalar(dim) }, uC: { value: new THREE.Color(c).multiplyScalar(dim) },
  }
  return { mat: wallMaterial(u), u }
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

function wallMaterial(u: Record<string, { value: unknown }>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uLevel, uFlash, uEl;
      uniform vec3 uA, uB, uC;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        float x = vUv.x;
        float y = vUv.y;
        // it grows up out of the ground: above the level there is nothing
        float top = uLevel * (0.92 + 0.08 * sin(x * 20.0 + uTime * 6.0));
        if (y > top) discard;
        float edge = smoothstep(0.0, 0.12, x) * smoothstep(1.0, 0.88, x);
        float n;
        float k;
        if (uEl < 0.5) {
          // fire: tongues racing up, hottest at the foot
          n = fbm(vec2(x * 7.0, y * 2.6 - uTime * 2.8));
          k = smoothstep(0.2 + y * 0.6, 0.9, n + 0.3 * (1.0 - y));
        } else if (uEl < 1.5) {
          // water: a sheet rolling up, a foaming crest at the top
          n = fbm(vec2(x * 6.0 + sin(y * 6.0 + uTime) * 0.2, y * 3.0 - uTime * 1.4));
          float crest = smoothstep(0.12, 0.0, top - y);
          k = 0.35 + 0.5 * smoothstep(0.4, 0.8, n) + crest * 0.9;
        } else {
          // air: whirling streaks along the wall
          n = fbm(vec2(x * 3.0 - uTime * 2.4 + y * 1.5, y * 9.0));
          k = smoothstep(0.5, 0.85, n) * (0.6 + 0.4 * sin(x * 30.0 - uTime * 12.0 + y * 4.0));
        }
        float a = edge * k * (0.75 + uFlash * 1.2);
        vec3 col = mix(uA, uB, smoothstep(0.2, 0.7, k));
        col = mix(col, uC, smoothstep(0.75, 1.0, k) * 0.7 + min(uFlash, 1.0) * 0.5);
        gl_FragColor = vec4(col * a, 1.0);
      }`,
  })
}
