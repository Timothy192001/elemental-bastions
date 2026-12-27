// The siege field's torches, all of them in three draw calls: their iron and wood; the light they lay on the ground and on
// the wall behind them; and flames, halos and lit windows. Which of them burn is worked out on the graphics card from the
// hour alone, so a tick uploads nothing. Up to four real lights stand at the nearest: they are the match's own (the cores'
// lights, dark in a base siege), because a new light would compile every material of the field again.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import { Parts, box, place, tint } from '../../game/city-geo.ts'
import { Num, Three } from './last-word.ts'
import { LAMP, LightPicker, POOL, WAVER_GLSL, lampLevel, linear, waver, type Lamp, type Pane } from './rules.ts'

export type GroundAt = (x: number, z: number) => number
const FIRE = linear(0xff9340)
/** Never lit: an hour that does not come. */
const NEVER = 99
/** Metres across which a torch lights the ground and its wall. */
const SPREAD = { ground: 6.4, wall: 3.4 } as const
/** The drums before the wall narrow from 3.1 m at the foot to 2.7 at their platform. */
const drumAt = (y: number): number => 3.13 - 0.4 * Math.min(1, Math.max(0, (y + 0.8) / 10.8))

const LEVEL_GLSL = /* glsl */ `
  uniform float uTime, uHour;
  ${WAVER_GLSL}
  float lampLevel(float at) {
    return smoothstep(at, at + ${LAMP.catch.toFixed(3)}, uHour) * mix(0.62, 1.0, smoothstep(0.8, 1.8, uHour));
  }
`

/** Vertices that belong to a lamp: where each lamp's begin. */
interface Runs { from: number[]; count: number[] }

function fixtures(lamps: readonly Lamp[], ground: GroundAt): { mesh: THREE.Mesh; runs: Runs } {
  const all = new Parts()
  const runs: Runs = { from: [], count: [] }
  let n = 0
  const IRON = 0x2b2724
  const WOOD = 0x5a3f28
  for (const l of lamps) {
    const one = new Parts()
    // a basket of iron with the torch in it
    one.add(place(tint(new THREE.CylinderGeometry(0.2, 0.11, 0.3, 7, 1, true), IRON), 0, -0.1, 0))
    one.add(place(tint(new THREE.CylinderGeometry(0.075, 0.05, 0.62, 6), WOOD), 0, -0.26, 0))
    if (l.kind === 'wall') {
      const arm = l.drum ? Math.max(LAMP.off, Math.abs(l.z - l.drum.z) - drumAt(l.y) + 0.1) : LAMP.off
      one.add(place(tint(box(0.07, 0.07, arm), IRON), 0, -0.2, -arm / 2))
      one.add(place(tint(box(0.26, 0.6, 0.07), IRON), 0, -0.28, 0.035 - arm))
    } else {
      const down = l.y + 0.4
      one.add(place(tint(new THREE.CylinderGeometry(0.06, 0.085, down, 7), WOOD), 0, -down / 2 - 0.1, 0))
      for (const k of [0, 1, 2]) one.add(place(tint(box(0.05, 0.05, 0.46), WOOD), Math.sin(k * 2.1) * 0.2, 0.42 - l.y, Math.cos(k * 2.1) * 0.2, k * 2.1))
    }
    const g = place(one.geometry()!, l.x, l.y + (l.kind === 'pole' ? ground(l.x, l.z) : 0), l.z, l.yaw)
    runs.from.push(n)
    runs.count.push(g.getAttribute('position').count)
    n += g.getAttribute('position').count
    all.add(g)
  }
  const material = new THREE.MeshStandardMaterial({ name: 'siege-torches', vertexColors: true, roughness: 0.78, metalness: 0.1 })
  const mesh = all.mesh(material, false) ?? new THREE.Mesh(new THREE.BufferGeometry(), material)
  mesh.name = 'siege-torches'
  mesh.castShadow = false
  mesh.receiveShadow = true
  return { mesh, runs }
}

/** What a torch lights: a round patch on the ground as it lies there, and one on the wall or drum behind it. */
function pools(lamps: readonly Lamp[], ground: GroundAt, cells: number): THREE.BufferGeometry {
  const pos: number[] = []
  const at: number[] = []
  const who: number[] = []
  const index: number[] = []
  const n = cells + 1
  const sheet = (l: Lamp, put: (u: number, w: number) => readonly [number, number, number], flip: boolean): void => {
    const first = pos.length / 3
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = (i / cells) * 2 - 1
      const w = (j / cells) * 2 - 1
      pos.push(...put(u, w))
      at.push(u, w)
      who.push(l.at, l.phase)
      if (i === cells || j === cells) continue
      const v = first + j * n + i
      if (flip) index.push(v, v + n + 1, v + n, v, v + 1, v + n + 1)
      else index.push(v, v + n, v + n + 1, v, v + n + 1, v + 1)
    }
  }
  for (const l of lamps) {
    const ox = Math.sin(l.yaw)
    const oz = Math.cos(l.yaw)
    const R = SPREAD.ground * (l.kind === 'pole' ? 0.85 : 1)
    sheet(l, (u, w) => {
      // before a wall only: behind it is another place
      const deep = l.kind === 'pole' ? w * R : (w * 0.5 + 0.5) * R - LAMP.off
      const x = l.x + oz * u * R + ox * deep
      const z = l.z - ox * u * R + oz * deep
      return [x, ground(x, z) + 0.05, z]
    }, false)
    if (l.kind === 'pole') continue
    const r = SPREAD.wall
    sheet(l, (u, w) => {
      const y = Math.max(0.05, l.y + 0.5 + w * r)
      const { drum } = l
      if (drum) {
        const a = l.yaw + (u * r) / 3
        const d = drumAt(y) + 0.05
        return [drum.x + Math.sin(a) * d, y, drum.z + Math.cos(a) * d]
      }
      return [l.x - ox * (LAMP.off - 0.05) + oz * u * r, y, l.z - oz * (LAMP.off - 0.05) - ox * u * r]
    }, true)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2))
  g.setAttribute('aLamp', new THREE.Float32BufferAttribute(who, 2))
  g.setIndex(index)
  return g
}

/** Flames (kind 0) and halos (1) turned to the camera, and windows (2) flat on their walls. */
function glows(lamps: readonly Lamp[], panes: readonly Pane[], ground: GroundAt): { g: THREE.BufferGeometry; perLamp: number } {
  const pos: number[] = []
  const at: number[] = []
  const kind: number[] = []
  const index: number[] = []
  const quad = (corner: (u: number, w: number) => readonly [number, number, number], k: number, size: number, on: number, phase: number): void => {
    const v = pos.length / 3
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(...corner(u, w))
      at.push(u, w)
      kind.push(k, size, on, phase)
    }
    index.push(v, v + 1, v + 2, v, v + 2, v + 3)
  }
  for (const l of lamps) {
    const y = l.y + (l.kind === 'pole' ? ground(l.x, l.z) : 0)
    quad(() => [l.x, y, l.z], 0, 0.5, l.at, l.phase)
    quad(() => [l.x, y + 0.4, l.z], 1, 1.5, l.at, l.phase)
  }
  for (const p of panes) {
    const ox = Math.sin(p.yaw)
    const oz = Math.cos(p.yaw)
    quad((u, w) => [p.x + ox * 0.07 + (oz * u * p.w) / 2, p.y + (w * p.h) / 2, p.z + oz * 0.07 - (ox * u * p.w) / 2], 2, p.h / p.w, p.at, p.phase)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2))
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 4))
  g.setIndex(index)
  return { g, perLamp: 8 }
}

function poolMaterial(u: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'siege-torchlight', uniforms: u, transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    // what lies there already, made brighter: dark stone stays dark and keeps its joints
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */ `
      attribute vec2 aAt, aLamp;
      varying vec2 vAt;
      varying float vK;
      ${LEVEL_GLSL}
      void main() {
        vAt = aAt;
        vK = lampLevel(aLamp.x) * waver(aLamp.y);
        gl_Position = vK > 0.0 ? projectionMatrix * modelViewMatrix * vec4(position, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFire;
      varying vec2 vAt;
      varying float vK;
      void main() {
        float r = min(1.0, dot(vAt, vAt));
        float k = (1.0 - r) * (1.0 - r) / (1.0 + 5.0 * r);
        gl_FragColor = vec4(uFire * (k * vK), 1.0);
      }`,
  })
}

function glowMaterial(u: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    ...OVER_AND_GLOW, name: 'siege-flames', uniforms: u, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */ `
      attribute vec2 aAt;
      attribute vec4 aKind; // what it is, its size, the hour it is lit in, its phase
      varying vec2 vAt;
      varying vec4 vK; // what, light, phase, a window's height by its width
      varying float vNear;
      ${LEVEL_GLSL}
      void main() {
        vAt = aAt;
        float level = lampLevel(aKind.z);
        vK = vec4(aKind.x, level * waver(aKind.w), aKind.w, aKind.y);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        if (aKind.x < 0.5) {
          // upright, turned to the camera; it grows as it catches
          vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec3 side = normalize(cross(up, normalize(mv.xyz)));
          mv.xyz += side * (aAt.x * aKind.y * 0.62) + up * ((aAt.y * 0.5 + 0.5) * aKind.y * 2.5 * mix(0.4, 1.0, level));
        } else if (aKind.x < 1.5) {
          mv.xy += aAt * aKind.y;
          mv.xyz -= normalize(mv.xyz) * 0.3;
        }
        vNear = 1.0 - 0.45 * smoothstep(60.0, 200.0, length(mv.xyz));
        gl_Position = level > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFire;
      varying vec2 vAt;
      varying vec4 vK;
      varying float vNear;
      ${FLOW_GLSL}
      void main() {
        vec3 light = vec3(0.0);
        float cover = 0.0;
        // (asked for every piece: it is not defined inside a branch)
        vec2 grid = vec2(vAt.x * 1.5, vAt.y * 1.5 * vK.w);
        vec2 soft = fwidth(grid) + 0.02;
        if (vK.x < 0.5) {
          float y = vAt.y * 0.5 + 0.5;
          vec2 p = vec2(vAt.x * 0.14 + vK.z * 3.0, y * 0.2 - uTime * 0.42 + vK.z);
          float lick = ebNoise(p).r - 0.5;
          float x = abs(vAt.x + lick * 1.5 * y);
          float wide = 0.62 * smoothstep(0.0, 0.16, y) * (1.0 - y * 0.92);
          float body = smoothstep(0.0, 0.34, wide - x * 0.72 + (ebNoise(p * 1.9 + 0.4).g - 0.52) * 0.42 * y);
          float heat = body * (1.05 - y * 0.55);
          light = ebFire(heat) * body * vK.y * 1.25;
          cover = body * 0.5;
        } else if (vK.x < 1.5) {
          float r = min(1.0, length(vAt));
          float near = 1.0 - r;
          light = uFire * (near * near * (0.1 + 0.3 * near * near)) * vK.y;
        } else {
          // paper behind a wooden lattice, brightest where the lamp hangs
          vec2 bars = smoothstep(vec2(0.0), soft, 0.44 - abs(fract(grid + 0.5) - 0.5));
          float open = bars.x * bars.y;
          float rim = step(max(abs(vAt.x), abs(vAt.y)), 0.93);
          float lamp = 0.55 + 0.6 * exp(-dot(vAt - vec2(0.0, -0.15), vAt - vec2(0.0, -0.15)) * 1.6);
          light = vec3(1.0, 0.52, 0.17) * (lamp * vK.y * mix(0.1, 1.15, open * rim));
          cover = min(1.0, vK.y * 1.4);
        }
        gl_FragColor = vec4(light * vNear, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.a = cover;
      }`,
  })
}

export class SiegeLamps {
  readonly group = new THREE.Group()
  readonly lamps: readonly Lamp[]
  private readonly u = { uTime: { value: 0 }, uHour: { value: 0 }, uFire: { value: new THREE.Color(...FIRE).multiplyScalar(3.5) } }
  private readonly glowU = { uTime: this.u.uTime, uHour: this.u.uHour, uFire: { value: new THREE.Color(...FIRE) }, uNoise: noiseUniform() }
  private readonly iron: THREE.Mesh
  private readonly lit: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly fires: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly runs: Runs
  private readonly gone: boolean[]
  /** flame heights in the world */
  private readonly tops: Float32Array
  private readonly picker = new LightPicker()
  private readonly lights: { light: THREE.PointLight; power: Num; colour: Three; at: Three; far: Num }[]
  private readonly burns = (i: number): boolean => !this.gone[i] && this.hour > this.lamps[i].at
  private hour = 0
  private time = 0

  constructor(lamps: readonly Lamp[], panes: readonly Pane[], ground: GroundAt, lights: readonly THREE.PointLight[], cells: number) {
    this.lamps = lamps
    this.gone = lamps.map(() => false)
    this.tops = Float32Array.from(lamps, (l) => l.y + 0.55 + (l.kind === 'pole' ? ground(l.x, l.z) : 0))
    this.group.name = 'siege-night-lamps'
    const f = fixtures(lamps, ground)
    this.iron = f.mesh
    this.runs = f.runs
    this.lit = new THREE.Mesh(pools(lamps, ground, cells), poolMaterial(this.u))
    // on the ground, under every other glow
    this.lit.renderOrder = -1
    this.fires = new THREE.Mesh(glows(lamps, panes, ground).g, glowMaterial(this.glowU))
    this.fires.renderOrder = 3
    this.lit.name = 'siege-torchlight'
    this.fires.name = 'siege-flames'
    // they are all over the field, and the flames turn their own corners
    this.lit.frustumCulled = this.fires.frustumCulled = false
    this.group.add(this.iron, this.lit, this.fires)
    this.lights = lights.slice(0, POOL.lights).map((light) => ({ light, power: new Num(light, 'intensity'), colour: new Three(light.color), at: new Three(light.position), far: new Num(light, 'distance') }))
  }

  /** The torches on a part of the wall that has fallen are gone with it. */
  drop(part: string): void {
    this.lamps.forEach((l, i) => {
      if (l.part !== part || this.gone[i]) return
      this.gone[i] = true
      const iron = this.iron.geometry.getAttribute('position') as THREE.BufferAttribute
      for (let v = this.runs.from[i]; v < this.runs.from[i] + this.runs.count[i]; v++) iron.setY(v, -60)
      iron.needsUpdate = true
      const never = (g: THREE.BufferGeometry, name: string, one: (v: number) => boolean, put: (a: THREE.BufferAttribute, v: number) => void): void => {
        const a = g.getAttribute(name) as THREE.BufferAttribute
        for (let v = 0; v < a.count; v++) if (one(v)) put(a, v)
        a.needsUpdate = true
      }
      const pool = this.lit.geometry.getAttribute('aLamp')
      never(this.lit.geometry, 'aLamp', (v) => pool.getX(v) === Math.fround(l.at) && pool.getY(v) === Math.fround(l.phase), (a, v) => a.setX(v, NEVER))
      never(this.fires.geometry, 'aKind', (v) => v >= i * 8 && v < i * 8 + 8, (a, v) => a.setZ(v, NEVER))
    })
  }

  /** `shown`: also while nothing burns yet (behind the loading screen, so that every shader is made there). */
  step(dt: number, hour: number, x: number, z: number, shown: boolean): void {
    this.time += dt
    this.hour = hour
    this.u.uTime.value = this.time
    this.u.uHour.value = hour
    this.lit.visible = this.fires.visible = shown || hour > LAMP.first
    this.picker.step(this.lamps, this.burns, x, z, dt)
  }

  /** The real lights, right before a draw: the match puts the cores' out in every frame. */
  wear(): void {
    for (let s = 0; s < this.lights.length; s++) {
      const l = this.lights[s]
      const i = this.picker.at[s]
      // (a core that does burn keeps its light)
      if (l.power.read() > 0) continue
      if (i < 0 || this.gone[i]) {
        l.power.write(0)
        continue
      }
      const lamp = this.lamps[i]
      const off = lamp.kind === 'pole' ? 0 : 0.55
      l.at.read()
      l.colour.read()
      l.far.read()
      l.at.write(lamp.x + Math.sin(lamp.yaw) * off, this.tops[i] + 0.25, lamp.z + Math.cos(lamp.yaw) * off)
      l.colour.write(FIRE[0], FIRE[1], FIRE[2])
      l.far.write(POOL.distance)
      l.power.write(POOL.intensity * this.picker.level[s] * lampLevel(lamp.at, this.hour) * waver(this.time, lamp.phase))
      l.light.updateMatrixWorld()
    }
  }

  bare(): void {
    for (const l of this.lights) {
      l.power.back()
      l.colour.back()
      l.at.back()
      l.far.back()
    }
  }

  info(): { lamps: number; burning: number; lights: number; gone: number } {
    return {
      lamps: this.lamps.length, burning: this.lamps.filter((_, i) => this.burns(i)).length,
      lights: this.lights.filter((l) => l.light.intensity > 0).length, gone: this.gone.filter(Boolean).length,
    }
  }

  dispose(): void {
    this.bare()
    this.group.removeFromParent()
    for (const m of [this.iron, this.lit, this.fires]) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    }
  }
}
