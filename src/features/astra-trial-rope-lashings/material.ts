// The straw cords' material: the game's own MeshStandardMaterial (lit, fogged and shadowed like the rope beside it), with a
// few lines added to its shaders. One program for every tier (the tier only changes the geometry), compiled once.
//
// Vertex, per instance (`aPost` = the post's angle round the ring, the junction's index):
// - each ring of a cord is moved in or out along the post's radius onto the post's seven flats where it lies (rules.ts
//   flatShare): the posts all stand unturned, so the same cord lies on a flat on one post and over a corner on the next
// - of the 20 tails in the geometry, only the junction's own is kept; the rest fold to one point (no area: nothing drawn)
// The sun's light on a cord is cut where the post stands between them (`atlPostShade`, in three.js's own light loop).
// Fragment: three strands twisted along the cord (uv), each its own shade of straw with fine fibres along it, dark in the
// lay between strands, the crowns a little glossier, and the strands' relief as a bump; where a strand is finer than a
// pixel all of that fades to its mean, and far off the cord settles a little darker, so it neither shimmers nor sparkles.
import * as THREE from 'three'
import { CORD, POST } from './rules.ts'
import { TRIAL } from '../../game/trial-field.ts'

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`)

/** The shader's chunk targets, so a three.js update that renames one fails the tests, not silently on a phone. */
export const CHUNKS = {
  vertex: ['#include <common>', '#include <begin_vertex>'],
  fragment: ['#include <common>', '#include <color_fragment>', '#include <roughnessmap_fragment>', '#include <normal_fragment_maps>', '#include <lights_fragment_begin>'],
  /** inside three.js's lights_fragment_begin: where each directional light (the sun) is read */
  sun: 'getDirectionalLightInfo( directionalLight, directLight );',
} as const

export const PROGRAM_KEY = 'eb-atl-straw-lashing'

/** Patch a shader's text in place (exported for the tests). */
export function patch(shader: { vertexShader: string; fragmentShader: string }): void {
  const lights = THREE.ShaderChunk.lights_fragment_begin.replace(CHUNKS.sun, `${CHUNKS.sun}\n\t\tdirectLight.color *= atlPostShade( directLight.direction );`)
  const seg = (Math.PI * 2) / POST.sides
  const below = TRIAL.rope.height - (POST.centre - POST.high / 2)
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      attribute float aRing;
      attribute float aTail;
      attribute vec2 aPost;
      varying vec2 vAtlUv;
      varying vec3 vAtlOut;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vAtlUv = uv;
      vAtlOut = vec3(sin(aRing), 0.0, cos(aRing));
      #ifdef USE_INSTANCING
        vAtlOut = mat3(instanceMatrix) * vAtlOut;
      #endif
      vAtlOut = mat3(modelMatrix) * vAtlOut;
      {
        // onto this post's flats (its corners at k 2pi/7, as the cylinder that draws it)
        float aw = aRing + aPost.x;
        float d = aw - ${f(seg)} * floor(aw / ${f(seg)}) - ${f(seg / 2)};
        float share = ${f(Math.cos(seg / 2))} / cos(d);
        float rr = ${f(POST.bottom)} + ${f(POST.top - POST.bottom)} * (${f(below)} + transformed.y) / ${f(POST.high)};
        transformed.xz += vec2(sin(aRing), cos(aRing)) * ((share - 1.0) * rr);
        // only this junction's own tail
        if (aTail > -0.5 && abs(aTail - aPost.y) > 0.5) transformed = vec3(0.0);
      }`,
    )
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec2 vAtlUv;
      varying vec3 vAtlOut;
      float atlLobe;
      float atlDetail;
      // The post's own shadow on its cords, worked out rather than read from the sun's map: the cords lie 1-3 cm off
      // the wood, inside the map's bias and finer than its texels, so the map leaves ragged lit fringes on the post's
      // shaded side. A cord on the far side of the post from a light is in the post's shade; a high sun reaches over it.
      float atlPostShade(vec3 lightView) {
        vec3 l = (vec4(lightView, 0.0) * viewMatrix).xyz;
        float across = length(l.xz);
        vec2 o = normalize(vAtlOut.xz + vec2(0.00001, 0.0));
        float lit = smoothstep(-0.35, 0.15, dot(o, l.xz / max(across, 0.0001)));
        return mix(1.0, lit, smoothstep(0.08, 0.35, across));
      }`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      {
        float q = ${f(CORD.strands)} * (vAtlUv.y - vAtlUv.x);
        atlDetail = 1.0 - smoothstep(0.3, 0.85, fwidth(q));
        float t = fract(q);
        atlLobe = pow(max(sin(3.14159265 * t), 0.0), 0.6);
        float sid = mod(floor(q), 3.0);
        vec3 tint = sid < 0.5 ? vec3(1.05, 1.03, 0.95) : (sid < 1.5 ? vec3(0.93, 0.95, 0.87) : vec3(1.0, 0.97, 1.0));
        // fibres run along each strand: thin bands across it, each its own shade
        float fib = fract(sin(floor(t * 8.0) * 12.9898 + sid * 78.233) * 43758.5453);
        vec3 straw = tint * (0.84 + 0.22 * fib) * (0.48 + 0.52 * atlLobe);
        diffuseColor.rgb *= mix(vec3(0.8), straw, atlDetail);
        diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(14.0, 40.0, length(vViewPosition));
      }`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, mix(0.97, 0.72, atlLobe), atlDetail);`,
    )
    .replace('#include <lights_fragment_begin>', lights)
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        // the strands' relief (three.js's own bump, from the screen-space slope of the strand's height)
        float h = atlLobe * atlDetail * ${f(CORD.r * 0.32)};
        vec2 dh = vec2(dFdx(h), dFdy(h));
        vec3 sx = dFdx(-vViewPosition);
        vec3 sy = dFdy(-vViewPosition);
        vec3 r1 = cross(sy, normal);
        vec3 r2 = cross(normal, sx);
        float det = dot(sx, r1) * faceDirection;
        vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
        normal = normalize(abs(det) * normal - grad);
      }`,
    )
}

/** The straw material: matte, a faint sheen on the crowns, the scene's sky light kept low. */
export function strawMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, envMapIntensity: 0.55 })
  m.name = 'atl-straw'
  m.onBeforeCompile = (shader) => patch(shader)
  m.customProgramCacheKey = () => PROGRAM_KEY
  return m
}
