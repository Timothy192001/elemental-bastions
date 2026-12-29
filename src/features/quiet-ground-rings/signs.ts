// How the two rings that are always on a battlefield's ground are drawn: the one under the player's hero, and the circle in
// which a healing tent works. Both were flat bands of plain colour that no light and no shadow reached, so at dusk they shone
// like neon. Here the ground itself carries the sign: it keeps its stones, its grass and its shade and is only made lighter,
// with a thin line on it.
//
// How it is blended: result = colour + ground * alpha, where an alpha above 1 lightens (the game's picture is painted in half
// floats, which hold that; a plain 8-bit canvas takes it as 1 and shows the line alone).
import * as THREE from 'three'

export const HERO_RING = {
  /** the line (m, as the game's own ring was: 0.74 to 0.92), and half its width; never thinner than this many pixels */
  at: 0.83,
  half: 0.017,
  pixels: 0.85,
  /** strokes it is drawn in, and the share of each that is left open */
  strokes: 3,
  open: 0.16,
  /** where the shape begins and ends */
  inner: 0.5,
  outer: 1.02,
} as const

export const TENT_RING = {
  /** the line, as a share of the tent's reach, and half its width (m) */
  at: 0.955,
  half: 0.03,
  pixels: 0.75,
  /** sprigs round it, the tent's own sign */
  sprigs: 24,
  /** it goes out between these distances from the camera (m) */
  near: 38,
  far: 70,
} as const

const f = (n: number): string => n.toFixed(4)

const HERO_FRAGMENT = /* glsl */ `
  float r = length(vSign);
  float px = fwidth(r);
  // brush strokes: each runs out thin at both ends
  float s = abs(fract(atan(vSign.y, vSign.x) * ${f(HERO_RING.strokes / (Math.PI * 2))}) - 0.5) * 2.0;
  float full = 1.0 - smoothstep(${f(1 - HERO_RING.open * 2.6)}, ${f(1 - HERO_RING.open)}, s);
  float wide = max(${f(HERO_RING.half)}, px * ${f(HERO_RING.pixels)});
  float off = abs(r - ${f(HERO_RING.at)});
  float line = (1.0 - smoothstep(wide * (0.35 + 0.65 * full), wide * (0.35 + 0.65 * full) + px, off)) * smoothstep(0.0, 0.25, full);
  // light that falls inward from it, and a dark edge that keeps it readable on snow and pale stone
  float inward = max(0.0, ${f(HERO_RING.at)} - r);
  float light = r < ${f(HERO_RING.at)} ? exp(-inward * inward * 70.0) * smoothstep(${f(HERO_RING.inner)}, ${f(HERO_RING.inner + 0.12)}, r) : 0.0;
  float edge = exp(-off * off * 900.0) * (1.0 - line) * full;
  float k = min(1.0, opacity * 1.25);
  gl_FragColor = vec4(outgoingLight * (line * 0.62 + light * 0.045) * k, 1.0 + (light * 0.4 - line * 0.6 - edge * 0.4) * k);
`

const TENT_FRAGMENT = /* glsl */ `
  float r = length(vSign);
  float px = fwidth(r);
  float line0 = uReach * ${f(TENT_RING.at)};
  float each = 6.2831853 * line0 / ${f(TENT_RING.sprigs)};
  // along the line from the nearest sprig, and outward from it (m)
  vec2 q = vec2((fract(atan(vSign.y, vSign.x) * ${f(TENT_RING.sprigs / (Math.PI * 2))}) - 0.5) * each, r - line0);
  float wide = max(${f(TENT_RING.half)}, px * ${f(TENT_RING.pixels)});
  float gap = smoothstep(0.42, 0.6, abs(q.x)) * (1.0 - smoothstep(each * 0.5 - 0.02, each * 0.5, abs(q.x)));
  float line = (1.0 - smoothstep(wide, wide + px, abs(q.y))) * gap;
  // two leaves on a short stem
  vec2 p = vec2(abs(q.x) - 0.17, q.y - 0.05);
  p = vec2(p.x * 0.819 + p.y * 0.574, p.y * 0.819 - p.x * 0.574);
  float leaf = 1.0 - smoothstep(-px, px, abs(p.y) - 0.085 * (1.0 - p.x * p.x / 0.0289));
  leaf *= step(abs(p.x), 0.17);
  float stem = (1.0 - smoothstep(0.016, 0.016 + px, abs(q.x))) * step(-0.24, q.y) * step(q.y, 0.0);
  float mark = max(line, max(leaf, stem));
  float inward = max(0.0, -q.y);
  float light = q.y < 0.0 ? exp(-inward * 1.5) : 0.0;
  float k = min(1.0, opacity * 1.6) * (1.0 - smoothstep(${f(TENT_RING.near)}, ${f(TENT_RING.far)}, vAway));
  gl_FragColor = vec4(outgoingLight * (mark * 0.34 + light * 0.012) * k, 1.0 + (light * 0.3 - mark * 0.35) * k);
`

/** The blend of the head comment. Fog would paint over the ground: what needs it goes out by distance itself. */
function carried(m: THREE.MeshBasicMaterial): void {
  m.blending = THREE.CustomBlending
  m.blendEquation = THREE.AddEquation
  m.blendSrc = THREE.OneFactor
  m.blendDst = THREE.SrcAlphaFactor
  m.blendSrcAlpha = THREE.ZeroFactor
  m.blendDstAlpha = THREE.OneFactor
  m.transparent = true
  m.depthWrite = false
  m.fog = false
  m.forceSinglePass = true
}

function sign(m: THREE.MeshBasicMaterial, key: string, place: string, head: string, body: string, uniforms: Record<string, THREE.IUniform>): void {
  carried(m)
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    const vars = 'varying vec2 vSign;\nvarying float vAway;\n'
    sh.vertexShader = vars + head + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n  vSign = ${place};\n  vAway = -mvPosition.z;`)
    sh.fragmentShader = vars + head + sh.fragmentShader.replace('#include <opaque_fragment>', body)
  }
  m.customProgramCacheKey = () => key
  m.needsUpdate = true
}

/** Flat in its own xy, as the game's ring is. */
export const heroShape = (): THREE.BufferGeometry => new THREE.RingGeometry(HERO_RING.inner, HERO_RING.outer, 40, 1)

export function heroSign(m: THREE.MeshBasicMaterial): void {
  sign(m, 'ebgr-hero', 'position.xy', '', HERO_FRAGMENT, {})
}

/** `ring`: a tent's circle as `siege-medic-tents` lays it on the ground, in the world's own metres. */
export function tentSign(ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>): void {
  const { geometry: g, material: m } = ring
  g.computeBoundingBox()
  const { min, max } = g.boundingBox!
  const at = { value: new THREE.Vector2((min.x + max.x) / 2, (min.z + max.z) / 2) }
  // (how strong it is comes by the feature's own `opacity`: the shades in its corners would take half of that away)
  m.vertexColors = false
  sign(m, 'ebgr-tent', 'position.xz - uAt', 'uniform vec2 uAt;\nuniform float uReach;\n', TENT_FRAGMENT, { uAt: at, uReach: { value: (max.x - min.x) / 2 } })
}
