import * as THREE from 'three'
import { LANE_IDS } from '../../bases/siege/field/index.ts'
import { axis, neighbours, noise, smooth, type Plan } from './plan.ts'

// One untiled square in world space. R = exposed soil, G = relief (128 is
// untouched), B = moisture, A = contact shade. The gutters clamp to clear.
export const SPAN = 144, SOUTH = -178
export function paint(p: Plan, n: number): Uint8Array<ArrayBuffer> {
  const px = new Uint8Array(n * n * 4)
  const step = SPAN / n
  const grain = noise(p.seed + 307)
  const f = p.field
  const byte = (v: number) => Math.min(255, Math.max(0, Math.round(v)))
  for (let i = 1; i < px.length; i += 4) px[i] = 128
  for (const id of LANE_IDS) {
    const lane = f.lanes[id]
    for (let j = 1; j < n - 1; j++) {
      const z = SOUTH + (j + 0.5) * step, t = z - f.camp.maxZ
      const fade = smooth((t + 3) / 6) * smooth((f.wall.faceZ - z) / 3)
      if (!fade) continue
      const x0 = axis(f, lane, z)
      const drift = Math.sin(t * 0.27) * 0.18
      const half = lane.halfWidth * (0.64 + 0.21 * grain(z * 0.24, x0))
      const mid = Math.floor(x0 / step + n / 2)
      for (let i = mid - Math.ceil(8 / step); i <= mid + Math.ceil(8 / step); i++) {
        const x = (i + 0.5) * step - SPAN / 2, dx = x - x0
        const k = (j * n + i) * 4
        const grit = grain(x * 5, z * 5), clods = grain(x * 1.7, z * 1.9)
        const churn = clods * 0.58 + grit * 0.42
        const stain = grain(x * 0.63, z * 0.38)
        const d = Math.abs(Math.abs(dx - drift + churn * 0.15) - 1.07)
        const rut = smooth(1 - d / (0.28 + stain * 0.2))
        const lip = smooth(1 - Math.abs(d - 0.31) / 0.21)
        const wear = fade * smooth((half - Math.abs(dx) + stain * 2 + churn * 2.6 + 0.8) / 2.3)
        const wet = 0.29 + 0.52 * stain + 0.4 * churn + 0.39 * rut - lip * 0.12
        px[k] = byte(255 * wear)
        px[k + 1] = byte(128 + wear * (churn * 86 + lip * 20 - rut * 55))
        px[k + 2] = byte(Math.min(199, 255 * wear * wet))
        px[k + 3] = byte(255 * wear * (0.11 + 0.32 * rut - churn * 0.46 - lip * 0.12))
      }
    }
  }
  function dab(x: number, z: number, radius: number, stroke: (k: number, dx: number, dz: number) => void) {
    const lo = Math.max(1, Math.floor((x - radius) / step + n / 2))
    const hi = Math.min(n - 2, Math.ceil((x + radius) / step + n / 2))
    const start = Math.max(1, Math.floor((z - radius - SOUTH) / step))
    const end = Math.min(n - 2, Math.ceil((z + radius - SOUTH) / step))
    for (let j = start; j <= end; j++) for (let i = lo; i <= hi; i++)
      stroke((j * n + i) * 4, (i + 0.5) * step - SPAN / 2 - x, SOUTH + (j + 0.5) * step - z)
  }
  for (const s of p.scars) {
    const pool = s.water && s.radius < 1
    dab(s.x, s.z, s.radius * 2.2, (k, dx, dz) => {
      const a = dx + s.x, b = dz + s.z
      const chips = grain(a * 5, b * 5)
      const r = Math.sqrt(dx * dx * (pool ? 1.8 : 1) + dz * dz * (pool ? 0.57 : 1.21)) / s.radius
        + grain(a * 2.1, b * 2.1) * 0.19 + chips * 0.09
      // A broken crest of fresh, dry spoil above the damp inner wall.
      // Keep it wide enough to survive the Low mask's mip filter.
      const bank = pool ? 0 : smooth(1 - Math.abs(r - 0.92) / 0.39)
      const pit = smooth((0.88 - r) / 0.54)
      const wet = s.water ? smooth((0.82 - r) / 0.29) : 0
      const mark = smooth((1.46 - r) / 0.54)
      px[k] = Math.max(px[k], byte(mark * 255))
      const relief = bank * (94 + 58 * chips) - pit * (pool ? 28 : 107)
      px[k + 1] = byte(px[k + 1] * (1 - mark) + mark * (128 + relief + chips * 25))
      px[k + 2] = byte(Math.max(px[k + 2] * (1 - bank), 255 * wet + 131 * pit))
      px[k + 3] = byte(Math.max(px[k + 3] * (1 - bank), mark * (50 + 117 * pit - 45 * bank - chips * 77)))
    })
  }
  function shade(x: number, z: number, r: number, dark: number) {
    dab(x, z, r, (k, dx, dz) => {
      const a = smooth(1 - (dx * dx + dz * dz) / (r * r))
      px[k + 3] = Math.max(px[k + 3], byte(dark * a))
    })
  }
  for (const o of f.obstacles) {
    const dx = o.b.x - o.a.x, dz = o.b.z - o.a.z
    const count = Math.ceil(Math.sqrt(dx * dx + dz * dz) / o.radius)
    for (let j = 0; j <= count; j++) {
      const u = j / (count || 1)
      shade(o.a.x + dx * u, o.a.z + dz * u, o.radius * 1.65, 228)
    }
  }
  for (const row of p.rows) {
    const half = (neighbours.WORKS?.row ?? 4.4) / 2
    for (let u = -half; u <= half; u += 0.4) shade(row.x + u * Math.cos(row.yaw), row.z - u * Math.sin(row.yaw), 1.02, 162)
  }
  for (const c of p.chips) {
    if (!c.wood) shade(c.x, c.z, c.size * 1.72 + 0.07, 205)
    else for (let u = -0.5; u <= 0.5; u += 0.125) shade(c.x + Math.sin(c.angle) * u * c.size, c.z + Math.cos(c.angle) * u * c.size, 0.24, 182)
  }
  return px
}

// The host already samples earth, grass, rock and normal scans at several
// frequencies. Feed those same layers, weather and sunlight in the opaque
// pass. Derive a slope from filtered relief, never displace a vertex.
export function finish(mat: THREE.MeshStandardMaterial, mask: THREE.Texture, road: THREE.Mesh): () => void {
  const compile = mat.onBeforeCompile, key = mat.customProgramCacheKey, visible = road.visible
  const cache = key.call(mat) + '-siege-march'
  const program = mat.customProgramCacheKey = () => cache
  const mix: typeof compile = (shader, renderer) => {
    compile.call(mat, shader, renderer)
    const src = shader.fragmentShader
    const soil = 'vec3 mud = d *'
    const colour = 'diffuseColor.rgb *= mix(1.0, 0.68, uWet'
    const bump = 'tn.xy *= uBump;'
    if (!src.includes(soil) || !src.includes(colour) || !src.includes(bump)) {
      road.visible = visible
      return
    }
    shader.uniforms.marchMap = { value: mask }
    // One texel in mask uv. A uniform: Low and Medium masks differ in size
    // but share this program.
    shader.uniforms.marchTexel = { value: 1 / (mask.image as { width: number }).width }
    shader.fragmentShader = 'uniform sampler2D marchMap;\nuniform float marchTexel;\nvec2 marchSlope;\n' + src
      .replace(soil, `
          vec2 marchUv = (w + vec2(${SPAN / 2}.0, ${-SOUTH}.0)) / ${SPAN}.0;
          vec4 trace = texture2D(marchMap, marchUv);
          float wear = smoothstep(0.03, 0.94, trace.r + (gl0 - dl0) * trace.r * (1.0 - trace.r));
          // A broken shoreline: the soil's own grain decides where the film of water ends.
          float pool = 0.88 * smoothstep(0.74, 0.97, trace.b + 0.09 * (dl0 - 0.4) + 0.05 * (gl0 - 0.4));
          gDirtW = max(gDirtW, wear);
          gWetW = max(gWetW, trace.b);
          gPuddle = max(gPuddle, pool);
          // Relief slope from taps one texel apart. The difference of a bilinear
          // map over exactly one texel is continuous, so ruts and crater rims
          // shade smoothly; screen derivatives would facet them texel by texel.
          float hx = texture2D(marchMap, marchUv + vec2(marchTexel, 0.0)).g;
          float hz = texture2D(marchMap, marchUv + vec2(0.0, marchTexel)).g;
          marchSlope = clamp((trace.g - vec2(hx, hz)) * (0.56 / (marchTexel * ${SPAN}.0)), -0.85, 0.85)
            * (1.0 - smoothstep(12., 46., distance(w,cameraPosition.xz))) * (1.0 - pool);
          ${soil}`)
      .replace(colour, `
          vec3 loam = mix(vec3(0.36,0.233,0.142),vec3(0.092,0.061,0.045),trace.b);
          loam *= clamp(0.42 + dl0 * 2.6, 0.46, 1.7) * (0.63 + trace.g * 0.74);
          loam *= 1.0 + 0.58 * smoothstep(0.64, 0.88, trace.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, loam, wear * 0.92);
          diffuseColor.rgb *= 1.0 - trace.a * 0.91;
          // Muddy water: dark silt under the film, the sky's sheen comes from the host's puddle gloss.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105,0.118,0.104),pool);
          ${colour}`)
      .replace(bump, bump + '\n tn.xy += marchSlope;')
  }
  mat.onBeforeCompile = mix
  mat.needsUpdate = true
  road.visible = false
  return () => {
    if (mat.onBeforeCompile === mix) mat.onBeforeCompile = compile
    if (mat.customProgramCacheKey === program) mat.customProgramCacheKey = key
    road.visible = visible
    mat.needsUpdate = true
  }
}
