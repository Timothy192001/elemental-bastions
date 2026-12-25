// The lines each surface gets (pure text). They go in at two places nobody else writes to: right before three.js turns
// colour, roughness and normal into a material (`lights_physical_fragment`), and right before the finished light is
// written (`opaque_fragment`). Everything is laid out in world metres. No texture is read.
import type { SurfaceKind } from './looks.ts'

/** `FS_LITE`: phones, without the second wave line and the sparkle. */
export const PARS = /* glsl */ `
varying vec4 vFsW;
uniform float fsTime;
uniform vec3 fsSky;
uniform float fsSwell;
float fsHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fsNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fsHash(i), fsHash(i + vec2(1.0, 0.0)), f.x), mix(fsHash(i + vec2(0.0, 1.0)), fsHash(i + 1.0), f.x), f.y);
}
// thin crooked lines where the noise passes its middle
float fsFissure(vec2 p) {
  float n = fsNoise(p + 0.7 * fsNoise(p * 1.7 + 3.1));
  return 1.0 - smoothstep(0.015, 0.09, abs(n - 0.5));
}
// foam along a bank: it laps to and fro, and a thin line runs in and breaks. bank: metres of water to the edge
float fsFoam(float bank, float wide, vec2 p) {
  float lap = wide * (0.6 + 0.35 * sin(fsTime * 1.1 + fsNoise(p * 0.45 / wide) * 6.28));
  float lace = fsNoise(p * 2.6 / wide + vec2(fsTime * 0.21, -fsTime * 0.16));
  float edge = 1.0 - smoothstep(lap * 0.2, lap, bank);
  float foam = edge * smoothstep(0.22, 0.62, lace + edge * 0.3);
#ifndef FS_LITE
  float run = fract(fsTime * 0.15 + fsNoise(p * 0.25 / wide) * 0.4);
  float line = (bank - (1.0 - run) * wide * 2.8) / (wide * 0.17);
  foam += exp(-line * line) * run * (1.0 - run) * 3.0 * smoothstep(0.3, 0.65, lace);
#endif
  return clamp(foam, 0.0, 1.0);
}
float fsFresnel(vec3 n, vec3 toEye, float k) { return pow(1.0 - clamp(abs(dot(n, normalize(toEye))), 0.0, 1.0), k); }
`

/** Molten rock under a thin crust, in `p` metres: x how hot, y the crust's grain, z the slow beat. */
const MOLTEN = /* glsl */ `
vec3 fsMolten(vec2 p) {
  float crust = fsNoise(p * 6.5) * 0.6 + fsNoise(p * 15.0) * 0.4;
  float beat = 0.5 + 0.5 * sin(fsTime * 1.5 + fsNoise(p * 0.4) * 9.0);
  float heat = fsFissure(p * 2.3 + fsTime * 0.03) + 0.7 * smoothstep(0.58, 0.85, fsNoise(p * 1.1 - fsTime * 0.05));
  return vec3(clamp(heat, 0.0, 1.0), crust, mix(0.5, beat, fsSwell));
}
vec3 fsGlow(float heat, float beat) {
  return mix(vec3(0.95, 0.11, 0.01), vec3(1.0, 0.52, 0.13), heat * heat) * heat * (1.0 + 1.1 * beat) + vec3(0.2, 0.024, 0.002) * beat;
}
`

// (along and across the world's wind)
const RIBBON = /* glsl */ `
float fsRibbon(vec2 p) {
  float along = dot(p, vec2(0.8, 0.6));
  float across = dot(p, vec2(-0.6, 0.8));
  across += 0.5 * sin(along * 0.42 - fsTime * 0.7) + 0.9 * fsNoise(p * 0.21);
  float n = fsNoise(vec2(along * 0.3 - fsTime * 1.25, across * 1.7));
  return smoothstep(0.55, 0.88, n) * smoothstep(0.3, 0.65, fsNoise(p * 0.12 + 5.0 - fsTime * 0.05));
}
`

/** `mask`: where on the material there is stone at all. */
const dust = (mask: string): string => /* glsl */ `
  float fsDust = fsRibbon(vFsW.xz) * ${mask};
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.43, 0.25), fsDust * 0.42);
  roughnessFactor = mix(roughnessFactor, 1.0, fsDust);`

/** Grains of mica: each shines only from its own side, and only where the sun reaches. */
const sparkle = (mask: string): string => /* glsl */ `
#ifndef FS_LITE
  {
    float fsFar = length(vViewPosition);
    vec2 fsCell = vFsW.xz * 15.0;
    float fsId = fsHash(floor(fsCell));
    if (fsId > 0.965 && fsFar < 17.0) {
      vec2 fsAt = fract(fsCell) - 0.5 - (vec2(fract(fsId * 517.0), fract(fsId * 911.0)) - 0.5) * 0.5;
      vec3 fsEye = normalize(cameraPosition - vFsW.xyz);
      float fsTurn = 0.5 + 0.5 * sin(dot(fsEye, vec3(fsId * 97.0, 41.0, fract(fsId * 733.0) * 89.0)) + fsTime * 0.7 * fsSwell);
      float fsSpark = (1.0 - smoothstep(0.06, 0.3, length(fsAt))) * pow(fsTurn, 14.0) * (1.0 - smoothstep(7.0, 17.0, fsFar)) * ${mask};
      outgoingLight += min(reflectedLight.directDiffuse * vec3(9.0, 8.0, 6.0), vec3(1.7)) * fsSpark;
    }
  }
#endif`

const UP = 'smoothstep(0.7, 0.95, vFsW.w)'
/** paving, less where the ground is wet, and on a map with cities only round Stone's own */
const COURT = 'fsCourt'
const COURT_AT = 'float fsCourt = gCourt * (1.0 - gDamp) * max(fsHome.w, 1.0 - smoothstep(fsHome.z * 0.8, fsHome.z, length(vFsW.xz - fsHome.xy)));'

/** `tilt`: how rough the water runs. */
const ripple = (tilt: string, k: string): string => /* glsl */ `
  {
    vec2 fsP = vFsW.xz * ${k};
    vec2 fsT = vec2(fsNoise(fsP + fsTime * vec2(0.5, 0.3)), fsNoise(fsP.yx - fsTime * vec2(0.4, 0.55))) - 0.5;
    normal = normalize(normal + (viewMatrix * vec4(fsT.x, 0.0, fsT.y, 0.0)).xyz * ${tilt});
  }`

interface Lines {
  /** more declarations, before main */
  pars?: string
  /** vertex: declarations, and what is written after the varying */
  vertexPars?: string
  vertex?: string
  surface?: string
  light?: string
}

const EDGE = { vertexPars: 'attribute vec2 fsEdge;\nvarying vec2 vFsEdge;', vertex: 'vFsEdge = fsEdge;', pars: 'varying vec2 vFsEdge;' }
const FLAT_UV = { vertexPars: 'varying vec2 vFsUv;', vertex: 'vFsUv = uv;' }

export const LINES: Readonly<Record<SurfaceKind, Lines>> = {
  pool: {
    pars: 'uniform vec2 fsRims[4];',
    surface: /* glsl */ `
  float fsRim = 1e3;
  for (int i = 0; i < 4; i++) if (abs(fsRims[i].x - vFlow.z) < 0.02) fsRim = fsRims[i].y;
  float fsFoamK = fsFoam(max(0.0, fsRim - length(vFlow.xy)), 0.15, vFsW.xz);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.96, 0.98), fsFoamK * 0.85);
  diffuseColor.a = max(diffuseColor.a, fsFoamK * 0.96);
  roughnessFactor = mix(roughnessFactor, 0.8, fsFoamK);`,
    light: /* glsl */ `
  float fsF = fsFresnel(normal, vViewPosition, 3.0) * (1.0 - fsFoamK);
  outgoingLight = mix(outgoingLight, fsSky, fsF * 0.6);
  diffuseColor.a = max(diffuseColor.a, fsF);`,
  },
  rill: {
    ...EDGE,
    surface: /* glsl */ `
  float fsBank = min(vFsEdge.x, vFsEdge.y - vFsEdge.x);
  float fsFoamK = fsFoam(max(0.0, fsBank), 0.1, vFsW.xz);
  float fsRun = fsNoise(vFsW.xz * 3.1 + fsTime * vec2(0.35, -0.28));
  diffuseColor.rgb = mix(mix(vec3(0.02, 0.1, 0.15), vec3(0.09, 0.33, 0.4), fsRun), vec3(0.86, 0.95, 0.98), fsFoamK * 0.85);
  roughnessFactor = mix(0.16, 0.8, fsFoamK);
  metalnessFactor = 0.0;
  // (water lies flat over the slabs' own relief)
  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);${ripple('0.45', '6.0')}`,
    light: /* glsl */ `
  outgoingLight = mix(outgoingLight, fsSky, (0.04 + 0.7 * fsFresnel(normal, vViewPosition, 3.0)) * (1.0 - fsFoamK));`,
  },
  channel: {
    ...EDGE,
    pars: `${EDGE.pars}\n${MOLTEN}`,
    surface: /* glsl */ `
  vec3 fsM = fsMolten(vFsW.xz);
  // it cools and darkens towards the stone
  float fsMid = smoothstep(0.0, 0.3, min(vFsEdge.x, vFsEdge.y - vFsEdge.x) / max(vFsEdge.y, 1e-3));
  diffuseColor.rgb = vec3(0.055, 0.038, 0.032) * (0.4 + 1.2 * fsM.y);
  roughnessFactor = mix(0.92, 0.5, fsM.x * fsMid);
  metalnessFactor = 0.0;
  totalEmissiveRadiance += fsGlow(fsM.x, fsM.z) * fsMid * 1.25;`,
  },
  lagoon: {
    surface: /* glsl */ `
  float fsBank = min(uLagoon.z - wDist, wDist > uPad.z ? padD : 1e3);
  float fsFoamK = fsFoam(max(0.0, fsBank), 0.85 * uFoamW, vFsW.xz) * (1.0 - wPast) * 0.9;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.96, 0.97), fsFoamK);
  roughnessFactor = mix(roughnessFactor, 0.75, fsFoamK);`,
    // (the crater lake mirrors its own rim and is kept as it is: a pale sky on it read as ice)
    light: /* glsl */ `
  float fsF = fsFresnel(normal, vViewPosition, 4.0) * (1.0 - max(foam, fsFoamK)) * (1.0 - uRim.z);
  outgoingLight = mix(outgoingLight, fsSky, fsF * 0.4);
  diffuseColor.a = max(diffuseColor.a, fsFoamK * 0.95);`,
  },
  crater: {
    surface: /* glsl */ `
  // (vDeep: how deep the water is; at a shallow bank a hand's depth is a step of ground)
  float fsFoamK = fsFoam(max(0.0, vDeep) * 4.0, 0.16, vFsW.xz) * smoothstep(0.0, 0.012, vDeep) * 0.6;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.8, 0.78), fsFoamK);
  diffuseColor.a = max(diffuseColor.a, fsFoamK);
  roughnessFactor = mix(roughnessFactor, 0.8, fsFoamK);`,
    light: /* glsl */ `
  outgoingLight = mix(outgoingLight, fsSky, fsFresnel(normal, vViewPosition, 4.0) * (1.0 - fsFoamK) * gWater * 0.35);`,
  },
  canal: {
    ...FLAT_UV,
    pars: 'varying vec2 vFsUv;',
    surface: /* glsl */ `
  // (2.4 m across; a box's upper side has its width in the second coordinate)
  float fsFoamK = fsFoam(max(0.0, min(vFsUv.y, 2.4 - vFsUv.y)), 0.26, vFsW.xz) * ${UP};
  diffuseColor.rgb = mix(diffuseColor.rgb * (0.7 + 0.6 * fsNoise(vFsW.xz * 1.6 + fsTime * vec2(0.3, 0.2))), vec3(0.9, 0.96, 0.98), fsFoamK * 0.9);
  roughnessFactor = mix(roughnessFactor, 0.8, fsFoamK);
  metalnessFactor *= 1.0 - fsFoamK;${ripple('0.3', '2.4')}`,
    light: /* glsl */ `
  outgoingLight = mix(outgoingLight, fsSky, fsFresnel(normal, vViewPosition, 3.0) * (1.0 - fsFoamK) * 0.55);`,
  },
  ice: {
    light: /* glsl */ `
  float fsF = fsFresnel(normal, vViewPosition, 3.0) * (1.0 - frost);
  outgoingLight = mix(outgoingLight, fsSky, fsF * 0.5);
  // a sheen that wanders over the plates
  float fsSheen = smoothstep(0.62, 0.9, fsNoise(vFsW.xz * 0.55 + fsTime * vec2(0.16, 0.1) + plates.z * 2.0));
  outgoingLight += fsSky * fsSheen * (0.12 + 0.3 * fsF);${sparkle('1.0')}`,
  },
  lava: {
    surface: /* glsl */ `
  float fsBeat = 0.5 + 0.5 * sin(fsTime * 1.6 - lr * 7.0 + fsNoise(vFsW.xz * 0.8) * 5.0);
  totalEmissiveRadiance *= 1.0 + fsSwell * (fsBeat - 0.4) * 0.6 * glow;
  // hair-fine fissures in the plates between the great ones
  totalEmissiveRadiance += vec3(1.0, 0.2, 0.025) * fsFissure(vFsW.xz * 2.6 + lid * 7.0) * (1.0 - glow) * (1.0 - rimCrust * 0.6) * (0.25 + 0.7 * fsBeat);`,
  },
  gutter: {
    pars: MOLTEN,
    light: /* glsl */ `
  {
    vec3 fsM = fsMolten(vFsW.xz);
    outgoingLight = vec3(0.05, 0.028, 0.02) * (0.5 + fsM.y) + fsGlow(fsM.x, fsM.z) * 1.15;
  }`,
  },
  court: {
    pars: `uniform vec4 fsHome;\n${RIBBON}`,
    surface: `${COURT_AT}${dust(COURT)}`,
    light: sparkle(COURT),
  },
  'floor-flame': {
    // the coals in the joints breathe, in waves that wander over the yard
    surface: /* glsl */ `
  float fsWave = fsNoise(vFsW.xz * 0.42 + fsTime * vec2(0.17, 0.11));
  totalEmissiveRadiance *= 1.0 + fsSwell * (1.7 * fsWave - 0.65);`,
  },
  'floor-tide': {
    // sheets of thin ice between the slabs, white at their edge
    surface: /* glsl */ `
  float fsSheet = fsNoise(vFsW.xz * 0.24) * 0.72 + fsNoise(vFsW.xz * 0.95 + 7.0) * 0.28;
  float fsIce = smoothstep(0.55, 0.63, fsSheet) * ${UP};
  float fsRime = smoothstep(0.5, 0.55, fsSheet) * (1.0 - smoothstep(0.55, 0.61, fsSheet)) * ${UP} * smoothstep(0.25, 0.7, fsNoise(vFsW.xz * 9.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.6 + vec3(0.035, 0.085, 0.115), fsIce * 0.75);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.88, 0.94), fsRime * 0.45);
  roughnessFactor = mix(roughnessFactor, 0.13, fsIce);
  normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, fsIce * 0.8));`,
    light: /* glsl */ `
  outgoingLight = mix(outgoingLight, fsSky, fsIce * fsFresnel(normal, vViewPosition, 3.0) * 0.62);${sparkle('fsIce')}`,
  },
  'floor-stone': {
    pars: RIBBON,
    surface: dust(UP),
    light: sparkle(`(1.0 - fsDust) * ${UP}`),
  },
  'floor-gale': {
    pars: RIBBON,
    // light let through by the moving air: only where the sun reaches
    light: /* glsl */ `
  outgoingLight += reflectedLight.directDiffuse * fsRibbon(vFsW.xz * 0.55) * vec3(0.5, 0.47, 0.38) * ${UP};`,
  },
}

/** Puts a surface's lines into three.js's shader, after whatever others have put there. */
export function shimmerShader(s: { vertexShader: string; fragmentShader: string }, kind: SurfaceKind, lite: boolean): void {
  const { pars = '', vertexPars = '', vertex = '', surface, light } = LINES[kind]
  // (an unlit material works out no normal)
  const up = kind === 'gutter' ? '1.0' : 'normalize(mat3(modelMatrix) * objectNormal).y'
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>\nvarying vec4 vFsW;\n${vertexPars}`)
    .replace('#include <fog_vertex>', `#include <fog_vertex>
  {
    vec4 fsAt = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
    fsAt = instanceMatrix * fsAt;
#endif
    vFsW = vec4((modelMatrix * fsAt).xyz, ${up});
    ${vertex}
  }`)
  let g = s.fragmentShader.replace('#include <common>', `#include <common>\n${lite ? '#define FS_LITE\n' : ''}${PARS}\n${pars}`)
  if (surface) g = g.replace('#include <lights_physical_fragment>', `${surface}\n#include <lights_physical_fragment>`)
  if (light) g = g.replace('#include <opaque_fragment>', `${light}\n#include <opaque_fragment>`)
  s.fragmentShader = g
}
