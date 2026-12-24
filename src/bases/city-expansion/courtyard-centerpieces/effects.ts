// What moves by itself on the graphics card: falling water, flames, breaths of wind, and everything that flies about.
// Nothing here is touched again after it is built: the shaders read the time. Each function is one mesh, one draw call.
import * as THREE from 'three'
import type { Rng } from '../../core/index.ts'
import { OUT, OUT_LIGHT, type Palette } from './materials.ts'

const TAU = Math.PI * 2

/** Cards are moved in the shader, so three.js cannot know how far they reach: this ball is what is culled by. */
function reach(g: THREE.BufferGeometry, r: number, h: number): void {
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h / 2, 0), Math.hypot(r, h / 2))
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material, name: string, order = 1): THREE.Mesh {
  const out = new THREE.Mesh(g, m)
  out.name = name
  out.renderOrder = order
  return out
}

// ---------- water ----------

/** Water coming over an edge all round: from `[r, y]` it springs out by `throw_` metres and falls to `floor`. */
export interface Fall { r: number; y: number; floor: number; throw_: number }
/** A jet from `from` to `to`, `rise` metres over the higher of the two. */
export interface Jet { from: THREE.Vector3; to: THREE.Vector3; rise: number; radius: number }

/** All falling water of a fountain as one mesh. uv: metres across, 0..1 down; `aFlow`: metres of the fall, speed, kind. */
export function waterworks(p: Palette, falls: readonly Fall[], jets: readonly Jet[], around: number): THREE.Mesh {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const flow: number[] = []
  const idx: number[] = []
  const grid = (rows: number, cols: number, at: (i: number, j: number) => { p: THREE.Vector3; n: THREE.Vector3; u: number; v: number }, long: number, kind: number): void => {
    const base = pos.length / 3
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const q = at(i / rows, j / cols)
      pos.push(q.p.x, q.p.y, q.p.z)
      nor.push(q.n.x, q.n.y, q.n.z)
      uv.push(q.u, q.v)
      flow.push(long, kind)
    }
    const w = cols + 1
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const a = base + i * w + j
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
    }
  }
  for (const f of falls) {
    const h = f.y - f.floor
    const metres = Math.max(3, Math.round(f.r * TAU))
    grid(8, around, (i, j) => {
      const a = j * TAU
      const r = f.r + f.throw_ * Math.sqrt(i)
      return {
        p: new THREE.Vector3(Math.sin(a) * r, f.y - h * i, Math.cos(a) * r),
        n: new THREE.Vector3(Math.sin(a), 0.25, Math.cos(a)).normalize(), u: j * metres, v: i,
      }
    }, h, 0)
  }
  for (const w of jets) {
    const top = Math.max(w.from.y, w.to.y) + w.rise
    // a thrown thing: up for as long as sqrt(climb), down for sqrt(drop)
    const [up, down] = [Math.sqrt(top - w.from.y), Math.sqrt(top - w.to.y)]
    const at = (t: number): THREE.Vector3 => {
      const s = t * (up + down) - up
      return new THREE.Vector3(w.from.x + (w.to.x - w.from.x) * t, top - s * s, w.from.z + (w.to.z - w.from.z) * t)
    }
    const flat = new THREE.Vector3(w.to.x - w.from.x, 0, w.to.z - w.from.z).normalize()
    const side = new THREE.Vector3(flat.z, 0, -flat.x)
    const long = w.from.distanceTo(w.to) + w.rise * 2
    grid(16, 7, (i, j) => {
      const c = at(i)
      const d = at(Math.min(1, i + 0.02)).sub(at(Math.max(0, i - 0.02))).normalize()
      const over = new THREE.Vector3().crossVectors(d, side).normalize()
      const a = j * TAU
      const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(over, Math.sin(a))
      return { p: c.addScaledVector(n, w.radius * (0.8 + 1.5 * i * i)), n, u: j * 1.0 + w.from.x, v: i }
    }, long, 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2))
  g.setIndex(idx)
  const m = p.thin('water', `
    attribute vec2 aFlow;
    varying vec2 vUv; varying vec2 vFlow; varying vec3 vN; varying vec3 vEye;
    void main() {
      vUv = uv; vFlow = aFlow;
      vec3 q = position + normal * 0.035 * sin(uv.x * 5.0 + uv.y * 9.0 - uTime * 7.0) * uv.y;
      vec4 mvPosition = modelViewMatrix * vec4(q, 1.0);
      vN = normalize(normalMatrix * normal); vEye = -mvPosition.xyz;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, `
    varying vec2 vUv; varying vec2 vFlow; varying vec3 vN; varying vec3 vEye;
    void main() {
      // falling water draws out: the further down, the quicker it runs
      float run = sqrt(vUv.y * vFlow.x + 0.05) * 0.62 - uTime * 0.9;
      float s1 = texture2D(uNoise, vec2(vUv.x * 0.5, run * 0.34)).r;
      float s2 = texture2D(uNoise, vec2(vUv.x * 1.5 + 0.3, run * 0.8 + 0.4)).b;
      float jet = vFlow.y;
      float strand = s1 * 0.62 + s2 * 0.5;
      // a sheet at the lip, torn into strands on its way down
      float body = smoothstep(mix(0.16, 0.5, vUv.y), mix(0.42, 0.78, vUv.y), strand);
      body = mix(body, smoothstep(0.1 + 0.32 * vUv.y, 0.5 + 0.2 * vUv.y, strand), jet);
      float rim = pow(1.0 - abs(dot(normalize(vEye), normalize(vN))), 2.0);
      float foam = smoothstep(0.62, 0.92, strand + 0.22 * vUv.y * vUv.y);
      vec3 col = mix(vec3(0.1, 0.4, 0.62), vec3(0.42, 0.76, 0.93), strand);
      col = mix(col, vec3(0.92, 0.98, 1.0), clamp(foam + rim * 0.35, 0.0, 1.0));
      col *= mix(vec3(0.16, 0.34, 0.6), vec3(1.0), uDay);
      col += vec3(0.02, 0.16, 0.3) * (1.0 - uDay) * body;
      float a = body * mix(0.5, 0.92, clamp(foam + rim * 0.6, 0.0, 1.0));
      a *= smoothstep(0.0, 0.03, vUv.y) * (1.0 - 0.7 * smoothstep(0.86, 1.0, vUv.y));
      gl_FragColor = vec4(col, a);
      ${OUT}
    }`)
  return mesh(g, m, 'falling-water', 2)
}

/** Rings of cold light that run outward over the ground round the fountain, from `r0` to `r1`. */
export function mistRings(p: Palette, r0: number, r1: number, y: number, color: number): THREE.Mesh {
  const g = new THREE.RingGeometry(r0, r1, 72, 3).rotateX(-Math.PI / 2).translate(0, y, 0)
  const m = p.thin('rings', `
    varying vec3 vP;
    void main() {
      vP = position;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, `
    uniform vec2 uR; uniform vec3 uColor; varying vec3 vP;
    void main() {
      float r = length(vP.xz);
      vec4 n = texture2D(uNoise, vP.xz * 0.09 + uTime * vec2(0.012, -0.017));
      vec4 n2 = texture2D(uNoise, vP.xz * 0.23 - uTime * vec2(0.02, 0.013));
      float k = (r - uR.x) / (uR.y - uR.x);
      float wave = fract(k * 1.6 + (n.r - 0.5) * 0.5 - uTime * 0.16);
      float ring = smoothstep(0.0, 0.5, wave) * (1.0 - smoothstep(0.55, 0.78, wave));
      float fade = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.45, 1.0, k));
      float veil = smoothstep(0.3, 0.85, n.a * 0.6 + n2.r * 0.5);
      gl_FragColor = vec4(uColor * mix(1.0, 0.8, uDay), fade * (ring * 0.5 + 0.2) * veil * mix(0.95, 0.7, uDay));
      ${OUT_LIGHT}
    }`, { uR: { value: new THREE.Vector2(r0, r1) }, uColor: { value: new THREE.Color(color) } }, true)
  return mesh(g, m, 'mist-rings', 1)
}

// ---------- fire ----------

/** One tongue: where it stands, how wide and high. */
export interface Tongue { x: number; y: number; z: number; w: number; h: number }

/** Flames: upright cards that turn to the camera, each eaten out of a rolling noise so none has an outline of its own. */
export function flames(p: Palette, rnd: Rng, tongues: readonly Tongue[], r: number, h: number): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry()
  const card = new THREE.PlaneGeometry(1, 1, 1, 1)
  g.index = card.index
  g.setAttribute('position', card.getAttribute('position'))
  g.setAttribute('uv', card.getAttribute('uv'))
  g.setAttribute('iAt', new THREE.InstancedBufferAttribute(new Float32Array(tongues.flatMap((t) => [t.x, t.y, t.z, rnd()])), 4))
  g.setAttribute('iSize', new THREE.InstancedBufferAttribute(new Float32Array(tongues.flatMap((t) => [t.w, t.h])), 2))
  g.instanceCount = tongues.length
  reach(g, r, h)
  const m = p.thin('flame', `
    attribute vec4 iAt; attribute vec2 iSize;
    varying vec2 vQ; varying float vSeed;
    void main() {
      vSeed = iAt.w;
      vQ = vec2(position.x * 2.0, position.y + 0.5);
      vec3 at = (modelMatrix * vec4(iAt.xyz, 1.0)).xyz;
      float size = length(modelMatrix[0].xyz);
      vec2 flat2 = normalize(cameraPosition.xz - at.xz + 1e-4);
      vec3 right = vec3(flat2.y, 0.0, -flat2.x);
      float tall = iSize.y * (0.9 + 0.14 * sin(uTime * 2.9 + iAt.w * 40.0));
      vec3 w = at + (right * position.x * iSize.x + vec3(0.0, vQ.y * tall, 0.0)) * size;
      // seen from above it leans back, so it never thins to a line
      w += vec3(-flat2.x, 0.0, -flat2.y) * vQ.y * tall * size * 0.45 * smoothstep(0.3, 1.0, normalize(cameraPosition - at).y);
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    }`, `
    varying vec2 vQ; varying float vSeed;
    void main() {
      float y = vQ.y;
      vec2 s = vec2(vSeed * 7.3, vSeed * 3.1);
      float t = uTime * (0.62 + vSeed * 0.2);
      float bend = texture2D(uNoise, vec2(vQ.x * 0.12, y * 0.32 - t * 0.7) + s).r - 0.5;
      float x = vQ.x + bend * 1.5 * y;
      float big = texture2D(uNoise, vec2(x * 0.24, y * 0.36 - t * 0.95) + s.yx).r;
      float lick = texture2D(uNoise, vec2(x * 0.62 + bend, y * 0.62 - t * 1.7) + s).a;
      float wide = 0.78 * pow(1.0 - y, 0.62) + 0.06;
      float core = 1.0 - abs(x) / wide;
      float heat = core * 0.95 + (big - 0.5) * 1.25 + (lick - 0.5) * 0.95 - y * 0.72 + 0.16;
      float a = smoothstep(0.03, 0.34, heat) * smoothstep(0.0, 0.1, y) * (1.0 - smoothstep(0.78, 1.0, y)) * smoothstep(1.0, 0.8, abs(vQ.x));
      vec3 col = mix(vec3(0.5, 0.03, 0.005), vec3(1.35, 0.25, 0.02), smoothstep(0.05, 0.5, heat));
      col = mix(col, vec3(2.1, 0.86, 0.12), smoothstep(0.45, 0.95, heat));
      col = mix(col, vec3(2.6, 1.8, 0.75), smoothstep(1.0, 1.55, heat));
      // it covers what is behind it and shines on top of that, so it reads against a bright sky too
      gl_FragColor = vec4(col, a);
      ${OUT_LIGHT}
      gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.72);
    }`)
  m.blending = THREE.CustomBlending
  m.blendSrc = THREE.OneFactor
  m.blendDst = THREE.OneMinusSrcAlphaFactor
  return mesh(g, m, 'flames', 4)
}

/** Hot air over a fire: pale threads that waver upward. The bending of the picture itself is the game's own pass (`heat`). */
export function shimmer(p: Palette, r0: number, r1: number, y0: number, y1: number): THREE.Mesh {
  const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, 28, 6, true).translate(0, (y0 + y1) / 2, 0)
  const m = p.thin('shimmer', `
    varying vec2 vUv; varying vec3 vN; varying vec3 vEye;
    void main() {
      vUv = uv;
      vec3 q = position;
      q.xz *= 1.0 + 0.07 * sin(uv.y * 11.0 - uTime * 4.3 + uv.x * 12.566);
      vec4 mv = modelViewMatrix * vec4(q, 1.0);
      vN = normalize(normalMatrix * normal); vEye = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`, `
    varying vec2 vUv; varying vec3 vN; varying vec3 vEye;
    void main() {
      float w = texture2D(uNoise, vec2(vUv.x * 2.0, vUv.y * 0.5 - uTime * 0.42)).r - 0.5;
      float n = texture2D(uNoise, vec2(vUv.x * 4.0 + w * 0.9, vUv.y * 0.9 - uTime * 0.75)).g;
      float thread = pow(1.0 - smoothstep(0.0, 0.3, n), 2.0);
      float a = thread * pow(abs(dot(vN, vEye)), 1.6) * smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
      gl_FragColor = vec4(vec3(1.0, 0.72, 0.42), a * 0.16);
      ${OUT_LIGHT}
    }`, {}, true)
  return mesh(g, m, 'shimmer', 5)
}

// ---------- wind ----------

/** A breath that winds upward: from `y0` to `y1`, `r0` to `r1` out, `turns` round, starting at `a`. */
export interface Breath { a: number; r0: number; r1: number; y0: number; y1: number; turns: number; w: number }

/** Ribbons of moving air, all in one mesh: pale streaks that run up along them and are gone. */
export function breezes(p: Palette, list: readonly Breath[], cuts: number): THREE.Mesh {
  const pos: number[] = []
  const uv: number[] = []
  const seed: number[] = []
  const idx: number[] = []
  list.forEach((b, k) => {
    const base = pos.length / 3
    for (let i = 0; i <= cuts; i++) {
      const t = i / cuts
      const a = b.a + b.turns * TAU * t
      const r = b.r0 + (b.r1 - b.r0) * t + 0.35 * Math.sin(t * 9 + k * 2)
      const y = b.y0 + (b.y1 - b.y0) * t ** 1.15
      const w = b.w * (0.35 + Math.sin(Math.PI * t) * 0.65)
      // it lies half on edge, so it shows from the side and from below
      for (const s of [-1, 1]) {
        pos.push(Math.sin(a) * (r + s * w * 0.4), y + s * w * 0.8, Math.cos(a) * (r + s * w * 0.4))
        uv.push(t, (s + 1) / 2)
        seed.push(k * 0.371)
      }
      if (i < cuts) idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2)
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1))
  g.setIndex(idx)
  const m = p.thin('breeze', `
    attribute float aSeed; varying vec2 vUv; varying float vSeed;
    void main() {
      vUv = uv; vSeed = aSeed;
      vec3 q = position;
      q.y += 0.16 * sin(uv.x * 14.0 - uTime * 2.1 + aSeed * 20.0);
      vec4 mvPosition = modelViewMatrix * vec4(q, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, `
    varying vec2 vUv; varying float vSeed;
    void main() {
      float along = vUv.x * 1.7 - uTime * 0.24 + vSeed * 5.0;
      float n = texture2D(uNoise, vec2(along * 0.33, vUv.y * 0.42 + vSeed)).r;
      float fine = texture2D(uNoise, vec2(along * 0.16 + 0.4, vUv.y * 2.1 + vSeed * 3.0)).b;
      float gust = smoothstep(0.0, 0.3, fract(along)) * (1.0 - smoothstep(0.35, 0.95, fract(along)));
      float edge = sin(3.14159 * vUv.y);
      float a = edge * edge * gust * smoothstep(0.32, 0.78, n * 0.5 + fine * 0.6) * smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
      gl_FragColor = vec4(mix(vec3(0.3, 0.38, 0.5), vec3(0.96, 0.98, 1.0), uDay), a * 0.62);
      ${OUT}
    }`)
  return mesh(g, m, 'breezes', 3)
}

// ---------- everything that flies ----------

export type MoteKind = 'spray' | 'mist' | 'ember' | 'smoke' | 'leaf' | 'grit'

/** One mote: where it starts, how it sets off (`leaf`, `ember`: turns a second, rise, metres out), how big, how long. */
export interface Mote { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; life: number }

const MOVE: Readonly<Record<MoteKind, string>> = {
  // thrown and falling
  spray: 'q += iGo.xyz * t; q.y -= 4.9 * t * t; size *= 1.0 - 0.4 * k;',
  // a cold bank that creeps outward and spreads
  mist: 'q += iGo.xyz * t; q.y += 0.25 * sin(t * 0.7 + seed * 30.0); size *= 0.55 + 1.1 * k;',
  // carried round and up by the draught, wider as it cools
  ember: `float a = seed * 6.2832 + iGo.x * t + 0.7 * sin(t * 1.7 + seed * 50.0); float r = iGo.z * (0.35 + 1.05 * k) + 0.18 * sin(t * 5.0 + seed * 90.0);
    q += vec3(sin(a) * r, iGo.y * t * (1.0 - 0.25 * k), cos(a) * r); size *= (1.0 - 0.75 * k) * (0.75 + 0.25 * sin(t * 17.0 + seed * 70.0));`,
  smoke: 'q += iGo.xyz * t; q.x += 0.12 * t * t; size *= 0.5 + 1.5 * k;',
  leaf: `float a = seed * 6.2832 + iGo.x * t * (1.0 + 0.3 * sin(seed * 40.0)); float r = iGo.z * (1.0 - 0.4 * k) + 0.5 * sin(t * 1.3 + seed * 60.0);
    q += vec3(sin(a) * r, iGo.y * t + 0.3 * sin(t * 2.1 + seed * 20.0), cos(a) * r); spin = t * (2.0 + 3.0 * seed); squash = 0.25 + 0.75 * abs(sin(t * 3.1 + seed * 30.0));`,
  grit: 'q += iGo.xyz * t; q.y -= 0.6 * t * t; q.xz += 0.12 * vec2(sin(t * 1.1 + seed * 50.0), cos(t * 0.9 + seed * 35.0));',
}

const LOOK: Readonly<Record<MoteKind, string>> = {
  spray: 'col = vec3(0.86, 0.95, 1.0) * light; a = smoothstep(1.0, 0.35, d) * 0.75 * (1.0 - vK * vK);',
  mist: 'col = mix(vec3(0.1, 0.3, 0.52), vec3(0.8, 0.92, 1.0), uDay); a = smoothstep(1.0, 0.0, d) * smoothstep(0.25, 0.8, n) * 0.2 * sin(3.1416 * vK);',
  ember: 'col = mix(vec3(4.2, 1.9, 0.5), vec3(1.9, 0.25, 0.02), vK); a = pow(max(0.0, 1.0 - d), 1.5) * (1.0 - vK * vK) * smoothstep(0.0, 0.06, vK);',
  smoke: 'col = mix(vec3(0.20, 0.17, 0.155), vec3(0.4, 0.37, 0.35), vK) * light; a = smoothstep(1.0, 0.1, d) * smoothstep(0.25, 0.75, n) * 0.3 * sin(3.1416 * pow(vK, 0.7));',
  leaf: `col = mix(vec3(0.62, 0.36, 0.08), vec3(0.42, 0.5, 0.14), fract(vSeed * 7.0)) * light;
    a = smoothstep(0.02, -0.02, abs(vQ.x) - 0.42 * (1.0 - vQ.y * vQ.y)) * smoothstep(0.0, 0.08, vK) * (1.0 - smoothstep(0.85, 1.0, vK));`,
  grit: 'col = mix(vec3(0.42, 0.40, 0.34), vec3(0.25, 0.9, 0.3) * 1.6, step(0.72, vSeed)) * mix(light, vec3(1.0), step(0.72, vSeed)); a = smoothstep(1.0, 0.4, d) * 0.8 * sin(3.1416 * vK);',
}

/** Cards that turn to the camera and live over and over: `k` 0..1 is each one's age. */
export function motes(p: Palette, kind: MoteKind, rnd: Rng, list: readonly Mote[], r: number, h: number): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry()
  const card = new THREE.PlaneGeometry(2, 2)
  g.index = card.index
  g.setAttribute('position', card.getAttribute('position'))
  g.setAttribute('iAt', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((m) => [m.x, m.y, m.z, rnd()])), 4))
  g.setAttribute('iGo', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((m) => [m.vx, m.vy, m.vz, m.life])), 4))
  g.setAttribute('iBig', new THREE.InstancedBufferAttribute(new Float32Array(list.map((m) => m.size)), 1))
  g.instanceCount = list.length
  reach(g, r, h)
  const m = p.thin(`mote-${kind}`, `
    attribute vec4 iAt; attribute vec4 iGo; attribute float iBig;
    varying vec2 vQ; varying float vK; varying float vSeed;
    void main() {
      float seed = iAt.w;
      float k = fract(uTime / iGo.w + seed * 13.7);
      float t = k * iGo.w, size = iBig, spin = seed * 6.2832, squash = 1.0;
      vec3 q = iAt.xyz;
      ${MOVE[kind]}
      vK = k; vSeed = seed; vQ = position.xy;
      vec4 mvPosition = modelViewMatrix * vec4(q, 1.0);
      float c = cos(spin), s = sin(spin);
      vec2 o = vec2(position.x * squash, position.y) * size * length(modelMatrix[0].xyz);
      mvPosition.xy += vec2(c * o.x - s * o.y, s * o.x + c * o.y);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`, `
    varying vec2 vQ; varying float vK; varying float vSeed;
    void main() {
      float d = length(vQ), a = 0.0;
      vec3 col = vec3(0.0), light = mix(vec3(0.12, 0.16, 0.26), vec3(1.0), uDay);
      float n = texture2D(uNoise, vQ * 0.16 + vSeed * vec2(3.1, 5.7) + vK * 0.12).r;
      ${LOOK[kind]}
      if (a < 0.004) discard;
      gl_FragColor = vec4(col, a);
      ${kind === 'ember' ? OUT_LIGHT : OUT}
    }`, {}, kind === 'ember')
  return mesh(g, m, `motes-${kind}`, kind === 'smoke' ? 3 : 5)
}
