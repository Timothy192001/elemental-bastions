import * as THREE from 'three'
import type { EnvironmentPreset, FogSettings, RectBounds, ToneMappingName } from './types.ts'

export interface EnvironmentOptions {
  scene: THREE.Scene
  /** Needed for tone mapping, exposure, shadows and sky reflections. Without it only lights, fog and sky are set. */
  renderer?: THREE.WebGLRenderer
  shadows?: boolean
  /** Shadow map size in texels (default 2048). */
  shadowMapSize?: number
  /** Half width (m) of the area with shadows (default: the whole world, at most 80). It follows `update`'s focus. */
  shadowRadius?: number
}

export interface MountedEnvironment {
  readonly sun: THREE.DirectionalLight
  readonly hemisphere: THREE.HemisphereLight
  readonly sky: THREE.Mesh
  /** Unit vector from the ground towards the sun. */
  readonly sunDirection: THREE.Vector3
  /** Move the shadow area to what the player sees, and drift the clouds (`elapsed`: seconds since the start). Optional: call once a frame. */
  update(focus: { x: number; y: number; z: number }, elapsed?: number): void
  /** Take the lighting out and put the scene and renderer back as they were (unless another map has lit them since). */
  dispose(): void
}

const TONE_MAPPING: Record<ToneMappingName, THREE.ToneMapping> = {
  aces: THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping,
  neutral: THREE.NeutralToneMapping,
  linear: THREE.LinearToneMapping,
  none: THREE.NoToneMapping,
}

export function sunDirection({ sun }: EnvironmentPreset): THREE.Vector3 {
  const elevation = THREE.MathUtils.degToRad(sun.elevation)
  const azimuth = THREE.MathUtils.degToRad(sun.azimuth)
  return new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
}

export function createFog(fog: FogSettings | null): THREE.Fog | THREE.FogExp2 | null {
  if (!fog) return null
  return fog.type === 'linear' ? new THREE.Fog(fog.color, fog.near, fog.far) : new THREE.FogExp2(fog.color, fog.density)
}

/** Light a scene the way the map was lit in Map Forge. */
export function mountEnvironment(preset: EnvironmentPreset, world: RectBounds, options: EnvironmentOptions): MountedEnvironment {
  const { scene, renderer, shadows = true, shadowMapSize = 2048 } = options
  const direction = sunDirection(preset)
  const before = {
    fog: scene.fog,
    background: scene.background,
    environment: scene.environment,
    environmentIntensity: scene.environmentIntensity,
    toneMapping: renderer?.toneMapping,
    exposure: renderer?.toneMappingExposure,
    shadowMap: renderer?.shadowMap.enabled,
  }

  const group = new THREE.Group()
  group.name = 'MapForgeEnvironment'
  const hemisphere = new THREE.HemisphereLight(preset.hemisphere.sky, preset.hemisphere.ground, preset.hemisphere.intensity)
  const sun = new THREE.DirectionalLight(preset.sun.color, preset.sun.intensity)
  const halfWorld = Math.max(world.maxX - world.minX, world.maxZ - world.minZ) / 2
  const shadowRadius = options.shadowRadius ?? Math.min(80, halfWorld * Math.SQRT2)
  const sunDistance = shadowRadius * 2 + 100
  sun.castShadow = shadows && preset.sun.castShadow
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize)
  sun.shadow.camera.left = sun.shadow.camera.bottom = -shadowRadius
  sun.shadow.camera.right = sun.shadow.camera.top = shadowRadius
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = sunDistance * 2
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = Math.max(0.04, (shadowRadius / shadowMapSize) * 1.5)
  const sky = createSky(preset, direction)
  group.add(hemisphere, sun, sun.target, sky)
  scene.add(group)

  // The shadow camera moves in whole texels, or the shadow edges would crawl as the player walks.
  const texel = (shadowRadius * 2) / shadowMapSize
  const toLight = new THREE.Matrix4().lookAt(direction, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))
  const fromLight = toLight.clone().invert()
  const focusPoint = new THREE.Vector3()
  const update = (focus: { x: number; y: number; z: number }, elapsed?: number): void => {
    focusPoint.set(focus.x, focus.y, focus.z).applyMatrix4(fromLight)
    focusPoint.x = Math.round(focusPoint.x / texel) * texel
    focusPoint.y = Math.round(focusPoint.y / texel) * texel
    focusPoint.applyMatrix4(toLight)
    sun.target.position.copy(focusPoint)
    sun.position.copy(focusPoint).addScaledVector(direction, sunDistance)
    if (elapsed !== undefined) (sky.material as THREE.ShaderMaterial).uniforms.time.value = elapsed
  }
  update({ x: (world.minX + world.maxX) / 2, y: 0, z: (world.minZ + world.maxZ) / 2 })

  const fog = createFog(preset.fog)
  const background = new THREE.Color(preset.fog?.color ?? preset.sky.horizon)
  scene.fog = fog
  scene.background = background
  let reflections: THREE.WebGLRenderTarget | undefined
  if (renderer) {
    renderer.toneMapping = TONE_MAPPING[preset.toneMapping]
    renderer.toneMappingExposure = preset.exposure
    if (sun.castShadow) renderer.shadowMap.enabled = true
    reflections = skyReflections(renderer, preset, direction)
    scene.environment = reflections.texture
    scene.environmentIntensity = preset.environmentIntensity
  }

  return {
    sun,
    hemisphere,
    sky,
    sunDirection: direction,
    update,
    dispose() {
      scene.remove(group)
      sun.dispose()
      hemisphere.dispose()
      disposeMesh(sky)
      reflections?.dispose()
      // When the next map is already lit (it was mounted before this one went), its lighting stays.
      if (scene.background !== background) return
      scene.fog = before.fog
      scene.background = before.background
      scene.environment = before.environment
      scene.environmentIntensity = before.environmentIntensity
      if (renderer) {
        renderer.toneMapping = before.toneMapping!
        renderer.toneMappingExposure = before.exposure!
        renderer.shadowMap.enabled = before.shadowMap!
      }
    },
  }
}

function skyReflections(renderer: THREE.WebGLRenderer, preset: EnvironmentPreset, direction: THREE.Vector3): THREE.WebGLRenderTarget {
  const generator = new THREE.PMREMGenerator(renderer)
  const scene = new THREE.Scene()
  const sky = createSky(preset, direction)
  const uniforms = (sky.material as THREE.ShaderMaterial).uniforms
  uniforms.below.value.set(preset.sky.ground)
  // the directional light already is the sun; its disc in the reflections would light everything twice
  uniforms.disc.value = 0
  scene.add(sky)
  const target = generator.fromScene(scene, 0.02)
  generator.dispose()
  disposeMesh(sky)
  return target
}

function createSky({ sky, fog }: EnvironmentPreset, direction: THREE.Vector3): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    name: 'MapForgeSky',
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
    uniforms: {
      sunDirection: { value: direction.clone() },
      horizon: { value: new THREE.Color(sky.horizon) },
      middle: { value: new THREE.Color(sky.middle) },
      zenith: { value: new THREE.Color(sky.zenith) },
      glow: { value: new THREE.Color(sky.glow) },
      below: { value: new THREE.Color(fog?.color ?? sky.horizon) },
      cloudLit: { value: new THREE.Color(sky.cloudLit) },
      cloudShade: { value: new THREE.Color(sky.cloudShade) },
      cloudCover: { value: sky.cloudCover },
      haze: { value: sky.haze },
      disc: { value: 1 },
      time: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        // rotation only: the sky is always centred on the camera and at the far plane
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 sunDirection, horizon, middle, zenith, glow, below, cloudLit, cloudShade;
      uniform float cloudCover, haze, disc, time;
      varying vec3 vDirection;
      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float clouds(vec2 p) {
        float sum = 0.0, weight = 0.5;
        for (int i = 0; i < 4; i++) { sum += weight * noise(p); p = p * 2.03 + 17.1; weight *= 0.5; }
        return sum;
      }
      void main() {
        vec3 d = normalize(vDirection);
        float toSun = max(dot(d, sunDirection), 0.0);
        vec3 color = mix(horizon, middle, smoothstep(0.0, 0.32, d.y));
        color = mix(color, zenith, smoothstep(0.22, 0.95, d.y));
        color += glow * (pow(toSun, 6.0) * 0.12 + pow(toSun, 300.0) * 0.8 * disc);
        if (d.y > 0.01 && cloudCover > 0.0) {
          float c = clouds(d.xz / (d.y + 0.22) * 1.5 + time * vec2(0.006, 0.002));
          float low = mix(0.72, 0.2, cloudCover);
          float amount = smoothstep(low, low + 0.3, c) * smoothstep(0.01, 0.2, d.y);
          float lit = clamp(smoothstep(0.35, 0.8, c) * 0.6 + pow(toSun, 3.0) * 0.7, 0.0, 1.0);
          color = mix(color, mix(cloudShade, cloudLit, lit), amount * 0.85);
        }
        color = mix(color, horizon, haze * smoothstep(0.18, 0.0, abs(d.y)));
        color += glow * 6.0 * disc * smoothstep(0.99925, 0.9997, toSun) * (1.0 - smoothstep(0.7, 0.95, cloudCover));
        color = mix(color, below, smoothstep(0.02, -0.06, d.y));
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material)
  mesh.name = 'MapForgeSky'
  mesh.frustumCulled = false
  // drawn before everything, without depth, so it can never cover the map
  mesh.renderOrder = -1000
  // never in the way of a game's own raycasts
  mesh.raycast = () => {}
  return mesh
}

function disposeMesh(mesh: THREE.Mesh): void {
  mesh.geometry.dispose()
  ;(mesh.material as THREE.Material).dispose()
}
