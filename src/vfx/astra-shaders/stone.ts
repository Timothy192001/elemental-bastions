import { NormalBlending } from 'three'
import { createMaterial, type ElementalMaterial, type ElementalShaderOptions } from './material.ts'

const earthShockwave = /* glsl */ `
  vec4 shade(vec2 p, float r, float t) {
    float front = 0.14 + 0.84 * vLife * (2.0 - vLife);
    if (r > front + 0.13) discard;
    float grit = flow(p * 7.4) - 0.5;
    float d = r - front + 0.1 * grit;
    float rim = 1.0 - smoothstep(0.01, 0.085, abs(d));
    // Angular fissures widen towards the strike, with short cross fractures.
    float spoke = abs(fract(angleOf(p) * 1.90986 + 0.68 * grit) - 0.5) * r;
    float crosscut = seam(p * 4.3 + vec2(grit, -grit));
    float gap = min(spoke, crosscut + 0.07 * max(grit, 0.0));
    float crack = (1.0 - smoothstep(0.003, 0.028, gap)) * (1.0 - smoothstep(-0.07, 0.0, d));
    float strength = (1.0 - vLife * vLife) * (rim + crack);
    return vec4(mix(uColor, uHighlight, rim) * (0.74 + 0.68 * rim + 0.38 * grit), strength);
  }
`

const monolithDustRing = /* glsl */ `
  vec4 shade(vec2 p, float r, float t) {
    float radius = 0.23 + 0.61 * vLife;
    float width = 0.12 + vLife * 0.17;
    if (abs(r - radius) > width + 0.1) discard;
    vec2 drift = 0.35 * vec2(cos(t), sin(t));
    float dust = flow(p * (6.0 - vLife * 2.8) + drift);
    float d = r - radius + (dust - 0.5) * 0.2;
    float roll = 1.0 - smoothstep(0.0, width, abs(d));
    float lit = smoothstep(-0.14, 0.18, d + 0.24 * (dust - 0.5));
    float alpha = roll * (0.35 + 0.65 * dust) * (1.0 - vLife);
    return vec4(mix(uColor, uHighlight, lit), alpha);
  }
`

export function createEarthShockwave(options: ElementalShaderOptions = {}): ElementalMaterial {
  return createMaterial(options, 0x372219, 0xffc77d, NormalBlending, earthShockwave)
}

export function createMonolithDustRing(options: ElementalShaderOptions = {}): ElementalMaterial {
  return createMaterial(options, 0x85503a, 0xf6d398, NormalBlending, monolithDustRing)
}
