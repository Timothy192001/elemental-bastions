// The big element blasts (Tim, 13 Dec: element moves "much bigger, more powerful looking and more distinct"):
// every technique, skill move and Element Shot that lands sets one off, shaped by its element (move-power.ts):
// a ground ring, a column (fire's flame pillar, water's crown, earth's dust wall, air's spinning funnel) and, for
// fire and water, a flash ball. Pooled meshes built once; one shader family (one program per blend), uniforms per
// mesh; no lights (the light count never changes mid-match). Particles still come from the element visuals.
//
// `setImpacts` is called by TechniqueVisuals (built in game.ts); the runners and element visuals call `blast()`,
// which does nothing until then (and in node tests).
import * as THREE from 'three'
import { BLAST_SIZE, blastAt, powerBoost, type BlastLook, type PowerEl } from './move-power.ts'
import { surfaceAt } from './terrain.ts'

const POOL = 10

const COLORS: Record<PowerEl, [number, number, number]> = {
  // core, body, edge
  fire: [0xfff4c0, 0xff8a18, 0xd03a00],
  water: [0xffffff, 0x8fe6ff, 0x1c78d0],
  earth: [0xfff0d4, 0xd8b585, 0x8c6a46],
  air: [0xffffff, 0xe2fbf6, 0x9ad8ce],
}
// how strongly each part shows (air is wind: fainter, but still there)
const STRENGTH: Record<PowerEl, number> = { fire: 1.15, water: 1, earth: 1.1, air: 0.6 }
const EL_ID: Record<PowerEl, number> = { fire: 0, water: 1, earth: 2, air: 3 }

const NOISE = /* glsl */ `
  float ebH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float ebN(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(ebH(i), ebH(i + vec2(1, 0)), f.x), mix(ebH(i + vec2(0, 1)), ebH(i + vec2(1, 1)), f.x), f.y);
  }
  float ebF(vec2 p) { return ebN(p) * 0.55 + ebN(p * 2.1 + 3.7) * 0.3 + ebN(p * 4.3 + 7.1) * 0.15; }
`

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying float vFace;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vFace = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }`

// uPart: 0 ring, 1 column, 2 flash
const FRAG = /* glsl */ `
  uniform float uPart;
  uniform float uEl;
  uniform float uAlpha;
  uniform float uTime;
  uniform float uWidth;
  uniform float uSeed;
  uniform vec3 uCore;
  uniform vec3 uBody;
  uniform vec3 uEdge;
  varying vec2 vUv;
  varying float vFace;
  ${NOISE}
  void main() {
    float a = 0.0;
    float heat = 0.0;
    if (uPart < 0.5) {
      // ring on the ground: a ragged band at the rim, a faint fill inside
      vec2 p = vUv * 2.0 - 1.0;
      float d = length(p);
      float ang = atan(p.y, p.x);
      float rag = ebF(vec2(ang * 3.0 + uSeed, uTime * 2.0)) * 0.22;
      float w = uWidth * (0.7 + rag * 2.0);
      float band = smoothstep(1.0 - w, 1.0 - w * 0.35, d + rag * 0.3) * (1.0 - smoothstep(0.93, 1.0, d + rag * 0.12));
      float fill = (1.0 - smoothstep(0.0, 1.0, d)) * 0.18;
      a = band + fill;
      heat = band * (1.0 - smoothstep(0.6, 1.0, d - w));
    } else if (uPart < 1.5) {
      // column: streaks racing up (fire, water), rolling dust (earth), slanted wind lines (air)
      // round the column the noise wraps (no seam): x and y of a circle, slid along by height and time
      float ang = vUv.x * 6.2832;
      float k = 1.1;
      float slide = vUv.y * 2.5 - uTime * 3.0;
      if (uEl > 2.5) { ang += vUv.y * 2.4 - uTime * 5.0; k = 1.3; slide = vUv.y * 1.5; }
      else if (uEl > 1.5) { k = 0.7; slide = vUv.y * 1.6 - uTime * 0.8; }
      vec2 st = vec2(cos(ang), sin(ang)) * k + vec2(uSeed, slide);
      float n = ebF(st + vec2(slide * 0.7, 0.0));
      float streak = uEl > 2.5 ? smoothstep(0.42, 0.72, ebF(st * 1.6 + vec2(0.0, slide))) : smoothstep(0.25, 0.85, n);
      float up = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.45 + n * 0.45, 1.0, vUv.y));
      float rim = uEl > 0.5 && uEl < 1.5 ? 0.55 + 0.45 * (1.0 - vFace) : 0.35 + 0.65 * vFace;
      if (uEl > 1.5 && uEl < 2.5) {
        // dust has no edge: it thins out to nothing at its sides, its foot and its torn top
        rim = smoothstep(0.08, 0.8, vFace) * 0.8;
        up = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.2 + n * 0.5, 0.55 + n * 0.45, vUv.y));
      }
      a = streak * up * rim;
      heat = (1.0 - vUv.y) * streak;
    } else {
      // flash: bright middle, soft edge
      float c = pow(vFace, 1.6);
      a = c * (0.6 + 0.4 * ebF(vUv * 6.0 + uTime * 4.0));
      heat = c;
    }
    vec3 col = mix(uEdge, uBody, smoothstep(0.0, 0.5, heat));
    col = mix(col, uCore, smoothstep(0.55, 1.0, heat));
    a *= uAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  }`

function partMaterial(el: PowerEl, part: number, width: number): THREE.ShaderMaterial {
  const [core, body, edge] = COLORS[el]
  return new THREE.ShaderMaterial({
    uniforms: {
      uPart: { value: part },
      uEl: { value: EL_ID[el] },
      uAlpha: { value: 0 },
      uTime: { value: 0 },
      uWidth: { value: width },
      uSeed: { value: Math.random() * 50 },
      uCore: { value: new THREE.Color(core) },
      uBody: { value: new THREE.Color(body) },
      uEdge: { value: new THREE.Color(edge) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    // earth is dust: it hides what is behind it rather than glowing
    blending: el === 'earth' ? THREE.NormalBlending : THREE.AdditiveBlending,
  })
}

interface Blast {
  el: PowerEl
  group: THREE.Group
  ring: THREE.Mesh
  col: THREE.Mesh
  flash: THREE.Mesh
  ringM: THREE.ShaderMaterial
  colM: THREE.ShaderMaterial
  flashM: THREE.ShaderMaterial
  t: number
  size: number
  /** share of the flash ball's size (melee hits keep it small so the fighters still show) */
  flashK: number
  used: boolean
}

export class ImpactVisuals {
  private pools: Record<PowerEl, Blast[]> = { fire: [], water: [], earth: [], air: [] }
  private look: BlastLook = { ringR: 0, ringA: 0, colH: 0, colR: 0, colA: 0, spin: 0, flashR: 0, flashA: 0, done: true }
  private time = 0
  /** blasts set off (the test hook) */
  made = 0

  constructor(scene: THREE.Scene) {
    const plane = new THREE.PlaneGeometry(2, 2)
    plane.rotateX(-Math.PI / 2)
    const ball = new THREE.IcosahedronGeometry(1, 2)
    for (const el of Object.keys(this.pools) as PowerEl[]) {
      // each element's column is its own shape: radius 1 at the foot, `flare` at the top
      const flare = { fire: 0.55, water: 2.6, earth: 1.5, air: 0.35 }[el]
      const cyl = new THREE.CylinderGeometry(flare, 1, 1, 28, 6, true)
      cyl.translate(0, 0.5, 0)
      const width = { fire: 0.32, water: 0.22, earth: 0.42, air: 0.14 }[el]
      for (let i = 0; i < POOL / 2 + (el === 'fire' || el === 'earth' ? 1 : 0); i++) {
        const ringM = partMaterial(el, 0, width)
        const colM = partMaterial(el, 1, width)
        const flashM = partMaterial(el, 2, width)
        const ring = new THREE.Mesh(plane, ringM)
        const col = new THREE.Mesh(cyl, colM)
        const flash = new THREE.Mesh(ball, flashM)
        ring.renderOrder = col.renderOrder = flash.renderOrder = 3
        const group = new THREE.Group()
        group.add(ring, col, flash)
        group.visible = false
        for (const m of [ring, col, flash]) {
          m.frustumCulled = false
          m.castShadow = false
          m.receiveShadow = false
        }
        scene.add(group)
        this.pools[el].push({ el, group, ring, col, flash, ringM, colM, flashM, t: 0, size: 1, flashK: 1, used: false })
      }
    }
  }

  /** Set off a blast of `el` at (x, y, z): `size` 1 = a technique's hit. Small ones are skipped. */
  blast(el: PowerEl, x: number, y: number, z: number, size: number, flashK = 1): void {
    size *= powerBoost().blast
    if (!(size >= BLAST_SIZE.min)) return
    const list = this.pools[el]
    let b = list.find((p) => !p.used)
    if (!b) b = list.reduce((o, p) => (p.t > o.t ? p : o), list[0])
    const g = surfaceAt(x, z)
    b.used = true
    b.t = 0
    b.size = Math.min(BLAST_SIZE.max, size)
    b.flashK = flashK
    b.group.visible = true
    b.ring.position.set(x, g + 0.08, z)
    b.col.position.set(x, g - 0.2, z)
    b.flash.position.set(x, Math.max(g + 0.6, y), z)
    b.ring.rotation.y = Math.random() * Math.PI * 2
    for (const m of [b.ringM, b.colM, b.flashM]) m.uniforms.uSeed.value = Math.random() * 50
    this.made++
    this.place(b)
  }

  private place(b: Blast): void {
    const l = blastAt(b.el, b.size, b.t, this.look)
    const k = STRENGTH[b.el]
    b.ring.scale.setScalar(Math.max(0.01, l.ringR))
    b.ringM.uniforms.uAlpha.value = l.ringA * k
    b.ring.visible = l.ringA > 0.003
    b.col.scale.set(Math.max(0.01, l.colR), Math.max(0.01, l.colH), Math.max(0.01, l.colR))
    b.col.rotation.y = l.spin
    b.colM.uniforms.uAlpha.value = l.colA * k
    b.col.visible = l.colA > 0.003
    b.flash.scale.setScalar(Math.max(0.01, l.flashR * b.flashK))
    b.flashM.uniforms.uAlpha.value = l.flashA * k
    b.flash.visible = l.flashA > 0.003
    if (l.done) {
      b.used = false
      b.group.visible = false
    }
  }

  update(dt: number): void {
    this.time += dt
    for (const list of Object.values(this.pools)) {
      for (const b of list) {
        if (!b.used) continue
        b.t += dt
        for (const m of [b.ringM, b.colM, b.flashM]) m.uniforms.uTime.value = this.time
        this.place(b)
      }
    }
  }

  /** live blasts (the test hook) */
  live(): number {
    let n = 0
    for (const list of Object.values(this.pools)) for (const b of list) if (b.used) n++
    return n
  }

  clear(): void {
    for (const list of Object.values(this.pools)) {
      for (const b of list) {
        b.used = false
        b.group.visible = false
      }
    }
  }

  /** Everything shown far below the map for a shader compile (TechniqueVisuals.warm); `done` hides it again. */
  warmShow(): () => void {
    const shown: Blast[] = []
    for (const list of Object.values(this.pools)) {
      const b = list.find((p) => !p.used)
      if (!b) continue
      b.group.visible = true
      for (const m of [b.ring, b.col, b.flash]) m.visible = true
      b.group.position.set(0, -400, 0)
      shown.push(b)
    }
    return () => {
      for (const b of shown) {
        b.group.position.set(0, 0, 0)
        if (!b.used) b.group.visible = false
      }
    }
  }
}

/** What a blast leaves behind (aftermath.ts), set by the technique runner. */
export interface AfterSink {
  start(el: PowerEl, x: number, y: number, z: number, size: number): void
}
let AFTER: AfterSink | null = null
export function setAftermath(a: AfterSink | null): void {
  AFTER = a
}

let IMPACTS: ImpactVisuals | null = null
let SHAKE: ((amount: number) => void) | null = null

export function setImpacts(v: ImpactVisuals | null): void {
  IMPACTS = v
}

export function impacts(): ImpactVisuals | null {
  return IMPACTS
}

/** Set off an element blast (no-op before the game builds the visuals). */
export function blast(el: string, x: number, y: number, z: number, size: number, flashK = 1): void {
  if (!IMPACTS) return
  if (el === 'fire' || el === 'water' || el === 'earth' || el === 'air') {
    IMPACTS.blast(el, x, y, z, size, flashK)
    // a melee hit (small flash) leaves nothing behind: the aftermath's opening burst alone is dozens of big
    // particles, and in a Duel every punch set one off (Tim 15 Dec: "it's very laggy")
    if (flashK >= 1) AFTER?.start(el, x, y, z, size * powerBoost().blast)
  }
}

/** Optional: who shakes the camera for a player's own blast (game side may set it). */
export function setBlastShake(fn: ((amount: number) => void) | null): void {
  SHAKE = fn
}

export function shakeFor(amount: number): void {
  if (SHAKE && amount > 0) SHAKE(amount)
}
