import { AdditiveBlending } from 'three'
import { createMaterial, type ElementalMaterial, type ElementalShaderOptions } from './material.ts'

const emberVortex = /* glsl */ `
  vec4 shade(vec2 p, float r, float t) {
    float spin = angleOf(p) + 4.0 * r - 2.0 * t;
    vec2 curl = vec2(cos(spin), sin(spin)) * r;
    float heat = flow(curl * 5.0 + vec2(cos(t), sin(t)));
    float tongue = 0.5 + 0.5 * sin(3.0 * spin + 4.0 * heat);
    float belt = 1.0 - smoothstep(0.03, 0.34, abs(r - 0.58 + 0.22 * (heat - 0.5)));
    float fire = belt * (0.22 + tongue * (0.4 + heat));
    vec2 fleck = curl * 11.0;
    float spark = step(0.78, hashCell(floor(fleck))) *
                  (1.0 - smoothstep(0.04, 0.22, length(fract(fleck) - 0.5)));
    return vec4(mix(uColor, uHighlight, smoothstep(0.54, 1.32, fire + spark)) * (1.0 + 0.9 * spark + 0.32 * fire), fire + spark);
  }
`

const lavaImpact = /* glsl */ `
  vec4 shade(vec2 p, float r, float t) {
    float front = 0.12 + 0.92 * vLife * (2.0 - vLife);
    if (r > front + 0.12) discard;
    float rock = flow(p * 4.8) - 0.5;
    float ripple = sin(p.y * 24.0 + rock * 8.0 - t * 12.0);
    vec2 warp = vec2(rock + 0.06 * ripple, -0.65 * rock);
    float d = seam(p * 3.3 + warp);
    float vein = 1.0 - smoothstep(0.01, 0.065, d);
    float glow = 1.0 - smoothstep(0.0, 0.19, d);
    float flash = 1.0 - smoothstep(0.0, 0.13, abs(r - front));
    float molten = (vein + 0.5 * glow) * (0.85 + 0.15 * ripple);
    float alpha = molten * (1.0 - smoothstep(front - 0.08, front, r)) + flash;
    return vec4(mix(uColor, uHighlight, vein * 0.72 + flash * 0.28), alpha * (1.0 - vLife));
  }
`

export function createEmberVortex(options: ElementalShaderOptions = {}): ElementalMaterial {
  return createMaterial(options, 0xff4914, 0xffe58a, AdditiveBlending, emberVortex)
}

export function createLavaImpact(options: ElementalShaderOptions = {}): ElementalMaterial {
  return createMaterial(options, 0xf4320c, 0xffcc52, AdditiveBlending, lavaImpact)
}
