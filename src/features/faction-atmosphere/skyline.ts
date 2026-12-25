// The air between the yard and the far towers. The city's fog is one flat colour whichever way one looks; here it is warm
// towards the sun, lit from below by the streets at night, and leaves an edge of light on far roofs, so each row of them
// stands clear of the next. It is one branch of the fog lines that every city material has already (`FogExp2`, which only
// the cities use): no draw call, no uniform, no picture read. Every colour is the scene's own sun and fog, so the faction,
// the hour and the weather are right by themselves. Pure text, but for `raiseSkyline`.
import * as THREE from 'three'

/** Distances and heights in metres; amounts are shares of the finished picture (0..1). */
export const SKYLINE = {
  /** nothing nearer than this is touched, and nothing is worked out for it */
  from: 22,
  /** where the edge of light has come in, and between which heights */
  full: 62, low: 4, high: 15,
  edge: 0.62, edgeAway: 0.3,
  /** how far the air towards the sun takes its colour */
  toSun: 0.42,
  /** the streets' glow in the low air at night: its colour as shown, how fast it thins upward, how bright the fog is by
   *  which it is no longer night */
  town: [0.17, 0.11, 0.06], thins: 0.055, dark: [0.1, 0.3],
} as const

/** The one line of `src/game/atmosphere.ts` this stands in for. */
export const FOG_LINE = 'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * airTint, fogFactor);'

const S = SKYLINE
const f = (n: number): string => n.toFixed(4)

export const SKYLINE_GLSL = /* glsl */ `
    vec3 faAir = fogColor * airTint;
    vec3 faRay = vFogWorld - cameraPosition;
    float faFar = length(faRay);
    vec3 faEdge = vec3(0.0);
    if (faFar > ${f(S.from)}) {
      float faIn = smoothstep(${f(S.from)}, ${f(S.full)}, faFar);
      float faNight = 1.0 - smoothstep(${f(S.dark[0])}, ${f(S.dark[1])}, dot(fogColor, vec3(0.3, 0.59, 0.11)));
      faAir += vec3(${S.town.map(f).join(', ')}) * faNight * faIn * exp(-${f(S.thins)} * max(0.0, vFogWorld.y));
      #if (defined(STANDARD) || defined(PHONG) || defined(LAMBERT)) && NUM_DIR_LIGHTS > 0
        // (the sun, or the moon, is directional light 0; its direction is in view space)
        vec3 faSun = directionalLights[0].color;
        float faTop = max(max(faSun.r, faSun.g), max(faSun.b, 1e-3));
        float faPower = min(1.0, faTop * 0.5);
        faSun /= faTop;
        float faTo = max(0.0, dot(mat3(viewMatrix) * faRay, directionalLights[0].direction) / faFar);
        faAir = mix(faAir, faSun * max(faAir.r, max(faAir.g, faAir.b)), ${f(S.toSun)} * faTo * faTo * faIn);
        #ifdef STANDARD
          float faSide = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          float faLit = smoothstep(-0.2, 0.8, dot(normal, directionalLights[0].direction));
          faEdge = faSun * (faSide * faSide * faSide * faIn * smoothstep(${f(S.low)}, ${f(S.high)}, vFogWorld.y)
            * mix(${f(S.edgeAway)}, 1.0, faLit) * faPower * ${f(S.edge)} * (1.0 - 0.6 * fogFactor));
        #endif
      #endif
    }
    gl_FragColor.rgb = mix(gl_FragColor.rgb, faAir, fogFactor);
    // (laid over like light on film: it cannot burn out)
    gl_FragColor.rgb += faEdge * max(vec3(0.0), 1.0 - gl_FragColor.rgb);`

/** From now on every city that is compiled has this air. Returns what puts the old lines back, or null when the game's
 *  fog no longer has the line: the cities then keep their own. */
export function raiseSkyline(chunks: { fog_fragment: string } = THREE.ShaderChunk): (() => void) | null {
  const was = chunks.fog_fragment
  if (was.split(FOG_LINE).length !== 2) return null
  const mine = (chunks.fog_fragment = was.replace(FOG_LINE, SKYLINE_GLSL))
  return () => {
    if (chunks.fog_fragment === mine) chunks.fog_fragment = was
  }
}
