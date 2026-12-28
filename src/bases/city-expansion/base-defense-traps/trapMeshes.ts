// The traps as they look: standing ready, going off, cooling down, and the copy that follows the finger while building.
//
// Everything is made once in the constructor. Each part of a trap is one instanced mesh for the whole base, so a kind
// nobody built draws nothing. Fire, dust, frost and wind are cards from the game's own pool (`plumes()`), when there is one.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rockGeometry, rockMaterial, spikeGeometry } from '../../../game/earth-visuals.ts'
import { noiseUniform } from '../../../game/element-glsl.ts'
import { plumes } from '../../../game/plumes.ts'
import { waterMaterial } from '../../../game/water-visuals.ts'
import { FACTION_COLORS, makeRng } from '../../core/index.ts'
import { DEFENSE_TRAPS, DEFENSE_TRAP_KINDS, type DefenseTrapKind, type PlacedTrap } from './trapCatalog.ts'
import { readiness, type LiveTrap, type TrapEvent } from './trapTriggerSystem.ts'

export interface TrapVisualOptions {
  /** Height of the ground; flat at 0 when left out. */
  ground?: (x: number, z: number) => number
  shadows?: boolean
  /** Rings on the ground that fill as a trap gets ready. For the base's owner; leave out for its attackers. */
  rings?: boolean
}

/** The trap being placed: `ok` green, not `ok` red and hatched. */
export type TrapGhost = Omit<PlacedTrap, 'id'> & { ok: boolean }

/** Most traps of one kind drawn at once: more than a base may build (`trapLimit`), and the one being placed. */
const MOST = 12
const TAU = Math.PI * 2
const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}

// ---- shapes --------------------------------------------------------------------------------------------------------

/** What a fitting is made of. `grain`: 0 metal, 1 timber, 2 stone, 3 cloth and rope. `glow`: shines with the trap. */
interface Stuff { color: number; rough: number; metal: number; grain: number; glow?: number }
const OAK: Stuff = { color: 0x6d4a2e, rough: 0.85, metal: 0, grain: 1 }
const CHAR: Stuff = { color: 0x1d1713, rough: 0.9, metal: 0, grain: 1 }
const ROPE: Stuff = { color: 0xa88f62, rough: 1, metal: 0, grain: 3 }
const IRON: Stuff = { color: 0x4b4d52, rough: 0.5, metal: 0.8, grain: 0 }
const BRONZE: Stuff = { color: 0x9c6c38, rough: 0.4, metal: 0.85, grain: 0 }
const SILVER: Stuff = { color: 0xaebbc2, rough: 0.35, metal: 0.8, grain: 0 }
const SLATE: Stuff = { color: 0x59636b, rough: 0.9, metal: 0, grain: 2 }
const PALE: Stuff = { color: 0xa9a698, rough: 0.92, metal: 0, grain: 2 }
const CLAY: Stuff = { color: 0x7d3f26, rough: 0.7, metal: 0, grain: 2 }
const SOIL: Stuff = { color: 0x6b543a, rough: 1, metal: 0, grain: 2 }
const SHAFT: Stuff = { color: 0x101416, rough: 1, metal: 0, grain: 2 }
const COALS: Stuff = { color: 0xf0480c, rough: 1, metal: 0, grain: 2, glow: 1 }
const RUNE = (kind: DefenseTrapKind): Stuff => ({ color: FACTION_COLORS[DEFENSE_TRAPS[kind].faction].accent, rough: 0.5, metal: 0, grain: 0, glow: 0.7 })

type V3 = readonly [number, number, number]
const NONE: V3 = [0, 0, 0]

/** Pieces set in place and merged into one geometry. */
class Shape {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly m = new THREE.Matrix4()

  private set(g: THREE.BufferGeometry, at: V3, turn: V3, size: V3): this {
    this.m.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...size))
    this.list.push(g.applyMatrix4(this.m))
    return this
  }

  rock(r: number, seed: number, at: V3, size: V3 = [1, 1, 1], turn: V3 = NONE): this {
    return this.set(rockGeometry(r, seed, 2), at, turn, size)
  }

  spike(r: number, high: number, at: V3, turn: V3): this {
    return this.set(spikeGeometry(), at, turn, [r, high, r])
  }

  add(g: THREE.BufferGeometry, s: Stuff, at: V3, turn: V3 = NONE): this {
    const n = g.index ? g.toNonIndexed() : g
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal') n.deleteAttribute(name)
    n.computeBoundingBox()
    // its own place, longest way first: timber's fibres run along it
    const b = n.boundingBox!.getSize(new THREE.Vector3())
    const [i, j, k] = b.y >= b.x && b.y >= b.z ? [1, 0, 2] : b.z >= b.x ? [2, 0, 1] : [0, 1, 2]
    const p = n.attributes.position.array
    const count = n.attributes.position.count
    const loc = new Float32Array(count * 3)
    const color = new Float32Array(count * 3)
    const stuff = new Float32Array(count * 4)
    const c = new THREE.Color(s.color)
    const shift = this.list.length * 0.37
    for (let v = 0; v < count; v++) {
      loc.set([p[v * 3 + i] + shift, p[v * 3 + j] + shift * 1.7, p[v * 3 + k]], v * 3)
      c.toArray(color, v * 3)
      stuff.set([s.rough, s.metal, s.grain, s.glow ?? 0], v * 4)
    }
    n.setAttribute('aLoc', new THREE.BufferAttribute(loc, 3))
    n.setAttribute('color', new THREE.BufferAttribute(color, 3))
    n.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 4))
    return this.set(n, at, turn, [1, 1, 1])
  }

  box(w: number, h: number, d: number, s: Stuff, at: V3, turn?: V3): this {
    return this.add(new THREE.BoxGeometry(w, h, d), s, at, turn)
  }

  rod(r0: number, r1: number, h: number, s: Stuff, at: V3, turn?: V3, sides = 9): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, sides), s, at, turn)
  }

  hoop(r: number, tube: number, s: Stuff, at: V3, turn?: V3, around = 28): this {
    return this.add(new THREE.TorusGeometry(r, tube, 6, around), s, at, turn)
  }

  turned(outline: readonly (readonly [number, number])[], s: Stuff, at: V3, around = 14): this {
    return this.add(new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), around), s, at)
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list, false)
    if (!g) throw new Error('trap parts do not merge')
    for (const p of this.list) p.dispose()
    return g
  }
}

const LIE = Math.PI / 2

/** Leaning stone stakes in a rubble footing, a timber rail lashed across them. Front (+z) to the enemy. */
function barricadeStone(): THREE.BufferGeometry {
  const rnd = makeRng(11)
  const s = new Shape()
  for (let i = 0; i < 11; i++) {
    const x = -2.3 + i * 0.46
    s.rock(0.24 + rnd() * 0.13, i + 3, [x, 0.08, -0.25 + rnd() * 0.24], [1.2, 0.85, 1.1], [rnd(), rnd() * 6, 0])
  }
  for (let i = 0; i < 8; i++) s.spike(0.17 + rnd() * 0.04, 1.75 + rnd() * 0.3, [-2.1 + i * 0.6, 0.02, -0.4], [0.86 + rnd() * 0.12, 0, (rnd() - 0.5) * 0.16])
  // a second row between them, steeper
  for (let i = 0; i < 7; i++) s.spike(0.13 + rnd() * 0.04, 1.15 + rnd() * 0.25, [-1.8 + i * 0.6, 0, -0.28], [0.42 + rnd() * 0.14, 0, (rnd() - 0.5) * 0.3])
  return s.done()
}

function barricadeWood(): THREE.BufferGeometry {
  const s = new Shape()
  s.rod(0.085, 0.07, 4.7, OAK, [0, 0.62, 0.02], [0, 0, LIE]).rod(0.06, 0.07, 4.5, OAK, [0, 0.3, -0.55], [0, 0, LIE])
  // props behind
  for (const x of [-1.9, 0.05, 1.95]) {
    s.rod(0.075, 0.06, 1.25, OAK, [x, 0.42, -0.42], [0.85, 0, 0.08])
    s.box(0.1, 0.14, 0.4, IRON, [x, 0.05, -0.86])
  }
  for (let i = 0; i < 8; i++) for (const k of [-0.05, 0.02]) s.hoop(0.115, 0.022, ROPE, [-2.1 + i * 0.6 + k, 0.62, 0.05], [0, LIE + 0.2, 0], 10)
  // loose soil where the hidden spikes come up, and the ward stone's mark at each end
  for (let i = 0; i < 8; i++) {
    const heap = new THREE.IcosahedronGeometry(1, 1).scale(0.27 + (i % 3) * 0.03, 0.055, 0.2 + (i % 2) * 0.04)
    s.add(heap, SOIL, [-2.1 + i * 0.6, 0.005, 0.74 + (i % 2) * 0.16], [0, i * 0.9, 0])
  }
  for (const x of [-2.32, 2.32]) {
    s.box(0.26, 0.5, 0.2, PALE, [x, 0.2, 0.42], [-0.12, 0, 0])
    s.box(0.13, 0.13, 0.03, RUNE('spike-barricade'), [x, 0.3, 0.515], [-0.12, 0, Math.PI / 4])
  }
  return s.done()
}

/** The spikes that come up. Their feet stay under the ground. */
function hiddenSpikes(): THREE.BufferGeometry {
  const rnd = makeRng(5)
  const s = new Shape()
  for (let i = 0; i < 8; i++) {
    const x = -2.1 + i * 0.6
    const z = 0.72 + (i % 2) * 0.16
    s.spike(0.15 + rnd() * 0.03, 1.35 + rnd() * 0.35, [x, 0, z], [0.2 + rnd() * 0.2, 0, (rnd() - 0.5) * 0.3])
    s.spike(0.09, 0.8 + rnd() * 0.25, [x + 0.2, 0, z - 0.1], [0.45, 0, -0.3 + rnd() * 0.2])
  }
  return s.done()
}

/** Slate slabs set in the ground round a shallow basin of black water. */
function frostStone(): THREE.BufferGeometry {
  const s = new Shape()
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU
    s.rock(0.33, i + 20, [Math.sin(a) * 2.05, 0.02, Math.cos(a) * 2.05], [1.25, 0.42, 0.85], [0, a, 0])
  }
  return s.done()
}

function frostFittings(): THREE.BufferGeometry {
  const s = new Shape()
  s.turned([[0, 0.05], [0.52, 0.06], [0.6, 0.17], [0.72, 0.19], [0.8, 0.1], [0.88, -0.05]], SLATE, NONE, 24)
  s.hoop(0.66, 0.022, SILVER, [0, 0.19, 0], [LIE, 0, 0], 32)
  for (let i = 0; i < 6; i++) {
    // channels the frost runs out by, each with a line of light
    const a = (i / 6) * TAU
    s.box(0.18, 0.06, 1, SLATE, [Math.sin(a) * 1.32, 0.02, Math.cos(a) * 1.32], [0, a, 0])
    s.box(0.045, 0.02, 0.92, RUNE('frost-slick'), [Math.sin(a) * 1.32, 0.052, Math.cos(a) * 1.32], [0, a, 0])
  }
  return s.done()
}

/** Clusters of ice about the basin and at the ends of the channels, one unit high at their tallest. */
function iceShape(): THREE.BufferGeometry {
  const rnd = makeRng(9)
  const list: THREE.BufferGeometry[] = []
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const put = (x: number, z: number, r: number, h: number, lean: number, a: number): void => {
    // a six-sided crystal with a slanted point
    const g = new THREE.CylinderGeometry(r * 0.72, r, h * 0.72, 6).translate(0, h * 0.36, 0).toNonIndexed()
    const tip = new THREE.ConeGeometry(r * 0.72, h * 0.28, 6).translate(0, h * 0.86, 0).toNonIndexed()
    const one = mergeGeometries([g, tip], false)!
    g.dispose()
    tip.dispose()
    q.setFromEuler(new THREE.Euler(Math.cos(a) * lean, rnd() * 3, -Math.sin(a) * lean))
    list.push(one.applyMatrix4(m.compose(new THREE.Vector3(x, -0.05, z), q, new THREE.Vector3(1, 1, 1))))
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd() * 0.5
    put(Math.sin(a) * 0.24, Math.cos(a) * 0.24, 0.07 + rnd() * 0.04, i === 0 ? 1 : 0.5 + rnd() * 0.35, 0.3, a)
  }
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.08) / 6) * TAU
    for (let k = 0; k < 4; k++) {
      const b = a + (rnd() - 0.5) * 0.4
      const d = 1.75 + rnd() * 0.75
      put(Math.sin(b) * d, Math.cos(b) * d, 0.045 + rnd() * 0.05, 0.22 + rnd() * 0.4, 0.45, b + (rnd() - 0.5) * 2)
    }
  }
  const g = mergeGeometries(list, false)!
  for (const o of list) o.dispose()
  return g
}

function pitStone(): THREE.BufferGeometry {
  const rnd = makeRng(21)
  const s = new Shape()
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * TAU
    const r = 1.68 + rnd() * 0.1
    s.rock(0.25 + rnd() * 0.08, i + 40, [Math.sin(a) * r, 0.1, Math.cos(a) * r], [1.25, 0.95, 0.9], [0, a, 0])
  }
  return s.done()
}

function pitFittings(): THREE.BufferGeometry {
  const s = new Shape()
  // charred logs lying in the oil, embers in their cracks
  const log = (x: number, z: number, a: number, len: number, r: number): void => {
    s.rod(r, r * 0.85, len, CHAR, [x, 0.12, z], [LIE, 0, -a])
    s.box(0.035, 0.02, len * 0.7, COALS, [x, 0.115 + r * 0.92, z], [0, a, 0])
  }
  log(-0.35, 0.15, 0.5, 1.9, 0.12)
  log(0.45, -0.25, 1.9, 1.6, 0.1)
  log(0.25, 0.65, 2.7, 1.2, 0.09)
  // the lighter: an iron fire basket on the rim; and the jars the oil came in
  const fire: V3 = [0.95, 0, -1.55]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU
    s.rod(0.028, 0.028, 0.85, IRON, [fire[0] + Math.sin(a) * 0.15, 0.42, fire[2] + Math.cos(a) * 0.15], [Math.cos(a) * -0.18, 0, Math.sin(a) * 0.18], 6)
  }
  s.turned([[0, 0.72], [0.2, 0.74], [0.27, 0.94], [0.24, 0.94], [0.17, 0.8]], IRON, [fire[0], 0, fire[2]])
  s.add(new THREE.IcosahedronGeometry(0.19, 1), COALS, [fire[0], 0.86, fire[2]])
  for (const [x, z, k] of [[-1.32, -1.2, 1], [-1.55, -0.78, 0.8]] as const) {
    s.turned([[0, 0], [0.13, 0.01], [0.21, 0.2], [0.18, 0.38], [0.09, 0.45], [0.12, 0.52], [0.08, 0.5]].map(([r, y]) => [r * k, y * k] as const), CLAY, [x, 0.1, z])
    s.hoop(0.1 * k, 0.015, ROPE, [x, 0.1 + 0.45 * k, z], [LIE, 0, 0], 12)
  }
  return s.done()
}

/** A dressed stone frame round a wind shaft; a bronze cowl behind, open the way it blows. */
function ventFrame(): THREE.BufferGeometry {
  const s = new Shape()
  for (const side of [-1, 1]) {
    s.box(3, 0.2, 0.32, PALE, [0, 0.06, side * 1.34])
    s.box(0.32, 0.2, 2.36, PALE, [side * 1.34, 0.06, 0])
    s.box(0.05, 0.05, 2.36, BRONZE, [side * 1.16, 0.16, 0])
    s.box(2.36, 0.05, 0.05, BRONZE, [0, 0.16, side * 1.16])
    for (const e of [-1, 1]) s.rod(0.07, 0.05, 0.06, BRONZE, [side * 1.34, 0.18, e * 1.34], NONE, 8)
  }
  s.box(2.36, 0.04, 2.36, SHAFT, [0, 0.01, 0])
  // chevrons on the front sill and lines of light down the sides: the way it throws
  for (const x of [-0.55, 0, 0.55]) for (const k of [-1, 1]) s.box(0.24, 0.02, 0.05, RUNE('gust-vent'), [x + k * 0.075, 0.168, 1.33], [0, k * 0.75, 0])
  for (const x of [-1.34, 1.34]) s.box(0.045, 0.02, 1.7, RUNE('gust-vent'), [x, 0.165, 0])
  // the cowl: a low curved back that turns the wind forward
  const arc = new THREE.Shape().absarc(0, 0, 0.62, LIE, Math.PI, false).absarc(0, 0, 0.58, Math.PI, LIE, true)
  s.add(new THREE.ExtrudeGeometry(arc, { depth: 2.5, bevelEnabled: false, curveSegments: 10 }), BRONZE, [-1.25, 0.14, -0.72], [0, LIE, 0])
  return s.done()
}

/** One louvre; it turns about its own long middle. */
const SLATS = 6
const slatZ = (i: number): number => -0.55 + i * 0.3
function slat(): THREE.BufferGeometry {
  return new Shape().box(2.26, 0.025, 0.31, SILVER, NONE).rod(0.022, 0.022, 2.3, BRONZE, NONE, [0, 0, LIE], 6).done()
}

// ---- materials -----------------------------------------------------------------------------------------------------

/** Timber, metal, stone and rope in one material; `aGlow` lights what glows. */
function fittingMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = noiseUniform()
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aLoc;\nattribute vec4 aStuff;\nattribute vec2 aGlow;\nvarying vec3 vLoc;\nvarying vec4 vStuff;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = aLoc;\nvStuff = aStuff;\nvGlow = aGlow.x;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise;\nvarying vec3 vLoc;\nvarying vec4 vStuff;\nvarying float vGlow;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float dtG = vStuff.z, dtR = vStuff.x, dtH;
        vec2 dtA = vec2(vLoc.y + vLoc.z * 0.83, vLoc.x);
        if (dtG > 0.5 && dtG < 1.5) {
          dtH = texture2D(uNoise, vec2(dtA.x * 1.9, dtA.y * 0.16)).r * 0.6 + texture2D(uNoise, vec2(dtA.x * 5.0, dtA.y * 0.3)).g * 0.4;
          diffuseColor.rgb *= 0.5 + 0.9 * dtH;
        } else {
          float sc = dtG < 0.5 ? 1.1 : dtG < 2.5 ? 0.7 : 1.6;
          vec4 n = texture2D(uNoise, dtA * sc) * 0.6 + texture2D(uNoise, (dtA.yx + vLoc.z) * sc * 2.7) * 0.4;
          dtH = n.r;
          diffuseColor.rgb *= 0.62 + 0.68 * dtH;
          if (dtG < 0.5) { dtR = clamp(dtR + (n.g - 0.45) * 0.5, 0.18, 1.0); dtH *= 0.35; }
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dtR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vStuff.y;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
          float det = dot(dx, r1);
          vec3 g = sign(det) * (dFdx(dtH) * r1 + dFdy(dtH) * r2) * 0.012;
          normal = normalize(abs(det) * normal - g + normal * 1e-9);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor * vStuff.w * vGlow * (0.5 + dtH);')
  }
  m.customProgramCacheKey = () => 'eb-defense-trap'
  return m
}

/** What lies flat in the trap: `aGlow.x` how far it is on, `aGlow.y` how far it has spread. */
function sheetMaterial(look: 'frost' | 'oil', time: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: look === 'frost', depthWrite: look === 'oil' })
  const body = look === 'frost' ? /* glsl */ `
        float dtN = texture2D(uNoise, vAt * 0.09).r, dtF = texture2D(uNoise, vAt * 0.34 + 0.4).g;
        float dtE = r * (1.0 + (dtN - 0.5) * 0.55 + (dtF - 0.5) * 0.3);
        float dtA = 1.0 - smoothstep(vOn.y - 0.12, vOn.y, dtE);
        // white feathers of rime over clear dark ice, thickest where it is still growing; cracks run through it
        float vein = abs(texture2D(uNoise, vAt * 0.13 + 0.2).b - 0.5);
        float crack = 1.0 - smoothstep(0.006, 0.03, vein);
        float rime = clamp(smoothstep(0.38, 0.75, dtF * 0.6 + dtN * 0.5) * 0.75 + smoothstep(vOn.y - 0.5, vOn.y, dtE) * 0.5, 0.0, 1.0);
        diffuseColor.rgb = mix(vec3(0.16, 0.34, 0.44), vec3(0.8, 0.9, 0.96), max(rime, crack * 0.4));
        diffuseColor.a = dtA * mix(0.5, 0.92, max(rime, crack));
        if (diffuseColor.a < 0.02) discard;
        float dtRough = mix(0.06, 0.65, rime);
        vec3 dtGlow = vec3(0.0);` : /* glsl */ `
        vec2 w = vec2(uTime * 0.012, -uTime * 0.009);
        float dtN = texture2D(uNoise, vAt * 0.11 + w).r, dtF = texture2D(uNoise, vAt * 0.29 - w * 1.7).g;
        // thick black oil with a thin film of colour on it, embers alive underneath along its cracks
        float film = dtN * 0.7 + dtF * 0.5;
        vec3 sheen = 0.5 + 0.5 * cos(6.283 * (film * 2.3 + vec3(0.0, 0.33, 0.67)));
        diffuseColor.rgb = vec3(0.012, 0.01, 0.009) + sheen * 0.007;
        float seam = 1.0 - smoothstep(0.0, 0.1, abs(texture2D(uNoise, vAt * 0.17 + w * 0.6 + (dtF - 0.5) * 0.06).b - 0.5));
        float heat = vOn.x * (0.35 + 0.65 * dtN);
        float dtRough = mix(0.1, 0.8, clamp(vOn.x, 0.0, 1.0));
        vec3 dtGlow = vec3(1.0, 0.24, 0.03) * (seam * seam * dtF * (0.16 + 1.7 * heat) + max(0.0, heat - 0.35) * dtF * 1.6);`
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = noiseUniform()
    sh.uniforms.uTime = time
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aGlow;\nvarying vec2 vOn;\nvarying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = aGlow;\nvAt = position.xz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise;\nuniform float uTime;\nvarying vec2 vOn;\nvarying vec2 vAt;')
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat r = length(vAt);${body}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dtRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += dtGlow;')
  }
  m.customProgramCacheKey = () => `eb-defense-${look}`
  m.polygonOffset = true
  m.polygonOffsetFactor = -2
  return m
}

/** A line round the trap's reach that fills as it gets ready; the same quad is the green or red pad while building. */
function ringMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec4 aArea;
      attribute vec4 aTone;
      varying vec4 vArea;
      varying vec4 vTone;
      varying vec2 vAt;
      void main() {
        vArea = aArea;
        vTone = aTone;
        vAt = position.xz * (aArea.xy + aArea.z + 0.15);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(vAt.x, 0.0, vAt.y, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vArea; // half sizes, rounding, share filled
      varying vec4 vTone; // colour; alpha: the line's (0..1), or 2: placing here is fine, 3: it is not
      varying vec2 vAt;
      void main() {
        float d = length(max(abs(vAt) - vArea.xy, 0.0)) - vArea.z;
        if (vArea.z < 0.01) d = max(abs(vAt.x) - vArea.x, abs(vAt.y) - vArea.y);
        float w = fwidth(d) + 1e-4;
        float line = smoothstep(0.045 + w, 0.045, abs(d + 0.05));
        float a;
        if (vTone.a > 1.5) {
          float inside = smoothstep(w, 0.0, d);
          float hatch = vTone.a > 2.5 ? smoothstep(0.55, 0.6, abs(fract((vAt.x + vAt.y) * 1.2) * 2.0 - 1.0)) * 0.4 : 0.0;
          a = max(line * 0.95, inside * (0.22 + hatch));
        } else {
          float turn = atan(vAt.x, vAt.y) / 6.2831853;
          a = line * vTone.a * (fract(turn + 1.0) <= vArea.w ? 1.0 : 0.22);
        }
        if (a < 0.01) discard;
        gl_FragColor = vec4(vTone.rgb, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  })
}

// ---- drawing -------------------------------------------------------------------------------------------------------

/** One part of a trap, a copy for each that stands. */
class Part {
  readonly mesh: THREE.InstancedMesh
  private readonly extra: THREE.InstancedBufferAttribute[]
  private n = 0

  constructor(root: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, extra: readonly (readonly [string, number])[] = [], shadows = false, max = MOST) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.extra = extra.map(([name, size]) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage)
      geo.setAttribute(name, a)
      return a
    })
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = shadows
    root.add(this.mesh)
  }

  put(m: THREE.Matrix4, ...values: readonly number[][]): void {
    if (this.n >= this.mesh.instanceMatrix.count) return
    this.mesh.setMatrixAt(this.n, m)
    this.extra.forEach((a, i) => a.array.set(values[i], this.n * a.itemSize))
    this.n++
  }

  end(): void {
    if (this.n) for (const a of [this.mesh.instanceMatrix, ...this.extra]) a.needsUpdate = true
    this.mesh.count = this.n
    this.n = 0
  }
}

/** What a trap's looks remember between two frames. */
interface Look {
  /** How far it is on, 0-1, eased. */
  on: number
  /** The pit's embers and the runes after it went out. */
  heat: number
  /** Cards owed since the last one. */
  owed: number
  seen: boolean
}

const GOOD = new THREE.Color(0x35c46a)
const BAD = new THREE.Color(0xe0402c)
const GLOW: readonly (readonly [string, number])[] = [['aGlow', 2]]

export class TrapVisuals {
  /** Show or hide it all. */
  readonly root = new THREE.Group()
  /** The copy that follows the finger while building; null: none. */
  ghost: TrapGhost | null = null
  rings: boolean

  private readonly ground: (x: number, z: number) => number
  private readonly looks = new Map<number, Look>()
  private readonly parts: Record<'barStone' | 'barWood' | 'barSpikes' | 'frostStone' | 'frostFit' | 'frostSheet' | 'ice' | 'pitStone' | 'pitFit' | 'oil' | 'vent' | 'slats' | 'ring', Part>
  private readonly own: THREE.Material[]
  private readonly iceMat: THREE.ShaderMaterial
  private readonly time = { value: 0 }
  private readonly tone = {} as Record<DefenseTrapKind, THREE.Color>

  // work space
  private readonly base = new THREE.Matrix4()
  private readonly m = new THREE.Matrix4()
  private readonly part = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly tilt = new THREE.Quaternion()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly n = new THREE.Vector3()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor(scene: THREE.Object3D, options: TrapVisualOptions = {}) {
    this.ground = options.ground ?? (() => 0)
    this.rings = options.rings ?? false
    const sh = options.shadows ?? true
    const fit = fittingMaterial()
    const frost = sheetMaterial('frost', this.time)
    const oil = sheetMaterial('oil', this.time)
    const ring = ringMaterial()
    this.iceMat = waterMaterial('ice', false, false, 0.8)
    this.own = [fit, frost, oil, ring, this.iceMat]
    const rock = rockMaterial()
    const flat = (r: number): THREE.BufferGeometry => new THREE.CircleGeometry(r, 40).rotateX(-LIE)
    const root = this.root
    this.parts = {
      barStone: new Part(root, barricadeStone(), rock, [], sh),
      barWood: new Part(root, barricadeWood(), fit, GLOW, sh),
      barSpikes: new Part(root, hiddenSpikes(), rock, [], sh),
      frostStone: new Part(root, frostStone(), rock, [], sh),
      frostFit: new Part(root, frostFittings(), fit, GLOW, sh),
      frostSheet: new Part(root, flat(3.4), frost, GLOW),
      ice: new Part(root, iceShape(), this.iceMat),
      pitStone: new Part(root, pitStone(), rock, [], sh),
      pitFit: new Part(root, pitFittings(), fit, GLOW, sh),
      oil: new Part(root, flat(1.72), oil, GLOW),
      vent: new Part(root, ventFrame(), fit, GLOW, sh),
      slats: new Part(root, slat(), fit, GLOW, sh, MOST * SLATS),
      ring: new Part(root, new THREE.PlaneGeometry(2, 2).rotateX(-LIE), ring, [['aArea', 4], ['aTone', 4]], false, MOST * 4),
    }
    for (const k of DEFENSE_TRAP_KINDS) this.tone[k] = new THREE.Color(FACTION_COLORS[DEFENSE_TRAPS[k].faction].accent)
    scene.add(root)
  }

  /** Each frame. In a siege: `(system.traps, events, dt)`; in the base: `(yard.traps, [], dt)`, all standing ready. */
  update(traps: readonly (PlacedTrap | LiveTrap)[], events: readonly TrapEvent<string | number>[], dt: number): void {
    this.time.value = (this.time.value + dt) % 600
    this.iceMat.uniforms.uTime.value = this.time.value
    for (const l of this.looks.values()) l.seen = false
    for (const t of traps) {
      let l = this.looks.get(t.id)
      if (!l) this.looks.set(t.id, (l = { on: 0, heat: 0, owed: 0, seen: true }))
      l.seen = true
      const phase = 'phase' in t ? t.phase : 'armed'
      const time = 'phase' in t ? t.t : 0
      this.ease(t, l, phase, time, dt)
      this.place(t)
      this.draw(t.kind, l, phase === 'setup' ? Math.min(1, time / DEFENSE_TRAPS[t.kind].setup) : 1, phase === 'armed' || phase === 'fuse')
      if (phase === 'active') this.burn(t, l, time, dt)
      else l.owed = 0
      if (this.rings) this.ring(t.kind, 'phase' in t ? readiness(t) : 1, this.tone[t.kind], phase === 'active' ? 1 : 0.75)
    }
    for (const [id, l] of this.looks) if (!l.seen) this.looks.delete(id)
    for (const e of events) if (e.type === 'fired') this.burst(e.trap)
    if (this.ghost) {
      this.place(this.ghost)
      this.draw(this.ghost.kind, { on: 0, heat: 0, owed: 0, seen: true }, 1, true)
      this.ring(this.ghost.kind, 1, this.ghost.ok ? GOOD : BAD, this.ghost.ok ? 2 : 3)
    }
    for (const p of Object.values(this.parts)) p.end()
  }

  /** The way on is quick, the way out slow. */
  private ease(t: PlacedTrap, l: Look, phase: LiveTrap['phase'], time: number, dt: number): void {
    const spec = DEFENSE_TRAPS[t.kind]
    const [rise, fall] = { 'spike-barricade': [0.09, 0.7], 'frost-slick': [0.45, 1.6], 'ember-pit': [0.35, 0.9], 'gust-vent': [0.1, 0.5] }[t.kind]
    // (spikes and louvres are home again as the trap goes out; ice and embers take longer)
    const quick = t.kind === 'spike-barricade' || t.kind === 'gust-vent'
    const want = phase === 'active' && !(quick && time > spec.active - fall * 0.6) ? 1 : 0
    const step = dt / (want ? rise : fall)
    l.on = want ? Math.min(1, l.on + step) : Math.max(0, l.on - step)
    l.heat = phase === 'active' ? 1 : phase === 'fuse' ? Math.min(1, l.heat + dt / spec.fuse) : Math.max(0, l.heat - dt / 5)
  }

  /** The trap's own frame, lying on the slope. */
  private place(t: Omit<PlacedTrap, 'id'>): void {
    const g = this.ground
    const e = 1.2
    this.n.set(g(t.x - e, t.z) - g(t.x + e, t.z), 2 * e, g(t.x, t.z - e) - g(t.x, t.z + e)).normalize()
    this.tilt.setFromUnitVectors(this.up, this.n)
    this.q.setFromAxisAngle(this.up, t.yaw).premultiply(this.tilt)
    this.base.compose(this.p.set(t.x, g(t.x, t.z), t.z), this.q, this.s.set(1, 1, 1))
  }

  /** The base frame with a part moved, turned about x and stretched in it. */
  private at(y: number, z = 0, turn = 0, wide = 1, high = 1): THREE.Matrix4 {
    this.q.setFromAxisAngle(this.n.set(1, 0, 0), turn)
    this.part.compose(this.p.set(0, y, z), this.q, this.s.set(wide, high, wide))
    return this.m.multiplyMatrices(this.base, this.part)
  }

  /** `built`: 0-1, rising out of the ground while it is set up. */
  private draw(kind: DefenseTrapKind, l: Look, built: number, armed: boolean): void {
    const P = this.parts
    const sunk = (smooth(built) - 1) * 1.3
    const breath = 0.5 + 0.5 * Math.sin(this.time.value * 2.2)
    const rune = Math.max(armed ? 0.7 + 0.35 * breath : 0.08, l.heat * 2.4)
    if (kind === 'spike-barricade') {
      P.barStone.put(this.at(sunk))
      P.barWood.put(this.at(sunk), [rune, 0])
      if (l.on > 0) P.barSpikes.put(this.at((smooth(l.on) - 1) * 1.8))
    } else if (kind === 'frost-slick') {
      P.frostStone.put(this.at(sunk))
      P.frostFit.put(this.at(sunk), [rune, 0])
      P.frostSheet.put(this.at(0.035), [l.on, (0.75 + 2.35 * smooth(l.on)) * built])
      P.ice.put(this.at(0.1, 0, 0, 0.55 + 0.45 * smooth(l.on), (0.3 + 0.85 * smooth(l.on)) * built))
    } else if (kind === 'ember-pit') {
      P.pitStone.put(this.at(sunk))
      P.pitFit.put(this.at(sunk), [1.1 + 0.4 * breath + l.heat * 2, 0])
      P.oil.put(this.at(0.09 + sunk), [Math.max(l.on, l.heat * 0.7), 1])
    } else {
      P.vent.put(this.at(sunk), [rune, 0])
      // the louvres flap open and shiver in the wind
      for (let i = 0; i < SLATS; i++) {
        const open = smooth(l.on * 1.5 - i * 0.1) * (1.05 + 0.06 * Math.sin(this.time.value * 41 + i * 2))
        P.slats.put(this.at(0.15 + sunk + open * 0.05, slatZ(i), -open), [0, 0])
      }
    }
  }

  private ring(kind: DefenseTrapKind, full: number, tone: THREE.Color, alpha: number): void {
    const { hx, hz, r } = alpha > 1 ? DEFENSE_TRAPS[kind].footprint : DEFENSE_TRAPS[kind].reach
    this.parts.ring.put(this.at(0.06), [hx, hz, r, full], [tone.r, tone.g, tone.b, alpha])
  }

  // ---- fire, dust, frost and wind ------------------------------------------------------------------------------------

  /** The moment it goes off. */
  private burst(t: PlacedTrap): void {
    const cards = plumes()
    if (!cards) return
    const { x, z } = t
    const y = this.ground(x, z)
    const s = Math.sin(t.yaw)
    const c = Math.cos(t.yaw)
    const rnd = (k: number): number => (Math.random() - 0.5) * 2 * k
    if (t.kind === 'spike-barricade') {
      for (let i = cards.count(16); i > 0; i--) {
        const a = rnd(2.3)
        const b = 0.8 + rnd(0.3)
        cards.smoke(x + a * c + b * s, y + 0.2, z - a * s + b * c, s * 1.2 + rnd(0.8), 1 + Math.random() * 1.4, c * 1.2 + rnd(0.8), 0.9 + Math.random() * 0.7, 0.8 + Math.random() * 0.7, y, 0x8a7556, 0.55, -0.6)
      }
    } else if (t.kind === 'frost-slick') {
      cards.glow(x, y + 0.5, z, 0.35, 3.2, 0x9fdcff, 0.5)
      for (let i = cards.count(22); i > 0; i--) {
        const a = Math.random() * TAU
        const v = 2.4 + Math.random() * 1.6
        cards.smoke(x + Math.sin(a) * 0.6, y + 0.15, z + Math.cos(a) * 0.6, Math.sin(a) * v, 0.15 + Math.random() * 0.4, Math.cos(a) * v, 1 + Math.random() * 0.8, 0.8 + Math.random() * 0.7, y, 0xe4f1f8, 0.42, 0)
      }
    } else if (t.kind === 'ember-pit') cards.fireball(x, y + 0.5, z, y, 0.8, true)
    else {
      for (let i = cards.count(14); i > 0; i--) {
        const a = rnd(1.1)
        const b = rnd(1)
        cards.wisp(x + a * c + b * s, y + 0.3, z - a * s + b * c, s * (4 + Math.random() * 4), 3 + Math.random() * 4, c * (4 + Math.random() * 4), 0.45 + Math.random() * 0.3, 0.4 + Math.random() * 0.3, y, 5, 0xeaf4f6, 0.75)
      }
      for (let i = cards.count(9); i > 0; i--)
        cards.smoke(x + s * 1.2 + rnd(1), y + 0.15, z + c * 1.2 + rnd(1), s * 3.5 + rnd(1), 0.5 + Math.random(), c * 3.5 + rnd(1), 0.7 + Math.random() * 0.5, 0.7 + Math.random() * 0.6, y, 0xa89a80, 0.4, 0)
      cards.coil(x, y + 0.3, z, 0.8, 9, 5, 0.6, 0.6, y, 3.4, 0xeaf4f6, 0.6)
    }
  }

  /** While it is on. */
  private burn(t: PlacedTrap, l: Look, time: number, dt: number): void {
    const cards = plumes()
    if (!cards) return
    const { active } = DEFENSE_TRAPS[t.kind]
    const rate = { 'spike-barricade': 0, 'frost-slick': 7, 'ember-pit': 34 * Math.min(1, (active - time) / 0.8 + 0.2), 'gust-vent': 22 }[t.kind]
    const y = this.ground(t.x, t.z)
    for (l.owed = Math.min(6, l.owed + rate * dt); l.owed >= 1; l.owed--) {
      if (cards.count(1) === 0) continue
      const a = Math.random() * TAU
      const d = Math.sqrt(Math.random())
      const x = Math.sin(a) * d
      const z = Math.cos(a) * d
      if (t.kind === 'ember-pit') {
        cards.flame(t.x + x * 1.4, y + 0.15, t.z + z * 1.4, -x * 0.5, 1 + Math.random() * 1.3, -z * 0.5, 0.5 + Math.random() * 0.4, 0.75 + (1 - d) * 0.75, y, 1.9, 2.4)
        if (Math.random() < 0.16) cards.smoke(t.x + x, y + 1.9, t.z + z, 0.3, 1.5, 0.1, 1.9, 1.5, y, 0x37302b, 0.4, 0.8)
      } else if (t.kind === 'frost-slick') {
        cards.smoke(t.x + x * 2.7, y + 0.12, t.z + z * 2.7, x * 0.3, 0.12, z * 0.3, 1.6 + Math.random(), 1 + Math.random() * 0.6, y, 0xdcecf5, 0.24, 0.05)
      } else if (time < 0.55) {
        const v = 5 + Math.random() * 3
        cards.wisp(t.x + x, y + 0.3, t.z + z, Math.sin(t.yaw) * v, 3.5 + Math.random() * 2, Math.cos(t.yaw) * v, 0.4, 0.4, y, 5, 0xeaf4f6, 0.6)
      }
    }
  }

  /** Forgets every trap's state: for a new siege. */
  clear(): void {
    this.looks.clear()
    this.ghost = null
    this.update([], [], 0)
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const p of Object.values(this.parts)) {
      p.mesh.geometry.dispose()
      p.mesh.dispose()
    }
    // (the rock is the game's own material and stays)
    for (const m of this.own) m.dispose()
  }
}
