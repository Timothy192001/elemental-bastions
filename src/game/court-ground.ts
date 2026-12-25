// The court's part of the ground shader (layout and mask: arena-set.ts; the shader it goes into: nature.ts
// `detailGround`): scanned paving or cracked earth blended over the terrain by its own height, so slabs come up out of
// the soil one by one instead of fading; soil and moss lie in the joints; round standing water the ground is dark,
// smooth and shines. Only a map with a court compiles it (its own program); it costs three texture reads.
import * as THREE from 'three'
import { COURT_FILE, arenaPools, courtDiscs, courtMask, maskHalf, COURT } from './arena-set.ts'
import type { MapDef } from './map-defs.ts'

export interface CourtGround {
  uniforms: Record<string, { value: unknown }>
  dispose(): void
}

/** The court's textures and numbers for a map, or null on a map without one. */
export function courtGround(def: MapDef, coarse: boolean): CourtGround | null {
  const c = def.court
  if (!c) return null
  const discs = courtDiscs(def)
  const n = COURT.size
  const mask = new THREE.DataTexture(courtMask(c, discs, arenaPools(def), n), n, n, THREE.RGFormat)
  mask.magFilter = THREE.LinearFilter
  mask.minFilter = THREE.LinearFilter
  mask.needsUpdate = true
  // plain stone until the scan arrives: mid grey, flat, mid height
  const texel = (r: number, g: number, b: number): THREE.DataTexture => {
    const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
    t.needsUpdate = true
    return t
  }
  const col = { value: texel(74, 70, 63) as THREE.Texture }
  const nh = { value: texel(128, 128, 170) as THREE.Texture }
  let gone = false
  const load = (file: string, color: boolean, slot: { value: THREE.Texture }): void => {
    new THREE.TextureLoader().load(`./textures/${file}.jpg`, (tex) => {
      if (gone) return tex.dispose()
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
      // paving is seen at a low angle all the time: without this the joints melt a few metres out
      tex.anisotropy = coarse ? 4 : 8
      slot.value.dispose()
      slot.value = tex
    })
  }
  load(`${COURT_FILE[c.stone]}_col`, true, col)
  load(`${COURT_FILE[c.stone]}_nh`, false, nh)
  return {
    uniforms: {
      tCourt: col,
      nCourt: nh,
      tCourtMask: { value: mask },
      uCourtHalf: { value: maskHalf(c, discs) },
      uCourtTile: { value: 1 / c.tile },
      uCourtTint: { value: new THREE.Vector3(...c.tint) },
      // dust, moss, how much of the painted map's hue stays
      uCourtMix: { value: new THREE.Vector3(c.dust, c.moss, c.paint) },
    },
    dispose() {
      gone = true
      mask.dispose()
      col.value.dispose()
      nh.value.dispose()
    },
  }
}

export const COURT_PARS = /* glsl */ `
  uniform sampler2D tCourt;
  uniform sampler2D nCourt;
  uniform sampler2D tCourtMask;
  uniform float uCourtHalf;
  uniform float uCourtTile;
  uniform vec3 uCourtTint;
  uniform vec3 uCourtMix;
  float gCourt;
  float gDamp;
  float gFill;
  float gCourtRough;
  vec3 gCourtN;`

/** Goes in once `diffuseColor` is the terrain's own; reads `w`, `d` (soil), `g` (grass) and `paintHue`. */
export const COURT_COLOR = /* glsl */ `
  {
    vec2 cm = texture2D(tCourtMask, w / (2.0 * uCourtHalf) + 0.5).rg;
    vec2 cuv = w * uCourtTile;
    vec3 nh = texture2D(nCourt, cuv).xyz;
    vec3 cc = texture2D(tCourt, cuv).rgb;
    float cBig = texture2D(tPatch, w * 0.019 + 0.4).r;
    float cFine = texture2D(tPatch, w * 0.17 + 0.13).r;
    // the highest parts of the stone show first where the paving thins out
    gCourt = smoothstep(0.0, 0.16, cm.r * 1.3 - (1.0 - nh.z) * 0.6 - (cFine - 0.35) * 0.5 * (1.0 - cm.r));
    gCourt *= step(0.004, cm.r);
    gDamp = cm.g;
    // no two stretches of a floor wear alike
    float crevice = 1.0 - smoothstep(0.18, 0.73, nh.z);
    cc *= mix(0.65, 1.24, cBig) * mix(0.79, 1.2, cFine) * (1.0 - 0.32 * crevice);
    // (the scans' own hues run strong: a third of the way to grey, then the map's tint)
    cc = mix(cc, vec3(dot(cc, vec3(0.3, 0.59, 0.11))), 0.35) * uCourtTint;
    cc = mix(cc, dot(cc, vec3(0.3, 0.59, 0.11)) * paintHue, uCourtMix.z);
    // soil in the joints, and in drifts over the slabs
    gFill = clamp(smoothstep(0.62, 0.28, nh.z) + smoothstep(0.5, 0.78, cBig + (cFine - 0.5) * 0.35) * 0.7, 0.0, 1.0) * uCourtMix.x;
    cc = mix(cc, d * vec3(1.05, 0.98, 0.86), gFill);
    float moss = smoothstep(0.75, 0.3, nh.z) * smoothstep(0.4, 0.62, texture2D(tPatch, w * 0.041 + 0.77).r + (cFine - 0.5) * 0.4) * uCourtMix.y;
    cc = mix(cc, vec3(0.1, 0.135, 0.035) * (0.55 + 2.2 * g.g), moss);
    diffuseColor.rgb = mix(diffuseColor.rgb, cc, gCourt);
    // wet ground: darker, its hue muted (the sun and the sky shine on it instead)
    vec3 soaked = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), 0.35) * vec3(0.27, 0.255, 0.225);
    diffuseColor.rgb = mix(diffuseColor.rgb, soaked, gDamp);
    gCourtN = vec3((nh.xy * 2.0 - 1.0) * (1.12 + 0.17 * crevice), 0.0);
    gCourtN.z = sqrt(max(0.05, 1.0 - dot(gCourtN.xy, gCourtN.xy)));
    // the worn tops of the stones are smoother than their edges and the soil on them
    gCourtRough = mix(0.48, 0.96, clamp((1.0 - nh.z) * 1.1 + gFill * 0.8 + moss, 0.0, 1.0));
  }`

export const COURT_ROUGH = /* glsl */ `
  roughnessFactor = mix(roughnessFactor, gCourtRough, gCourt);
  roughnessFactor = mix(roughnessFactor, 0.2, gDamp * 0.9);`
