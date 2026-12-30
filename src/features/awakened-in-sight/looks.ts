// What is drawn round an awakened body, in place of the game's glowing shell. Water is the game's own running water
// (`strandBatch`); rock, wind, flame and the mark on the ground are here. Each is one draw for every awakened body together.
// No light, no picture of its own. All are in the scene from the start and empty, so no shader is made in a fight.
import * as THREE from 'three'
import type { ElementId } from '../../game/elements.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import { Batch, strandBatch, waterShared } from '../../game/bending-water-geo.ts'
import { WATER_LIGHT } from '../../game/water-visuals.ts'
import { BODIES, LOOK, STONE, clamp01, hangs, stones } from './rules.ts'

/** One awakened body, this tick. */
export interface Body {
  el: ElementId
  x: number
  /** the soles, and the ground under them */
  y: number
  ground: number
  z: number
  /** seconds awakened, strength 0..1.6 (`auraLevel`) */
  t: number
  level: number
  /** speed, smoothed (m/s) */
  vx: number
  vz: number
  /** where the game's own ring lay: turned to the slope */
  tilt: THREE.Quaternion
  /** 1 on the ground, 0 well above it */
  near: number
}

const TAU = Math.PI * 2
const OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`
const LIGHT = /* glsl */ `
uniform vec3 uSunW, uSunCol, uSkyCol, uGndCol;
vec3 ebLit(vec3 c, vec3 n) { return c * (uSunCol * max(dot(n, uSunW), 0.0) * 1.5 + mix(uGndCol, uSkyCol, n.y * 0.5 + 0.5) * 0.62); }`

/** A lump of rock: a ball cut flat by a few planes, so it has broken faces and worn corners. */
function rockShape(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 3)
  const p = g.attributes.position
  const cuts: number[][] = []
  for (let i = 0; i < 13; i++) {
    const y = 1 - (2 * (i + 0.5)) / 13
    const r = Math.sqrt(1 - y * y)
    const a = i * 2.39996 + Math.sin(i * 4.7) * 0.35
    cuts.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.62 + 0.2 * Math.abs(Math.sin(i * 7.3 + 1))])
  }
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    let k = 0.94
    for (const c of cuts) {
      const d = x * c[0] + y * c[1] + z * c[2]
      if (d > 0.05) k = Math.min(k, c[3] / d)
    }
    p.setXYZ(i, x * k, y * k, z * k)
  }
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  return g
}

/** iA place, size; iB the axis it turns about, angle; iC its sides' lengths, chance */
function rocks(scene: THREE.Scene): Batch {
  const m = new THREE.ShaderMaterial({
    name: 'awakened-rock',
    uniforms: { ...WATER_LIGHT, uNoise: noiseUniform() },
    vertexShader: /* glsl */ `
      attribute vec4 iA, iB, iC;
      varying vec3 vW, vP;
      varying float vSeed;
      void main() {
        vec3 p = position * iC.xyz;
        vec3 k = iB.xyz;
        float s = sin(iB.w), c = cos(iB.w);
        p = p * c + cross(k, p) * s + k * dot(k, p) * (1.0 - c);
        vP = position * iC.xyz;
        vSeed = iC.w;
        vW = iA.xyz + p * iA.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FLOW_GLSL}
      ${LIGHT}
      varying vec3 vW, vP;
      varying float vSeed;
      void main() {
        vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
        // (grain by the stone's own sides, so it turns with it)
        vec4 a = ebNoise(vP.xy * 0.21 + vSeed), b = ebNoise(vP.zy * 0.34 - vSeed);
        float grain = a.r * 0.5 + b.g * 0.5;
        vec3 c = mix(vec3(0.095, 0.082, 0.066), vec3(0.27, 0.238, 0.192), smoothstep(0.25, 0.8, grain));
        // beds of paler and darker stone
        c *= 0.82 + 0.3 * smoothstep(0.35, 0.65, ebNoise(vec2(vP.y * 0.3 + vSeed, 0.4 + a.g * 0.05)).r);
        gl_FragColor = vec4(ebLit(c, n), 1.0);
        ${OUT}
      }`,
  })
  return new Batch(scene, rockShape(), m, BODIES * LOOK.rock.pieces, ['iA', 'iB', 'iC'], 0)
}

/** iA the feet, seconds; iB strength, how far its top hangs back (x, z), which streak */
function winds(scene: THREE.Scene): Batch {
  const segs = 28
  const pos: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= segs; i++) {
    pos.push(i / segs, -1, 0, i / segs, 1, 0)
    if (i < segs) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  const W = LOOK.wind
  const m = new THREE.ShaderMaterial({
    name: 'awakened-wind',
    uniforms: { uNoise: noiseUniform() },
    side: THREE.DoubleSide,
    ...OVER_AND_GLOW,
    vertexShader: /* glsl */ `
      attribute vec4 iA, iB;
      varying vec3 vS; // along it, across it, chance
      varying float vK;
      vec3 way(float u, float age, float sd) {
        float h = mix(0.1, 1.35, fract(sd * 0.618 + 0.2)) + age * 0.45 + u * 0.4;
        float a = sd * 2.4 + iA.w * 3.4 + u * ${(W.turns * TAU).toFixed(3)};
        float r = ${W.around.toFixed(3)} * (0.86 + 0.3 * fract(sd * 0.43)) * (1.0 + 0.16 * sin(h * 2.2 + sd));
        float up = clamp(h / 2.0, 0.0, 1.2);
        return iA.xyz + vec3(cos(a) * r + iB.y * up * up, h, sin(a) * r + iB.z * up * up);
      }
      void main() {
        float u = position.x, sd = iB.w;
        float life = iA.w / ${W.life.toFixed(3)} + fract(sd * 0.381);
        float age = fract(life);
        sd += floor(life) * 1.7;
        vec3 at = way(u, age, sd);
        vec3 eye = cameraPosition - at;
        vec3 side = normalize(cross(way(u + 0.02, age, sd) - at, eye));
        float thin = sin(3.14159 * u);
        at += side * position.y * ${W.wide.toFixed(3)} * (0.35 + 0.65 * thin);
        vS = vec3(u, position.y, sd);
        // it comes and goes, and is thinner on the near side: that is where the body is looked at
        float front = dot(normalize(eye.xz), normalize(at.xz - iA.xz));
        vK = iB.x * thin * smoothstep(0.0, 0.25, age) * (1.0 - smoothstep(0.6, 1.0, age)) * mix(1.0, 0.55, smoothstep(0.1, 0.8, front));
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FLOW_GLSL}
      varying vec3 vS;
      varying float vK;
      void main() {
        vec2 s = ebStreak(vec2(vS.x * 0.5, 0.0), vec2(vS.y * 0.16, vS.z * 0.37));
        float edge = 1.0 - vS.y * vS.y;
        float a = clamp((0.16 + s.x * 0.6 + s.y * 0.8) * edge * vK, 0.0, 1.0) * 0.9;
        if (a < 0.004) discard;
        gl_FragColor = vec4(ebWind(0.12 + 0.8 * s.y) * a, a * 0.9);
      }`,
  })
  return new Batch(scene, g, m, BODIES * W.streaks, ['iA', 'iB'], 7)
}

/** iA the feet, seconds; iB strength, how far its top hangs back (x, z), chance */
function flames(scene: THREE.Scene): Batch {
  const pts: THREE.Vector2[] = []
  for (const [y, r] of [[0, 0.86], [0.1, 1], [0.35, 0.94], [0.6, 0.98], [0.8, 0.86], [1, 0.62]]) pts.push(new THREE.Vector2(r, y))
  const F = LOOK.fire
  const m = new THREE.ShaderMaterial({
    name: 'awakened-flame',
    uniforms: { uNoise: noiseUniform() },
    // only the far wall: the body stands before its fire
    side: THREE.BackSide,
    ...OVER_AND_GLOW,
    vertexShader: /* glsl */ `
      attribute vec4 iA, iB;
      varying vec2 vUv;
      varying float vK, vT, vFace;
      void main() {
        vUv = uv;
        vK = iB.x;
        float h = position.y;
        vec3 w = iA.xyz + vec3(position.x * ${F.around.toFixed(3)} + iB.y * h * h, h * ${F.high.toFixed(3)}, position.z * ${F.around.toFixed(3)} + iB.z * h * h);
        vFace = abs(dot(normalize(vec2(position.x, position.z)), normalize(cameraPosition.xz - w.xz)));
        vUv.x += iB.w;
        vUv.y = h;
        vT = iA.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FLOW_GLSL}
      varying vec2 vUv;
      varying float vK, vT, vFace;
      void main() {
        float y = vUv.y, t = vT;
        vec2 warp = ebNoise(vec2(vUv.x, y * 0.4 - t * 0.6)).rg - 0.5;
        float n = ebNoise(vec2(vUv.x * 2.0 + warp.x * 0.16, y * 0.5 - t * 0.95)).r;
        float n2 = ebNoise(vec2(vUv.x * 4.0 - warp.y * 0.2, y * 1.1 - t * 1.6)).g;
        float body = 0.5 - y * 0.6 + (n - 0.5) * 1.5 + (n2 - 0.5) * 0.45;
        // (the wall's own edge, where it is seen side on, is never a line)
        float a = clamp(smoothstep(0.08, 0.4, body) * smoothstep(0.0, 0.12, y) * smoothstep(0.02, 0.4, vFace) * vK, 0.0, 1.0);
        if (a < 0.004) discard;
        gl_FragColor = vec4(ebFire(clamp(body * 0.72 + (n2 - 0.5) * 0.4, 0.0, 1.0)) * a, a * 0.7);
      }`,
  })
  return new Batch(scene, new THREE.LatheGeometry(pts, 28), m, BODIES, ['iA', 'iB'], 7)
}

/** iA the middle, half its width; iB how it lies on the slope (quaternion); iC element, strength, seconds, chance */
function grounds(scene: THREE.Scene): Batch {
  const g = new THREE.PlaneGeometry(2, 2)
  g.rotateX(-Math.PI / 2)
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  const m = new THREE.ShaderMaterial({
    name: 'awakened-ground',
    uniforms: { ...WATER_LIGHT, uNoise: noiseUniform() },
    ...OVER_AND_GLOW,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      attribute vec4 iA, iB, iC;
      varying vec2 vP;
      varying vec4 vC;
      void main() {
        vec3 p = vec3(position.x, 0.0, position.z) * iA.w;
        p += 2.0 * cross(iB.xyz, cross(iB.xyz, p) + iB.w * p);
        vP = position.xz;
        vC = iC;
        gl_Position = projectionMatrix * viewMatrix * vec4(iA.xyz + p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FLOW_GLSL}
      ${LIGHT}
      varying vec2 vP;
      varying vec4 vC;
      void main() {
        float r = length(vP);
        if (r > 1.0) discard;
        float f = vC.x, k = min(1.0, vC.y), t = vC.z;
        float far = 1.0 - smoothstep(0.45, 1.0, r);
        vec4 n = ebNoise(vP * 0.19 + vC.w), fine = ebNoise(vP * 0.42 - vC.w);
        vec3 up = vec3(0.0, 1.0, 0.0), c = vec3(0.0), glow = vec3(0.0);
        float a = 0.0;
        if (f < 0.5) {
          // Flame: soot, with embers that breathe in its cracks
          a = far * smoothstep(0.3, 0.6, n.r + far * 0.3) * 0.6;
          c = vec3(0.012, 0.008, 0.006);
          glow = vec3(1.3, 0.26, 0.03) * smoothstep(0.6, 0.9, fine.b) * far * (0.45 + 0.4 * sin(t * 3.0 + n.g * 9.0));
        } else if (f < 1.5) {
          // Tide: wet ground, and ripples that run out from the feet
          float q = r + (n.r - 0.5) * 0.12;
          float wave = sin(q * 26.0 - t * 6.0);
          float crest = smoothstep(0.7, 1.0, wave) * smoothstep(0.35, 0.6, n.g + 0.2) * smoothstep(0.12, 0.3, r);
          a = far * (0.34 + 0.4 * crest);
          c = ebLit(mix(vec3(0.02, 0.05, 0.055), vec3(0.5, 0.68, 0.72), crest), up);
        } else if (f < 2.5) {
          // Stone: the ground has cracked under the weight, and lies in dust
          float crack = smoothstep(0.66, 0.86, fine.b) * far;
          float dust = far * smoothstep(0.35, 0.75, n.r) * 0.4;
          a = max(crack * 0.8, dust);
          c = mix(ebLit(vec3(0.42, 0.35, 0.26), up), vec3(0.018, 0.014, 0.01), crack);
        } else {
          // Gale: dust drawn round in streaks
          float turn = atan(vP.y, vP.x + 1e-5) / 6.28319;
          vec2 s = ebStreak(vec2(turn + r * 0.35 - t * 0.35, 0.0), vec2(r * 0.55, vC.w));
          a = (s.x * 0.22 + s.y * 0.3) * far * smoothstep(0.1, 0.35, r);
          c = ebLit(vec3(0.72, 0.74, 0.7), up);
        }
        a *= k;
        gl_FragColor = vec4(c, 1.0);
        ${OUT}
        gl_FragColor = vec4(gl_FragColor.rgb * a + glow * k, a);
      }`,
  })
  return new Batch(scene, g, m, BODIES, ['iA', 'iB', 'iC'], 2)
}

const EL: Record<ElementId, number> = { fire: 0, water: 1, earth: 2, air: 3 }

export class Looks {
  private readonly shared = waterShared()
  private readonly water: Batch
  private readonly rock: Batch
  private readonly wind: Batch
  private readonly flame: Batch
  private readonly ground: Batch
  /** all five, in the order they are flushed, and what of each goes to the card */
  readonly all: readonly Batch[]
  private readonly sent: readonly (readonly THREE.BufferAttribute[])[]
  /** Reduce Motion: what goes round goes slowly */
  calm = false
  private clock = 0

  constructor(scene: THREE.Scene) {
    this.water = strandBatch(scene, this.shared, BODIES * LOOK.water.strands)
    this.rock = rocks(scene)
    this.wind = winds(scene)
    this.flame = flames(scene)
    this.ground = grounds(scene)
    this.all = [this.ground, this.rock, this.flame, this.wind, this.water]
    // (they stay in the scene, empty: hidden, their shaders would be made at the first Awakening)
    for (const b of this.all) {
      b.mesh.name = 'awakened-in-sight'
      b.mesh.visible = true
    }
    this.sent = this.all.map((b) => Object.values(b.mesh.geometry.attributes).filter((a) => (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) as THREE.BufferAttribute[])
  }

  begin(dt: number): void {
    this.clock = (this.clock + dt) % 600
    this.shared.uTime.value = this.clock
    for (let i = 0; i < 5; i++) this.all[i].count = 0
  }

  body(b: Body, chance: number): void {
    const t = this.calm ? b.t * 0.4 : b.t
    const g = this.ground.take() * 4
    if (g < 0) return
    // (straight into the arrays, here and below: a fraction handed to `Batch.set` may be put on the heap, dozens a tick)
    const { iA, iB, iC } = this.ground.data
    iA[g] = b.x
    iA[g + 1] = b.ground + 0.05
    iA[g + 2] = b.z
    iA[g + 3] = LOOK.ground / 2
    iB[g] = b.tilt.x
    iB[g + 1] = b.tilt.y
    iB[g + 2] = b.tilt.z
    iB[g + 3] = b.tilt.w
    iC[g] = EL[b.el]
    iC[g + 1] = b.level * b.near
    iC[g + 2] = t
    iC[g + 3] = chance
    if (b.el === 'water') this.strands(b, t, chance)
    else if (b.el === 'earth') this.stones(b, t, chance)
    else {
      const air = b.el === 'air'
      const on = air ? this.wind : this.flame
      const n = air ? LOOK.wind.streaks : 1
      const lean = air ? 1 : LOOK.fire.lean
      const hx = hangs(b.vx, 1) * lean
      const hz = hangs(b.vz, 1) * lean
      for (let k = 0; k < n; k++) {
        const i = on.take()
        if (i < 0) return
        const { iA, iB } = on.data
        const o = i * 4
        iA[o] = b.x
        iA[o + 1] = b.y
        iA[o + 2] = b.z
        iA[o + 3] = t
        iB[o] = b.level
        iB[o + 1] = hx
        iB[o + 2] = hz
        iB[o + 3] = chance + k
      }
    }
  }

  // (Not `Batch.flush`: it names the rows to send, which makes a new list for each array each tick. These are a kilobyte whole.)
  end(): void {
    for (let i = 0; i < 5; i++) {
      const b = this.all[i]
      ;(b.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = b.count
      if (!b.count) continue
      const sent = this.sent[i]
      for (let k = 0; k < sent.length; k++) sent[k].needsUpdate = true
    }
  }

  private strands(b: Body, t: number, chance: number): void {
    const W = LOOK.water
    const w = this.water
    const grown = clamp01(b.t / 0.6)
    const flare = Math.max(0, b.level - 1)
    const { iP0, iP1, iP2, iP3, iF, iS } = w.data
    const hx = hangs(b.vx, 1)
    const hz = hangs(b.vz, 1)
    for (let k = 0; k < W.strands; k++) {
      const i = w.take() * 4
      if (i < 0) return
      const tall = W.top - k * 0.2 - W.foot
      const foot = b.y + W.foot
      // up through the body's middle; the strand winds round that line, whose top hangs back
      iP0[i] = b.x
      iP0[i + 1] = foot
      iP0[i + 2] = b.z
      iP0[i + 3] = (chance + k / W.strands) % 1
      iP1[i] = b.x + hx * 0.11
      iP1[i + 1] = foot + tall * 0.33
      iP1[i + 2] = b.z + hz * 0.11
      iP1[i + 3] = W.thick * (1 + flare * 0.5)
      iP2[i] = b.x + hx * 0.45
      iP2[i + 1] = foot + tall * 0.67
      iP2[i + 2] = b.z + hz * 0.45
      iP2[i + 3] = W.thick * 0.7
      iP3[i] = b.x + hx
      iP3[i + 1] = foot + tall
      iP3[i + 2] = b.z + hz
      iP3[i + 3] = 3.4 // (metres of water in it: how close its ripples are)
      // (from a little above nought: a strand with a thin tail, not one poured from a spring)
      const from = 0.1 + 0.06 * Math.sin(t * 1.3 + k * 2.1)
      iF[i] = from
      iF[i + 1] = from + (0.88 - from) * grown
      iF[i + 2] = W.foam + flare * 0.4
      iF[i + 3] = clamp01(b.level * 1.15)
      iS[i] = W.speed
      iS[i + 1] = 0.12
      iS[i + 2] = W.around * (1 + flare * 0.15) * (0.9 + 0.1 * k)
      iS[i + 3] = W.turns
    }
  }

  private stones(b: Body, t: number, chance: number): void {
    const R = LOOK.rock
    // out of the ground as it begins; a blow throws them out a little, the last seconds let them sag
    const up = clamp01(b.t / 0.55)
    const rise = up * up * (3 - 2 * up) * (0.78 + 0.22 * clamp01(b.level))
    const out = 1 + Math.max(0, b.level - 1) * 0.35
    const { iA, iB, iC } = this.rock.data
    const hx = hangs(b.vx, 1)
    const hz = hangs(b.vz, 1)
    for (let k = 0; k < R.pieces; k++) {
      const i = this.rock.take() * 4
      if (i < 0) return
      const o = k * STONE
      const share = stones[o + 1]
      const h = stones[o + 2]
      const bob = stones[o + 5]
      const a = stones[o] + chance * TAU + t * R.turn * (1.15 - share * 0.4)
      const d = (R.near + (R.far - R.near) * share) * out
      const back = (h / 1.65) * (h / 1.65)
      iA[i] = b.x + Math.cos(a) * d + hx * back
      iA[i + 1] = b.y - 0.2 + (h + 0.2 + 0.05 * Math.sin(t * 1.7 + bob)) * rise
      iA[i + 2] = b.z + Math.sin(a) * d + hz * back
      iA[i + 3] = stones[o + 3]
      iB[i] = Math.sin(bob) * 0.8
      iB[i + 1] = 0.6
      iB[i + 2] = Math.cos(bob) * 0.8
      iB[i + 3] = t * stones[o + 4] + bob
      iC[i] = 1.15
      iC[i + 1] = 0.72 + 0.2 * share
      iC[i + 2] = 0.95
      iC[i + 3] = share
    }
  }

  dispose(): void {
    for (const b of this.all) {
      b.mesh.removeFromParent()
      b.mesh.geometry.dispose()
      ;(b.mesh.material as THREE.Material).dispose()
    }
  }
}
