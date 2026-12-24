// What the champions are made of. Five materials each, every one lit by the scene like the rest of the game; the small
// surface is painted here (dents and scratches, weave, broken stone), so nothing has to be fetched, and Stone also
// takes the game's own scanned rock. What tells them apart up close is one shared piece of shader: frost, moss, molten
// cracks and bronze in the hollows, lying where they would.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { SIEGE_BOSSES } from './bossConfig.ts'
import type { Stuff } from './bossSmithy.ts'

/** What changes while it fights; shared by its materials. */
export interface BossGlow {
  uTime: { value: number }
  /** 0..1: just hit. */
  uFlash: { value: number }
  /** 0..1.5: how strongly its element shines through (winding up, enraged). */
  uHeat: { value: number }
  /** 0..1: how much of it has crumbled away. */
  uGone: { value: number }
}

const SIZE = 256
type Height = (u: number, v: number) => number

/** Noise that meets itself at the picture's edges. */
function noise(seed: number, cells: number): Height {
  const rnd = makeRng(seed)
  const grid = Float32Array.from({ length: cells * cells }, () => rnd())
  const soft = (t: number): number => t * t * (3 - 2 * t)
  return (u, v) => {
    const [x, y] = [u * cells, v * cells]
    const [x0, y0] = [Math.floor(x), Math.floor(y)]
    const at = (i: number, j: number): number => grid[((((y0 + j) % cells) + cells) % cells) * cells + ((((x0 + i) % cells) + cells) % cells)]
    const [fx, fy] = [soft(x - x0), soft(y - y0)]
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
  }
}

/** Fine scratches: short straight lines, each a little deeper at its middle. */
function scratches(seed: number, count: number): Float32Array {
  const rnd = makeRng(seed)
  const out = new Float32Array(SIZE * SIZE)
  for (let i = 0; i < count; i++) {
    const [x, y, a, l, k] = [rnd() * SIZE, rnd() * SIZE, rnd() * Math.PI, 8 + rnd() ** 2 * 70, 0.3 + rnd() * 0.7]
    for (let s = 0; s < l; s++) {
      const px = (Math.floor(x + Math.cos(a) * s) + SIZE * 2) % SIZE
      const py = (Math.floor(y + Math.sin(a) * s) + SIZE * 2) % SIZE
      out[py * SIZE + px] = Math.max(out[py * SIZE + px], k * Math.sin((s / l) * Math.PI))
    }
  }
  return out
}

function texture(data: Uint8Array<ArrayBuffer>): THREE.DataTexture {
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

/** A height picture as a normal map, and one whose green says how rough each spot is. */
function surface(height: Height, rough: Height, deep: number): { normal: THREE.DataTexture; rough: THREE.DataTexture } {
  const h = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) h[y * SIZE + x] = height(x / SIZE, y / SIZE)
  const n = new Uint8Array(SIZE * SIZE * 4)
  const r = new Uint8Array(SIZE * SIZE * 4)
  const at = (x: number, y: number): number => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4
      const dx = (at(x - 1, y) - at(x + 1, y)) * deep
      const dy = (at(x, y - 1) - at(x, y + 1)) * deep
      const l = 1 / Math.hypot(dx, dy, 1)
      n.set([127.5 + dx * l * 127.5, 127.5 + dy * l * 127.5, 127.5 + l * 127.5, 255], i)
      const v = Math.max(0, Math.min(1, rough(x / SIZE, y / SIZE))) * 255
      r.set([255, v, 255, 255], i)
    }
  }
  return { normal: texture(n), rough: texture(r) }
}

function forged(seed: number): ReturnType<typeof surface> {
  const [dent, small, grit] = [noise(seed, 9), noise(seed + 1, 26), noise(seed + 2, 90)]
  const lines = scratches(seed + 3, 210)
  const line = (u: number, v: number): number => lines[(Math.floor(v * SIZE) % SIZE) * SIZE + (Math.floor(u * SIZE) % SIZE)]
  return surface(
    (u, v) => dent(u, v) * 1.3 + small(u, v) * 0.35 + grit(u, v) * 0.05 - line(u, v) * 0.16,
    (u, v) => 0.62 + 0.3 * small(u, v) + 0.16 * grit(u, v) - line(u, v) * 0.22 + 0.1 * dent(u, v),
    2.6,
  )
}

function woven(seed: number): ReturnType<typeof surface> {
  const [fold, wear] = [noise(seed, 7), noise(seed + 1, 40)]
  const T = Math.PI * 2 * 40
  return surface(
    (u, v) => (Math.floor(u * 80) + Math.floor(v * 80)) % 2 ? Math.abs(Math.sin(u * T)) * 0.5 + fold(u, v) * 1.6 : Math.abs(Math.sin(v * T)) * 0.5 + fold(u, v) * 1.6,
    (u, v) => 0.85 + 0.15 * wear(u, v), 1.5,
  )
}

function broken(seed: number): ReturnType<typeof surface> {
  const [big, mid, fine, dust] = [noise(seed, 5), noise(seed + 1, 13), noise(seed + 2, 38), noise(seed + 3, 110)]
  return surface(
    (u, v) => Math.abs(big(u, v) - 0.5) * 3 + Math.abs(mid(u, v) - 0.5) * 1.5 + fine(u, v) * 0.5 + dust(u, v) * 0.16,
    (u, v) => 0.8 + 0.2 * fine(u, v), 4,
  )
}

/** Shared noise for the shader, in the champion's own rest space: it does not swim when a limb moves. */
const PARS = /* glsl */ `
  varying vec3 vBr;
  varying vec3 vBn;
  uniform float uTime, uFlash, uHeat, uGone;
  uniform vec3 uTint;
  float bHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float bNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(bHash(i), bHash(i + vec3(1,0,0)), f.x), mix(bHash(i + vec3(0,1,0)), bHash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(bHash(i + vec3(0,0,1)), bHash(i + vec3(1,0,1)), f.x), mix(bHash(i + vec3(0,1,1)), bHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // thin lines where two noises cross their middle
  float bVein(vec3 p, float thin) {
    vec3 q = p + 0.35 * vec3(bNoise(p * 2.3), bNoise(p * 2.3 + 7.0), bNoise(p * 2.3 + 13.0));
    float a = abs(bNoise(q * 1.7) - 0.5), b = abs(bNoise(q * 3.1 + 5.0) - 0.5);
    return max(1.0 - smoothstep(0.0, thin, a), 0.7 * (1.0 - smoothstep(0.0, thin * 0.8, b)));
  }
`

/** What lies on (after the colour) and what shines out of (before the light is added up) each material. */
const LOOKS: Readonly<Record<FactionId, Readonly<Partial<Record<Stuff, readonly [over: string, shine: string]>>>>> = {
  tide: {
    // rime on whatever looks up, and in the lee of the ridges
    plate: ['float rime = smoothstep(0.56, 0.95, vBn.y * 0.5 + bNoise(vBr * 3.2) * 0.62 + bNoise(vBr * 17.0) * 0.16); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.86, 0.93), rime * 0.85); bRough = mix(1.0, 1.9, rime); bMetal = 1.0 - rime;', ''],
    cloth: ['float rime = smoothstep(0.62, 1.0, bNoise(vBr * 5.0) + (1.6 - vBr.y) * 0.3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7, 0.82, 0.9), rime * 0.7);', ''],
    accent: ['float cloud = bNoise(vBr * 4.0) * 0.6 + bNoise(vBr * 13.0) * 0.4; diffuseColor.rgb *= 0.62 + 0.75 * cloud; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.97, 1.0), 0.75 * bVein(vBr * 1.7, 0.035)); bRough = 0.6 + cloud;',
      'totalEmissiveRadiance += uTint * (0.05 + 0.34 * uHeat) * (0.35 + 0.65 * cloud) + vec3(0.3, 0.62, 0.85) * bEdge * 0.5;'],
  },
  stone: {
    plate: ['float moss = 0.85 * smoothstep(0.72, 1.02, vBn.y * 0.55 + bNoise(vBr * 2.1) * 0.5 + bNoise(vBr * 11.0) * 0.25); diffuseColor.rgb *= 0.78 + 0.5 * bNoise(vBr * 1.4 + 3.0); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.062, 0.022), vec3(0.115, 0.125, 0.05), bNoise(vBr * 23.0)), moss); float seam = bVein(vBr * 0.75, 0.022) * smoothstep(0.45, 0.6, bNoise(vBr * 0.9 + 2.0)); diffuseColor.rgb *= 1.0 - 0.6 * seam;',
      'totalEmissiveRadiance += uTint * seam * uHeat * 1.5;'],
  },
  flame: {
    plate: ['float crack = bVein(vBr * 1.05, 0.03) * smoothstep(0.42, 0.62, bNoise(vBr * 0.8 + 4.0)); diffuseColor.rgb *= (0.7 + 0.6 * bNoise(vBr * 6.0)) * (1.0 - 0.7 * crack); bRough = mix(0.7 + 0.7 * bNoise(vBr * 9.0), 2.0, crack);',
      'totalEmissiveRadiance += mix(vec3(1.0, 0.1, 0.01), vec3(1.0, 0.5, 0.12), crack) * crack * (0.55 + 0.25 * sin(uTime * 2.1 + vBr.y * 2.0) + 1.5 * uHeat);'],
    accent: ['float crack = bVein(vBr * 1.5, 0.028) * smoothstep(0.38, 0.6, bNoise(vBr * 1.1 + 9.0));',
      'totalEmissiveRadiance += vec3(1.0, 0.26, 0.04) * crack * (0.7 + 1.4 * uHeat);'],
  },
  gale: {
    // clouds chased into the plates, the ground of them dark
    plate: ['float curl = bNoise(vBr * 2.6 + 0.8 * vec3(sin(vBr.y * 5.0), cos(vBr.x * 6.0), 0.0)); float chase = 1.0 - smoothstep(0.0, 0.05, abs(fract(curl * 5.0) - 0.5) - 0.02); chase *= smoothstep(0.5, 0.62, bNoise(vBr * 1.3 + 6.0)); diffuseColor.rgb *= 0.86 + 0.28 * bNoise(vBr * 7.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.24, 0.3), chase * 0.7);',
      'totalEmissiveRadiance += uTint * chase * uHeat * 0.8;'],
  },
}

export function bossMaterials(faction: FactionId): { of: Readonly<Record<Stuff, THREE.Material>>; glow: BossGlow; dispose(): void } {
  const glow: BossGlow = { uTime: { value: 0 }, uFlash: { value: 0 }, uHeat: { value: 0 }, uGone: { value: 0 } }
  const metal = forged(11)
  const weave = woven(31)
  const rock = faction === 'stone' ? broken(53) : null
  const made: THREE.Texture[] = [metal.normal, metal.rough, weave.normal, weave.rough]
  if (rock) made.push(rock.normal, rock.rough)

  const std = (stuff: Stuff, o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ name: `boss-${faction}-${stuff}`, vertexColors: true, ...o })
  const forgedOf = (roughness: number, metalness: number, depth: number): THREE.MeshStandardMaterialParameters =>
    ({ roughness, metalness, normalMap: metal.normal, roughnessMap: metal.rough, normalScale: new THREE.Vector2(depth, depth) })
  const PLATE: Readonly<Record<FactionId, THREE.MeshStandardMaterialParameters>> = {
    tide: forgedOf(0.5, 0.82, 0.34),
    stone: { roughness: 0.95, metalness: 0, normalMap: rock?.normal, roughnessMap: rock?.rough, normalScale: new THREE.Vector2(0.9, 0.9) },
    flame: forgedOf(0.42, 0.35, 0.5),
    gale: forgedOf(0.42, 0.88, 0.16),
  }
  const ACCENT: Readonly<Record<FactionId, THREE.MeshStandardMaterialParameters>> = {
    tide: { roughness: 0.16, metalness: 0, normalMap: metal.normal, normalScale: new THREE.Vector2(0.35, 0.35) },
    stone: forgedOf(0.75, 0.7, 0.8),
    flame: { roughness: 0.13, metalness: 0.1, normalMap: metal.normal, normalScale: new THREE.Vector2(0.3, 0.3) },
    gale: { roughness: 0.5, metalness: 0.05, normalMap: metal.normal, normalScale: new THREE.Vector2(0.2, 0.2) },
  }
  const light = new THREE.MeshBasicMaterial({ name: `boss-${faction}-glow`, vertexColors: true })
  const of: Record<Stuff, THREE.Material> = {
    plate: std('plate', PLATE[faction]),
    trim: std('trim', forgedOf(0.42, 0.95, 0.35)),
    cloth: std('cloth', { roughness: 0.95, metalness: 0, normalMap: weave.normal, roughnessMap: weave.rough, side: THREE.DoubleSide }),
    accent: std('accent', ACCENT[faction]),
    glow: light,
  }
  if (faction === 'stone') {
    // the scan the whole game uses for its stone. A white dot holds its place until it is here, so the shader is
    // compiled once, whenever (and whether or not) the picture comes
    const m = of.plate as THREE.MeshStandardMaterial
    const dot = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    dot.colorSpace = THREE.SRGBColorSpace
    dot.needsUpdate = true
    m.map = dot
    made.push(dot)
    if (typeof document !== 'undefined') {
      const scan = new THREE.TextureLoader().load('./textures/rock_boulder_dry_col.jpg', () => {
        m.map = scan
        m.color.setScalar(2.1)
      })
      scan.wrapS = scan.wrapT = THREE.RepeatWrapping
      scan.colorSpace = THREE.SRGBColorSpace
      scan.anisotropy = 4
      made.push(scan)
    }
  }

  const uTint = { value: new THREE.Color(SIEGE_BOSSES[faction].glow) }
  for (const [stuff, m] of Object.entries(of) as [Stuff, THREE.Material][]) {
    const [over, shine] = LOOKS[faction][stuff] ?? ['', '']
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, glow, { uTint })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBr;\nvarying vec3 vBn;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBr = position;\nvBn = ${stuff === 'glow' ? 'vec3(0.0)' : 'normal'};`)
      let f = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${PARS}`)
        // it crumbles from the edges of what is left, glowing where it breaks
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float bLeft = bNoise(vBr * 4.5) * 0.7 + bNoise(vBr * 15.0) * 0.3 - uGone * 1.06;
          if (uGone > 0.0 && bLeft < 0.0) discard;
          float bBurn = uGone > 0.0 ? 1.0 - smoothstep(0.0, 0.07, bLeft) : 0.0;
          float bRough = 1.0, bMetal = 1.0;`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${over}`)
      if (stuff === 'glow') {
        f = f.replace('#include <opaque_fragment>', 'outgoingLight *= 0.75 + 1.5 * uHeat + 0.12 * sin(uTime * 5.0) + uFlash;\n#include <opaque_fragment>')
      } else {
        f = f
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * bRough, 0.05, 1.0);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= bMetal;')
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            float bEdge = pow(1.0 - min(1.0, abs(dot(normalize(vNormal), normalize(vViewPosition)))), 3.0);
            ${shine}
            totalEmissiveRadiance += uTint * (bEdge * (0.05 + 0.3 * uHeat) + bBurn * 2.2) + vec3(1.0, 0.95, 0.88) * uFlash * (0.12 + 0.5 * bEdge);`)
      }
      s.fragmentShader = f
    }
    m.customProgramCacheKey = () => `eb-siege-boss|${faction}|${stuff}`
  }
  return {
    of, glow,
    dispose() {
      for (const t of made) t.dispose()
      for (const m of Object.values(of)) m.dispose()
    },
  }
}
