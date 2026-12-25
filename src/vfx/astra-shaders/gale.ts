import { AdditiveBlending, NormalBlending } from 'three'
import { createMaterial, type ElementalMaterial, type ElementalShaderOptions } from './material.ts'

const windRibbon = /* glsl */ `
  vec4 shade(vec2 p, float r, float t) {
    if (r < 0.12) discard;
    float angle = angleOf(p) - t * 2.0;
    float gust = flow(p * 2.5 + vec2(cos(t), sin(t))) - 0.5;
    float turn = 3.0 * angle + 12.0 * r + 1.6 * gust;
    float arc = 0.5 + 0.5 * cos(angle * 2.0 - t + r * 5.0);
    float line = abs(fract(turn * 0.159155) - 0.5);
    float silk = 1.0 - smoothstep(0.01, 0.04 + arc * 0.11, line);
    float thread = 1.0 - smoothstep(0.0, 0.025, abs(line - 0.19));
    float alpha = (silk + 0.4 * thread) * (0.2 + 0.8 * arc) * smoothstep(0.12, 0.46, r);
    return vec4(mix(uColor, uHighlight, silk * arc) * (1.0 + 0.65 * thread + 0.32 * arc), alpha);
  }
`

const goldenLeafTrail = /* glsl */ `
  vec4 shade(vec2 p, float r, float t) {
    if (r < 0.24) discard;
    // Two staggered orbits. Nine cells per turn keep the polar seam continuous.
    float orbit = step(0.60, r);
    float spin = angleOf(p) - (2.0 - orbit) * t + 0.32 * orbit;
    float cell = spin * 1.4323945 + 4.5;
    float seed = hashCell(vec2(mod(floor(cell), 9.0), orbit));
    float x = fract(cell) - 0.62;
    float center = 0.42 + 0.36 * orbit + 0.065 * sin(3.0 * spin + t);
    float y = (r - center) * 6.0 + x * (seed - 0.5);
    if (abs(y) > 0.37) discard;
    float width = (0.16 + 0.16 * seed) * max(0.0, 1.0 - abs(x) * 3.6);
    float leaf = 1.0 - smoothstep(0.0, 0.045, abs(y) - width);
    leaf *= 1.0 - smoothstep(0.24, 0.28, abs(x));
    float vein = 1.0 - smoothstep(0.0, 0.05, abs(y));
    float wake = 1.0 - smoothstep(0.0, 0.12, abs(y));
    float trail = smoothstep(-0.62, -0.24, x) * (1.0 - smoothstep(-0.24, 0.0, x));
    float glint = flow(p * 4.0 + vec2(sin(t), cos(t)));
    float light = 0.44 * glint + 0.32 * step(0.0, y) + 0.24 * vein;
    return vec4(mix(uColor, uHighlight, light), leaf + 0.75 * wake * trail);
  }
`

export function createWindRibbon(options: ElementalShaderOptions = {}): ElementalMaterial {
  return createMaterial(options, 0x66c8c5, 0xe3fff6, AdditiveBlending, windRibbon)
}

export function createGoldenLeafTrail(options: ElementalShaderOptions = {}): ElementalMaterial {
  return createMaterial(options, 0xde7713, 0xffef85, NormalBlending, goldenLeafTrail)
}
