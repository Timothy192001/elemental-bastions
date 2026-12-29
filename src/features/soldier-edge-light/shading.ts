// Edge light only where there is an edge (text in, text out; no three.js at run time).
//
// Every layer of edge light on a body (`RIM` in captain.ts, the sun's edge in arena-light.ts, cloth sheen) asks how far a
// surface has turned away from the camera, and takes the smoothed normal's word for it. On the light shapes a few steps off
// that word is often wrong: corners moved together leave triangles that face you with a normal that looks away, and at a
// soldier's size a cuff or a hem is smaller than a pixel. Both got the light of a full edge: hard white dots and pale slabs
// on dark cloth. Here the normal is turned back towards the camera before anybody reads it:
//  - never further away than the drawn triangle itself has, give or take `loose`;
//  - and less far the more of the surface's turn lies within this one pixel (what an edge thinner than a pixel comes to).
import type { IUniform } from 'three'

export const EDGE = {
  /** how much further than its triangle a normal may look away: 0 = the shape's facets show, 1 = nothing is held back */
  loose: 0.2,
  /** how much a normal that changes within a pixel is turned towards the camera, and the most that does */
  fine: 0.6,
  most: 0.55,
} as const

export interface ShaderText {
  uniforms: Record<string, IUniform>
  fragmentShader: string
}

const f = (n: number): string => n.toFixed(3)

/** The first line after three.js, and whoever adds to it there, has made the normal, and before any light is worked out. */
const AFTER = '#include <clearcoat_normal_fragment_begin>'
const HEAD = 'uniform float uSteadyEdge;\n'

/** How far a normal faces the camera once it is put right (1 = straight at it). `smooth`: as it came; `flat`: its triangle's;
 *  `change`: how much it changes to the next pixel. The shader's own sum, for the test. */
export function facing(smooth: number, flat: number, change: number): number {
  return Math.max(smooth, flat - EDGE.loose, Math.min(EDGE.most, change * EDGE.fine))
}

const TURN = /* glsl */ `
#ifndef FLAT_SHADED
  if (uSteadyEdge > 0.5) {
    vec3 ebToEye = normalize(vViewPosition);
    vec3 ebFlat = cross(dFdx(vViewPosition), dFdy(vViewPosition));
    float ebFlatL = length(ebFlat); // (none where the triangle has no width here)
    float ebFlatV = ebFlatL > 0.0 ? abs(dot(ebFlat, ebToEye)) / ebFlatL : 0.0;
    float ebWas = dot(normal, ebToEye);
    float ebNow = max(ebWas, max(ebFlatV - ${f(EDGE.loose)}, min(${f(EDGE.most)}, length(fwidth(vNormal)) * ${f(EDGE.fine)})));
    vec3 ebAside = normal - ebToEye * ebWas;
    float ebAside2 = dot(ebAside, ebAside);
    if (ebNow > ebWas && ebAside2 > 1e-6) normal = ebAside * sqrt((1.0 - ebNow * ebNow) / ebAside2) + ebToEye * ebNow;
  }
#endif
`

/** Puts it in, once. False if this shader has no place for it, or has it already (a soldier's is made from a fighter's). */
export function steadyEdge(sh: ShaderText, on: IUniform<number>): boolean {
  if (sh.fragmentShader.includes(HEAD) || !sh.fragmentShader.includes(AFTER)) return false
  sh.uniforms.uSteadyEdge = on
  sh.fragmentShader = HEAD + sh.fragmentShader.replace(AFTER, TURN + AFTER)
  return true
}
