import { AdditiveBlending, NormalBlending } from 'three'
import { createMaterial, type ElementalMaterial, type ElementalShaderOptions } from './material.ts'

const waterCaustics = /* glsl */ `
  vec4 shade(vec2 p, float r, float t) {
    vec2 drift = vec2(cos(t), sin(t));
    float swell = flow(p * 2.6 + drift) - 0.5;
    vec2 q = p * 3.1 + vec2(swell, -swell) * 0.9;
    q += 0.17 * sin(q.yx * 3.0 + 2.0 * t);
    float d = seam(q + drift * 0.3);
    float line = 1.0 - smoothstep(0.0, 0.09, d);
    float glint = line * (0.5 + 0.5 * sin(9.0 * r + 4.0 * t + swell * 6.0));
    return vec4(mix(uColor, uHighlight, glint) * (1.0 + 0.78 * glint * glint), 0.11 + line * 0.36 + glint * 0.55);
  }
`

// Trace into a procedural layer beneath the ice so no scene capture is required.
const frostRefraction = /* glsl */ `
  vec4 shade(vec2 p, float r, float t) {
    vec2 q = p * 4.0;
    float grain = flow(q * 1.6);
    q += 0.24 * grain;
    // Split a slanted grid along the diagonal. Each facet tips the ray in
    // a different direction and catches light along the same three edges.
    q.x += 0.5 * q.y;
    vec2 cell = fract(q);
    float diagonal = cell.x - cell.y;
    vec2 facet = cell - 0.5 + sign(diagonal) * vec2(0.22, -0.22);
    vec3 tilt = normalize(vec3(facet + 0.35 * p, 1.0));
    vec3 ray = refract(vec3(0.0, 0.0, -1.0), tilt, 0.76);
    vec2 below = p + ray.xy * 0.85;
    float light = sin(dot(below, vec2(12.0, 6.0)) + 2.0 * t + 3.0 * grain);
    float frost = smoothstep(0.47, 0.94, r + 0.22 * (grain - 0.5));
    vec2 edge = min(cell, 1.0 - cell);
    float vein = 1.0 - smoothstep(0.0, 0.045, min(abs(diagonal), min(edge.x, edge.y)));
    float shine = clamp(0.23 + 0.2 * light + 0.44 * frost + vein * 0.56, 0.0, 1.0);
    return vec4(mix(uColor, uHighlight, shine), 0.23 + 0.64 * shine);
  }
`

export function createWaterCaustics(options: ElementalShaderOptions = {}): ElementalMaterial {
  return createMaterial(options, 0x178ccf, 0xafffff, AdditiveBlending, waterCaustics)
}

export function createFrostRefraction(options: ElementalShaderOptions = {}): ElementalMaterial {
  return createMaterial(options, 0x3174ba, 0xe2ffff, NormalBlending, frostRefraction)
}
