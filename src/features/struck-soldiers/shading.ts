// The light in a soldier's shader. `crowd.ts` adds it as one even colour over the whole body; here it falls on the cloth instead
// (`lit` in rules.ts is the same sum).
import type { WebGLProgramParametersWithUniforms } from 'three'
import { LIT as L } from './rules.ts'

/** `crowd.ts`' own line, after the normal and the cloth's colour are known. */
export const EVEN = 'totalEmissiveRadiance += vEbGlow;'
const HEAD = 'uniform float uStruckSoldiers;\n'
const f = (v: number): string => v.toFixed(4)

const FALLS = `{
  float ssK = max(vEbGlow.r, max(vEbGlow.g, vEbGlow.b));
  if (uStruckSoldiers < 0.5 || ssK <= 0.0 || (ebLeg > 0.0 && vEbGlow.b > vEbGlow.r && vEbGlow.r > vEbGlow.g)) {
    ${EVEN}
  } else {
    // (a soldier's smooth normals look away from the camera on triangles that do not: those are no edge)
    vec3 ssTo = normalize(vViewPosition);
    vec3 ssFlat = cross(dFdx(vViewPosition), dFdy(vViewPosition));
    float ssFace = abs(dot(ssFlat, ssTo)) / max(length(ssFlat), 1e-9);
    ssFace = clamp(max(dot(normal, ssTo), ssFace), 0.0, 1.0);
    float ssLess = ${f(L.lift)} / (1.0 + ${f(L.pale)} * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
    vec3 ssCloth = max(diffuseColor.rgb, vec3(${f(L.least)})) * mix(vec3(ssK), vEbGlow, ${f(L.tint)}) * ssLess;
    totalEmissiveRadiance += ssCloth + vEbGlow * pow(1.0 - ssFace, ${f(L.edgePow)}) * ${f(L.edge)};
  }
}`

/** Puts it into a soldier's shader. False (and nothing changed) if there is no such light in it, or this is there already. */
export function fall(sh: WebGLProgramParametersWithUniforms, on: { value: number }): boolean {
  const was = sh.fragmentShader
  if (!was.includes(EVEN) || was.includes(HEAD) || !was.includes('varying float ebLeg;')) return false
  sh.uniforms.uStruckSoldiers = on
  sh.fragmentShader = HEAD + was.replace(EVEN, FALLS)
  return true
}
