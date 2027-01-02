// Dust and damp in the shader of a fighter's clothes. The game lays both over the whole outfit as one even film (`addMarks`,
// captain.ts); here the same two numbers become patches that lie on the cloth.
import { DAMP, DUST, WORN } from './rules.ts'

export interface ShaderSource {
  vertexShader: string
  fragmentShader: string
}

/** What the game does with them, to the letter (the test says so if it changes). */
export const EVEN = {
  damp: 'diffuseColor.rgb *= 1.0 - uMarks.y * 0.3;',
  dust: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.56, 0.5), uMarks.z * 0.55 * ebPatch);',
  gloss: 'roughnessFactor = mix(roughnessFactor, 0.28, uMarks.y * 0.6 + uMarks.w * 0.3);',
  dull: 'roughnessFactor = mix(roughnessFactor, 1.0, uMarks.z * 0.5);',
} as const
/** ... and what stays of the third: frost is not ours. */
const FROST = 'roughnessFactor = mix(roughnessFactor, 0.28, uMarks.w * 0.3);'

const PLACE = '#include <begin_vertex>'
/** the first line after colour, roughness and metalness are known */
const KNOWN = '#include <normal_fragment_begin>'

const f = (v: number): string => v.toFixed(4)
const between = ([a, b]: readonly [number, number], of: string): string => `smoothstep(${f(a)}, ${f(b)}, ${of})`

const HEAD = `varying vec3 vWorn; // where this bit of cloth was when the fighter was made (m): it stays there however they move
float wwHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
// 0..1; its middle once it is finer than a pixel, or it would flicker far off
float wwNoise(vec3 p) {
  vec3 w = fwidth(p);
  float seen = 1.0 - smoothstep(0.35, 0.9, max(w.x, max(w.y, w.z)));
  vec3 i = floor(p);
  vec3 q = fract(p);
  q = q * q * (3.0 - 2.0 * q);
  float a = mix(mix(wwHash(i), wwHash(i + vec3(1, 0, 0)), q.x), mix(wwHash(i + vec3(0, 1, 0)), wwHash(i + vec3(1, 1, 0)), q.x), q.y);
  float b = mix(mix(wwHash(i + vec3(0, 0, 1)), wwHash(i + vec3(1, 0, 1)), q.x), mix(wwHash(i + vec3(0, 1, 1)), wwHash(i + vec3(1, 1, 1)), q.x), q.y);
  return mix(0.5, mix(a, b, q.z), seen);
}
`

const [S, W] = [DUST.size, DUST.share]
const LAY = `if (uMarks.y + uMarks.z > 0.004) {
  float wwLow = 1.0 - ${between(WORN.hem, 'vWorn.y')};
  float wwWet = 0.0;
  if (uMarks.y > 0.004) {
    // (long the way water runs: down the coat, along a sleeve)
    vec3 wwP = vWorn * mix(vec3(${f(DAMP.across)}, ${f(DAMP.along)}, ${f(DAMP.across)}), vec3(${f(DAMP.along)}, ${f(DAMP.across)}, ${f(DAMP.across)}), ${between(WORN.sleeve, 'abs(vWorn.x)')});
    float wwN = ${f(DAMP.share[0])} * wwNoise(wwP + 40.0) + ${f(DAMP.share[1])} * wwNoise(wwP * ${f(DAMP.finer)} + 47.0);
    float wwCut = ${f(WORN.first)} + uMarks.y * (${f(DAMP.body)} + ${f(DAMP.hem)} * wwLow);
    wwWet = min(1.0, uMarks.y * ${f(1 / WORN.shows)}) * (1.0 - smoothstep(wwCut - ${f(DAMP.soft)}, wwCut + ${f(DAMP.soft)}, wwN));
    diffuseColor.rgb *= mix(1.0, ${f(DAMP.dark)}, wwWet);
    roughnessFactor = mix(roughnessFactor, min(roughnessFactor, ${f(DAMP.rough)}), wwWet * ${f(DAMP.shine)});
  }
  if (uMarks.z > 0.004) {
    float wwFine = wwNoise(vWorn * ${f(S[2])} + 60.0);
    float wwN = ${f(W[0])} * wwNoise(vWorn * ${f(S[0])} + 59.0) + ${f(W[1])} * wwNoise(vWorn * ${f(S[1])} + 45.0) + ${f(W[2])} * wwFine;
    float wwCut = ${f(WORN.first)} + uMarks.z * (${f(DUST.body)} + ${f(DUST.hem)} * wwLow + ${f(DUST.top)} * ${between(WORN.top, 'vWorn.y')});
    float wwLies = min(1.0, uMarks.z * ${f(1 / WORN.shows)}) * (1.0 - smoothstep(wwCut - ${f(DUST.soft)}, wwCut + ${f(DUST.soft)}, wwN));
    vec3 wwStone = vec3(${DUST.color.map(f).join(', ')});
    // (wet dust is mud)
    vec3 wwFilm = min(wwStone, diffuseColor.rgb * ${f(DUST.over)} + wwStone * ${f(DUST.own)}) * (0.75 + 0.5 * wwFine) * (1.0 - 0.45 * wwWet);
    diffuseColor.rgb = mix(diffuseColor.rgb, wwFilm, wwLies * ${f(DUST.hides)});
    roughnessFactor = mix(roughnessFactor, ${f(DUST.rough)}, wwLies * (1.0 - 0.7 * wwWet));
    metalnessFactor *= 1.0 - 0.8 * wwLies;
  }
}
`

/** Puts the patches in the even films' place. False (and nothing changed) for a shader that has no such films. */
export function wear(sh: ShaderSource): boolean {
  const { fragmentShader: was, vertexShader } = sh
  if (!Object.values(EVEN).every((line) => was.includes(line)) || !was.includes(KNOWN) || !vertexShader.includes(PLACE)) return false
  // (what has no bones, the sash, is laid out anew every frame: there its picture says where on it a bit of cloth is)
  sh.vertexShader = 'varying vec3 vWorn;\n' + vertexShader.replace(PLACE, `${PLACE}
#if defined(USE_SKINNING) || !defined(USE_MAP)
  vWorn = position;
#else
  vWorn = vec3(uv.x * 0.1, 0.5 + uv.y * 0.4, 0.0);
#endif`)
  sh.fragmentShader = HEAD + was
    .replace(EVEN.damp, '')
    .replace(EVEN.dust, '')
    .replace(EVEN.gloss, FROST)
    .replace(EVEN.dull, '')
    .replace(KNOWN, LAY + KNOWN)
  return true
}
