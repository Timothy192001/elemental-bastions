// What coloured light does to a face (text in, text out; no three.js at run time). Two rules, put into the shader of a
// fighter's skin, hair and eyes after everybody else's layers:
//  - the edge light in a side's colour (captain.ts `uTeamRim`) falls on the head as light does: pale, and only as strong as
//    what it falls on is bright. It used to be added as it is, and black hair, lips and teeth shone in it.
//  - a strongly coloured sun or sky is taken in part, as an eye does that has got used to it. Light with little colour of
//    its own (`from`) is left alone.
import type { IUniform } from 'three'

export const TRUE_SKIN = {
  /** how colourful light has to be before anything happens, and when it counts in full: 0 = grey, 1 = one pure colour */
  from: 0.3,
  full: 0.72,
  /** how much of its colour is then taken out */
  adapt: 0.78,
  /** the edge light: how much of its colour is taken out, and the brightness it is given back in full at */
  pale: 0.7,
  bright: 0.42,
} as const

export interface ShaderText {
  uniforms: Record<string, IUniform>
  fragmentShader: string
}

const f = (n: number): string => n.toFixed(3)
const L = TRUE_SKIN

/** captain.ts `RIM_FRAG`'s own words */
const RIM = 'uTeamRim.rgb * pow('
/** the same chunk's light from the camera's side (`viewFill`), in the colour of the sky's glow */
const FILL = 'uRimCol * diffuseColor.rgb * ('
/** the first line in which three.js no longer touches the light that comes back out of a surface */
const SUM = 'vec3 totalSpecular ='

const HEAD = /* glsl */ `uniform float uTrueSkin;
const vec3 EB_LUMA = vec3(0.2126, 0.7152, 0.0722);
vec3 ebTrueRim(vec3 rim, vec3 own) {
  vec3 light = mix(rim, vec3(dot(rim, EB_LUMA)), ${f(L.pale)}) * min(vec3(1.0), own / ${f(L.bright)});
  // (the white flash of a blow stays what it is)
  float low = min(rim.r, min(rim.g, rim.b)) / max(max(rim.r, max(rim.g, rim.b)), 1e-4);
  return mix(rim, light, uTrueSkin * (1.0 - smoothstep(0.86, 0.99, low)));
}
vec3 ebTrueLight(vec3 back, vec3 own) {
  vec3 skin = max(own, vec3(0.004));
  vec3 light = back / skin;
  float most = max(light.r, max(light.g, light.b));
  float least = min(light.r, min(light.g, light.b));
  float colourful = (most - least) / max(most, 1e-4);
  float k = uTrueSkin * ${f(L.adapt)} * smoothstep(${f(L.from)}, ${f(L.full)}, colourful);
  return mix(back, skin * dot(light, EB_LUMA), k);
}
`

/** Puts both rules in. False if this shader is not a fighter's (nothing is changed then). */
export function trueSkin(sh: ShaderText, on: IUniform<number>): boolean {
  const { fragmentShader: text } = sh
  if (!text.includes(RIM) || !text.includes(FILL) || !text.includes(SUM)) return false
  sh.uniforms.uTrueSkin = on
  sh.fragmentShader = HEAD + text
    .replace(RIM, 'ebTrueRim(uTeamRim.rgb, diffuseColor.rgb) * pow(')
    .replace(FILL, 'ebTrueLight(uRimCol * diffuseColor.rgb, diffuseColor.rgb) * (')
    .replace(SUM, `totalDiffuse = ebTrueLight(totalDiffuse, diffuseColor.rgb);\n\t${SUM}`)
  return true
}
