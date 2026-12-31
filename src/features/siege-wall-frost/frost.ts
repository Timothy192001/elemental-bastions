// Hoarfrost on a frozen wall, in the place of the breach looks' own ice (src/bases/siege/breach-visuals/surface.ts): its skin
// keeps its shape, its cracks and its fire, and only the lines that paint the frost are written anew before it is compiled.
import * as THREE from 'three'

export const FROST = {
  /** a feather of rime and the finer ones between, each a metre: how many */
  feathers: [0.62, 1.7],
  /** how white rime is; how much of the stone it hides where it is thickest */
  white: 0.74,
  hides: 0.82,
  /** how far its light is turned from the scene's own colour to a cold one */
  cold: 0.7,
  /** the clear ice under it: how much it darkens the stone */
  glaze: 0.4,
  /** from its end inward a stretch of wall is only partly frozen (m) */
  ends: 2.6,
  /** the share of a fine feather that is still seen where a pixel is this wide on the wall (m) */
  fine: 0.05,
  /** what a wall in the open gets of the sky's light over the lamp itself: the game lights it with a picture of the sky too */
  sky: 2.3,
  /** and of the sun's: towers and engines throw shadows on a wall that this skin knows nothing of */
  sun: 0.75,
} as const

/** The program's name: one for all sieges, and not that of the skin it was made from. */
export const KEY = 'eb-wall-frost'

const f = (n: number): string => n.toFixed(3)

const PARS = /* glsl */ `
  uniform vec3 uFrostSun, uFrostSky, uFrostGround;
  vec3 wfHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
  }
  // rime grows in feathers out of seeds: 0..1, how much of it is here; \`fine\`: how much of the finest is still to be seen
  float wfFeather(vec2 p, float fine) {
    // (seeds keep to the middle of their squares, so the four nearest squares have the nearest seed)
    vec2 c = floor(p - 0.5);
    vec4 near = vec4(0.0, 0.0, 0.0, 8.0);
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
      vec2 g = c + vec2(float(i), float(j));
      vec3 h = wfHash(g + 71.0);
      vec2 d = p - g - 0.5 - (h.xy - 0.5) * 0.7;
      float l = dot(d, d) * (0.75 + 0.5 * h.z);
      if (l < near.w) near = vec4(d, h.z, l);
    }
    float r = sqrt(near.w);
    // (whole turns of the picture, so a feather has no seam)
    float a = atan(near.y, near.x) / 6.2831853;
    float barbs = ebNoise(vec2(a * 2.0 + near.z, r * 0.16 + near.z * 5.0)).r;
    float hairs = ebNoise(vec2(a * 6.0 - near.z, r * 0.3 + near.z * 3.0)).g;
    return clamp(barbs * 0.72 + mix(0.5, hairs, fine) * 0.5 + 0.22 - r * 0.62, 0.0, 1.0);
  }`

/** The first and the last line of theirs, and what stands there now. It leaves `c` (premultiplied) as theirs does. */
export const FROM = 'if (frost > 0.0) {'
export const TO = 'float far = 1.0 - smoothstep('
const BODY = /* glsl */ `if (frost > 0.0) {
      float wfPx = max(fwidth(vP.x), fwidth(vP.y));
      float wfFine = 1.0 - smoothstep(${f(FROST.fine * 0.35)}, ${f(FROST.fine)}, wfPx);
      vec4 wide = ebNoise(vP * 0.043 + seed * 7.0);
      // it creeps out from where the wall was struck, farther along the foot than up the face
      vec2 e = (vP - vec2(seat.x, seat.y * 0.5)) / vec2(vSize.x * 1.3, vSize.y * 1.2);
      float got = frost * 1.75 - length(e) - (grain.g - 0.5) * 0.5 - (fine.b - 0.5) * 0.2;
      // a stretch of wall ends in single feathers, not in a line
      float side = vSize.x - abs(vP.x);
      float ends = smoothstep(0.0, ${f(FROST.ends)}, side + (wide.r - 0.6) * 2.4) * smoothstep(0.0, 0.5, side);
      float up = clamp(vP.y / vSize.y, 0.0, 1.0);
      // how much of the wall is under it here: most at the foot, in drifts higher up
      float cover = smoothstep(0.0, 0.75, got) * ends * mix(1.12, 0.62, up) * (0.36 + 0.78 * wide.g);
      // (they grow crooked, and larger in some places than in others)
      vec2 grown = vP + (wide.rg - 0.5) * 1.3 + (grain.rg - 0.5) * 0.22;
      float big = wfFeather(grown * ${f(FROST.feathers[0])} + seed * 11.0, 1.0);
      float small = wfFeather(grown * ${f(FROST.feathers[1])} + seed * 5.0, wfFine);
      float grit = mix(0.5, ebNoise(vP * 1.3 + seed).a, wfFine);
      float rime = smoothstep(1.02 - cover * 0.95, 1.42 - cover * 0.95, big * 0.62 + small * 0.46 + (grain.r - 0.5) * 0.3 + (grit - 0.5) * 0.16);
      // light as the stone beside it gets it
      vec3 lit = mix(uFrostGround, uFrostSky, 0.5 + 0.5 * vN.y) * ${f(FROST.sky)} + uFrostSun * max(dot(vN, uSunW), 0.0) * ${f(FROST.sun)};
      // (ice throws back the blue of the sky before the red of an evening sun)
      vec3 cold = mix(lit, vec3(0.82, 1.0, 1.16) * dot(lit, vec3(0.3, 0.5, 0.2)), ${f(FROST.cold)});
      // clear ice first: the stone goes dark and cold under it, and takes a little of the sky at a slant
      vec3 eye = normalize(cameraPosition - vW);
      float slant = pow(1.0 - max(dot(eye, vN), 0.0), 3.0);
      float glaze = smoothstep(0.08, 0.5, cover);
      over(c, vec3(0.05, 0.11, 0.15) * cold + uFrostSky * slant * 0.35, glaze * ${f(FROST.glaze)});
      // rime: blue where it is thin, white where it is thick, and the cracks stay open through it
      float thick = rime * (0.35 + 0.65 * smoothstep(0.35, 0.95, small * 0.55 + big * 0.5)) * (0.8 + 0.4 * grit);
      vec3 white = mix(vec3(0.34, 0.56, 0.72), vec3(0.88, 0.97, 1.0), thick) * ${f(FROST.white)};
      over(c, white * cold * (0.72 + 0.28 * mix(0.5, small, wfFine) + 0.1), thick * ${f(FROST.hides)} * (1.0 - k.x * 0.8));
      // crystals that catch the sun, one here and there, from close by
      float spark = smoothstep(0.93, 1.0, ebNoise(vP * 2.3 + eye.xy * 0.6).a) * wfFine * thick;
      c.rgb += (uFrostSun * 0.6 + uFrostSky) * spark * 0.55;
    }
    `

/** Their fragment shader with our frost. Throws if theirs is not what it was: then the wall keeps the ice it had. */
export function withFrost(code: string): string {
  const main = code.indexOf('void main()')
  const from = code.indexOf(FROM)
  const to = code.indexOf(TO)
  if (main < 0 || from < main || to < from) throw new Error('the breach skin\'s shader has changed')
  return code.slice(0, main) + PARS + '\n  ' + code.slice(main, from) + BODY + code.slice(to)
}

/** The sun's and the sky's light as a wall gives it back (its strength, over pi), read from the scene that is drawn. */
export class WallLight {
  readonly uniforms = { uFrostSun: { value: new THREE.Color() }, uFrostSky: { value: new THREE.Color() }, uFrostGround: { value: new THREE.Color() } }
  private scene: THREE.Object3D | null = null
  private sun: THREE.DirectionalLight | null = null
  private sky: THREE.HemisphereLight | null = null

  /** Each time the skin is drawn. Allocates nothing. */
  read(scene: THREE.Object3D): void {
    if (scene !== this.scene) this.find(scene)
    const { uFrostSun, uFrostSky, uFrostGround } = this.uniforms
    if (this.sun) uFrostSun.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / Math.PI)
    if (!this.sky) return
    uFrostSky.value.copy(this.sky.color).multiplyScalar(this.sky.intensity / Math.PI)
    uFrostGround.value.copy(this.sky.groundColor).multiplyScalar(this.sky.intensity / Math.PI)
  }

  private find(scene: THREE.Object3D): void {
    this.scene = scene
    this.sun = this.sky = null
    scene.traverse((o) => {
      if (!this.sun && o instanceof THREE.DirectionalLight) this.sun = o
      if (!this.sky && o instanceof THREE.HemisphereLight) this.sky = o
    })
  }
}

/** Gives one siege's walls the frost, before they are drawn for the first time. */
export function frostOver(skin: THREE.Mesh): void {
  const mat = skin.material as THREE.ShaderMaterial
  if (mat.customProgramCacheKey() === KEY) return
  mat.fragmentShader = withFrost(mat.fragmentShader)
  const light = new WallLight()
  Object.assign(mat.uniforms, light.uniforms)
  mat.customProgramCacheKey = () => KEY
  mat.needsUpdate = true
  skin.onBeforeRender = (_renderer, scene) => light.read(scene)
}
