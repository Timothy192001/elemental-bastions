import * as THREE from 'three'

export type ShaderQuality = 'low' | 'high'

export interface ElementalShaderOptions {
  quality?: ShaderQuality
  color?: THREE.ColorRepresentation
  highlight?: THREE.ColorRepresentation
}

export interface ElementalMaterial extends THREE.ShaderMaterial {
  uniforms: {
    uTime: THREE.IUniform<number>
    uProgress: THREE.IUniform<number>
    uIntensity: THREE.IUniform<number>
    uColor: THREE.IUniform<THREE.Color>
    uHighlight: THREE.IUniform<THREE.Color>
  }
}

// Reduce time to one eight-second turn before interpolation. Impacts loop once
// per second unless the pool supplies a normalized lifetime.
const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  varying vec2 vPoint;
  varying float vPhase;
  varying float vLife;

  void main() {
    vPoint = uv * 2.0 - 1.0;
    vPhase = fract(uTime * 0.125) * 6.2831853;
    vLife = uProgress < 0.0 ? fract(uTime) : uProgress;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const common = /* glsl */ `
  varying vec2 vPoint;
  varying float vPhase;
  varying float vLife;
  uniform float uIntensity;
  uniform vec3 uColor;
  uniform vec3 uHighlight;

  float hashCell(vec2 cell) {
    vec2 h = fract(cell * vec2(0.3183, 0.3679) + vec2(0.13, 0.71));
    h += dot(h, h.yx + 3.19);
    return fract(h.x * h.y * 3.7);
  }

  float lattice(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hashCell(cell), hashCell(cell + vec2(1.0, 0.0)), f.x),
               mix(hashCell(cell + vec2(0.0, 1.0)), hashCell(cell + 1.0), f.x), f.y);
  }

  float flow(vec2 p) {
    float n = lattice(p);
    #if ASTRA_HIGH
      n = 0.7 * n + 0.3 * lattice(p * 2.13 + 4.7);
    #endif
    return n;
  }

  float angleOf(vec2 p) {
    return dot(p, p) > 0.0001 ? atan(p.y, p.x) : 0.0;
  }

  // Distance to the nearest edge of a hexagonal plate, in cell units.
  float seam(vec2 p) {
    vec2 grid = vec2(1.0, 1.73205);
    vec2 a = mod(p, grid) - 0.5 * grid;
    vec2 b = mod(p + 0.5 * grid, grid) - 0.5 * grid;
    vec2 q = abs(dot(a, a) < dot(b, b) ? a : b);
    return 0.5 - max(q.x, dot(q, vec2(0.5, 0.866025)));
  }
`

/** Use a UV-mapped disk or quad. All effects are single-pass and use straight alpha. */
export function createMaterial(
  options: ElementalShaderOptions, color: number, highlight: number,
  blending: THREE.Blending, effect: string,
): ElementalMaterial {
  return new THREE.ShaderMaterial({
    defines: { ASTRA_HIGH: options.quality === 'high' ? 1 : 0 },
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: -1 },
      uIntensity: { value: 1 },
      uColor: { value: new THREE.Color(options.color ?? color) },
      uHighlight: { value: new THREE.Color(options.highlight ?? highlight) },
    },
    vertexShader,
    fragmentShader: /* glsl */ `
      ${common}
      ${effect}
      void main() {
        float r = length(vPoint);
        if (r >= 1.0 || uIntensity <= 0.0) discard;
        vec4 pixel = shade(vPoint, r, vPhase);
        pixel.a *= uIntensity * (1.0 - smoothstep(0.86, 1.0, r));
        if (pixel.a < 0.004) discard;
        gl_FragColor = vec4(pixel.rgb, min(pixel.a, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending,
    depthWrite: false,
  }) as ElementalMaterial
}
