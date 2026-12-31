// The layer itself: a few lines round a shader's own `main`, for the cards that flames, smoke and dust are made of. It reads where
// the camera and the hero are from `SEE`, which the game sets each frame for walls and trees, so nothing here runs in a frame.
import type { ShaderMaterial } from 'three'
import { SEE } from '../../game/see-through.ts'
import { SIGHT } from './rules.ts'

const n = (v: number): string => v.toFixed(3)
const MAIN = /void\s+main\s*\(\s*\)/

const VERT_HEAD = /* glsl */ `
uniform vec3 uSeeB;
varying vec3 vEbCard, vEbHero;
varying vec2 vEbUp;
`
// (the place as the camera sees it is read back from gl_Position, so it does not matter how a shader got there)
const VERT_MAIN = /* glsl */ `
void main() {
  ebCardMain();
  vEbCard = vec3(gl_Position.x / projectionMatrix[0][0], gl_Position.y / projectionMatrix[1][1], -gl_Position.w);
  vEbHero = (viewMatrix * vec4(uSeeB, 1.0)).xyz;
  vEbUp = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy;
}`
const FRAG_HEAD = /* glsl */ `
uniform float uSeeOn, uSight;
varying vec3 vEbCard, vEbHero;
varying vec2 vEbUp;
float ebStays() {
  if (vEbHero.z >= -0.3 || vEbCard.z >= -0.01) return 1.0;
  vec2 d = vEbCard.xy * (vEbHero.z / vEbCard.z) - vEbHero.xy + vEbUp * ${n(SIGHT.drop)};
  vec2 up = vEbUp / max(length(vEbUp), 1e-3);
  float far = length(vec2(dot(d, vec2(up.y, -up.x)) / ${n(SIGHT.wide)}, dot(d, up) / ${n(SIGHT.high)}));
  float before = 1.0 - smoothstep(${n(SIGHT.from)}, ${n(SIGHT.to)}, vEbCard.z / vEbHero.z);
  return 1.0 - ${n(1 - SIGHT.keep)} * before * (1.0 - smoothstep(1.0, ${n(SIGHT.soft)}, far)) * uSeeOn * uSight;
}
`

/** 1 as played; the lab sets it to 0 to film the same moment without. */
export const uSight = { value: 1 }

/**
 * Has these cards make way for the hero; the function it returns puts everything back. `light`: the colour already holds its
 * share (premultiplied), so all four go down together. Null for a shader that is not what it was.
 */
export function makeWay(mat: ShaderMaterial, light: boolean): (() => void) | null {
  const { vertexShader, fragmentShader, uniforms } = mat
  if (!MAIN.test(vertexShader) || !MAIN.test(fragmentShader)) return null
  const key = mat.customProgramCacheKey
  const mine = `${key.call(mat)}|sight`
  mat.vertexShader = VERT_HEAD + vertexShader.replace(MAIN, 'void ebCardMain()') + VERT_MAIN
  mat.fragmentShader = fragmentShader.replace(MAIN, `${FRAG_HEAD}\nvoid ebCardMain()`) + `
void main() {
  ebCardMain();
  gl_FragColor${light ? '' : '.a'} *= ebStays();
}`
  uniforms.uSeeB = SEE.b
  uniforms.uSeeOn = SEE.on
  uniforms.uSight = uSight
  mat.customProgramCacheKey = () => mine
  mat.needsUpdate = true
  return () => {
    mat.vertexShader = vertexShader
    mat.fragmentShader = fragmentShader
    mat.customProgramCacheKey = key
    for (const u of ['uSeeB', 'uSeeOn', 'uSight']) delete uniforms[u]
    mat.needsUpdate = true
  }
}
