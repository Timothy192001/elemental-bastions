import * as THREE from 'three'
import type { FactionId } from '../bases/core/types.ts'
import { noiseUniform } from './element-glsl.ts'
import type { SkyLook } from './sky.ts'

const vector = () => ({ value: new THREE.Vector3() })
export function skyUniforms() {
  return {
    uSun: vector(), uGround: vector(), uHorizon: vector(), uMid: vector(), uZenith: vector(),
    uGlow: vector(), uCloudLit: vector(), uCloudShade: vector(), uClimate: vector(),
    uNoise: noiseUniform(), uTime: { value: 0 }, uCover: { value: 0 }, uHaze: { value: 0 },
    uCloudEdge: { value: 0 }, uCloudAlpha: { value: 0 }, uLight: { value: 1 }, uDisc: { value: 1 },
  }
}

export function setSky(u: ReturnType<typeof skyUniforms>, faction: FactionId, look: SkyLook): void {
  u.uClimate.value.set(+(faction === 'flame'), +(faction === 'tide' || !!look.fogClose), +(faction === 'gale'))
  u.uHorizon.value.fromArray(look.horizon)
  u.uMid.value.fromArray(look.mid)
  u.uZenith.value.fromArray(look.zenith)
  u.uGlow.value.fromArray(look.glow)
  u.uCloudLit.value.fromArray(look.cloudLit)
  u.uCloudShade.value.fromArray(look.cloudShade)
  u.uCover.value = look.cloudCover
  u.uHaze.value = look.haze
  u.uCloudEdge.value = look.cloudEdge ?? 0.3
  u.uCloudAlpha.value = look.cloudAlpha ?? 0.8
}

// Same program for the field, city and their reflection captures. Scrolling
// noise scales give the cloud shelf a lit edge without marching the view ray.
export function skyMaterial(uniforms: ReturnType<typeof skyUniforms>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform sampler2D uNoise;
      uniform vec3 uSun, uGround, uHorizon, uMid, uZenith, uGlow, uCloudLit, uCloudShade;
      uniform vec3 uClimate;
      uniform float uTime, uCover, uHaze, uCloudEdge, uCloudAlpha, uLight, uDisc;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        float ash = uClimate.x, moon = uClimate.y, wind = uClimate.z;
        float sd = clamp(dot(d, uSun), 0.0, 1.0);
        float toward = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5));
        vec3 horizon = mix(uHorizon, uMid, 0.35 * (1.0 - toward));
        vec3 col = mix(horizon, uMid, smoothstep(0.0, 0.32, h));
        col = mix(col, uZenith, smoothstep(0.18, 0.88, h));
        float clearSky = uDisc * (1.0 - smoothstep(0.74, 0.96, uCover));
        float halo = pow(sd, 7.0) * 0.22 + pow(sd, 105.0) * 0.42;
        col += uGlow * halo * clearSky;
        float cover = 0.0;
        if (h > 0.005) {
          vec2 uv = d.xz / (0.18 + h) * vec2(0.24 - moon * 0.14, 0.32);
          vec2 drift = vec2(0.003 + wind * 0.006, 0.001) * uTime;
          vec4 billow = texture2D(uNoise, uv + drift);
          vec4 detail = texture2D(uNoise, uv * 3.4 + drift * 2.7 + 0.16 * billow.rg);
          vec4 wisps = texture2D(uNoise, uv * 8.2 - drift * 1.6 + detail.rg * 0.07);
          float mass = dot(billow.rg, vec2(0.52, 0.22)) + detail.g * 0.18 + wisps.r * 0.08;
          // Gale's low deck breaks into islands above the horizon.
          mass += wind * 0.31 * (1.0 - smoothstep(0.05, 0.26, h));
          float base = mix(0.77, 0.18, uCover);
          float depth = smoothstep(base, base + uCloudEdge, mass);
          cover = depth * smoothstep(0.005, 0.105, h) * uCloudAlpha;
          float lip = 1.0 - smoothstep(base, base + uCloudEdge + 0.13, mass);
          float light = lip * (0.48 + 0.52 * toward) + pow(sd, 5.0) * 0.55 + 0.16 * detail.r;
          light += ash * (1.0 - smoothstep(0.05, 0.32, h)) * 0.35;
          col = mix(col, mix(uCloudShade, uCloudLit, clamp(light, 0.0, 1.0)), cover);
          if (moon > 0.0) {
            // Curtains of polar light behind the cirrus, fading into the low mist.
            float veil = h - 0.44 - 0.115 * sin(d.x * 6.0 + d.z * 3.0 + uTime * 0.06);
            float folds = texture2D(uNoise, d.xz * 3.0 + drift * 0.6).g;
            float curtain = exp(-abs(veil - 0.055 * folds) * 13.0) * (0.35 + folds);
            col += vec3(0.025, 0.2, 0.135) * curtain * (1.0 - cover) * clearSky * moon;
            vec2 star = d.xz / (h + 0.5) * 85.0;
            float seed = texture2D(uNoise, (floor(star) + 0.5) / 128.0).a;
            float spark = 1.0 - smoothstep(0.0, 0.16, length(fract(star) - 0.5));
            col += uGlow * spark * step(0.985, seed) * smoothstep(0.16, 0.5, h) * (1.0 - cover) * moon;
          }
        }
        col = mix(col, uHorizon, uHaze * (1.0 - smoothstep(0.0, 0.19, h)));
        vec3 radiance = pow(max(col, vec3(0.0)), vec3(2.2)) * uLight;
        float radius = mix(0.029, 0.042, moon);
        float dist = length(d - uSun);
        float disc = 1.0 - smoothstep(radius - 0.002, radius + 0.002, dist);
        vec3 core = mix(vec3(5.0, 3.7, 1.8), vec3(1.15, 1.6, 2.2), moon);
        float transmission = clearSky * (1.0 - 0.88 * cover) * sqrt(uLight);
        radiance += (core * disc + uGlow * exp(-dist * 24.0) * 0.95) * transmission;
        #ifdef ENV
          radiance = mix(pow(uGround, vec3(2.2)), radiance, smoothstep(-0.12, 0.0, d.y));
        #endif
        gl_FragColor = vec4(radiance, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
