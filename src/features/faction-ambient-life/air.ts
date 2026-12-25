// The city's own air (`lighting-atmosphere/effects.ts`): its clock, wind, sun, sky, fire and fog as uniform objects that it
// writes once a frame for its own smoke and flames. Sharing them is why this plugin has nothing to do in a frame.
import * as THREE from 'three'

export interface Air {
  [name: string]: THREE.IUniform
  uTime: THREE.IUniform<number>
  uNoise: THREE.IUniform<THREE.Texture>
  uFog: THREE.IUniform<THREE.Color>
  uFogK: THREE.IUniform<number>
  uSunCol: THREE.IUniform<THREE.Color>
  uSky: THREE.IUniform<THREE.Color>
  uWind: THREE.IUniform<number>
  uWindDir: THREE.IUniform<THREE.Vector2>
  /** toward the light, never flatter than the plaza's beams */
  uBeam: THREE.IUniform<THREE.Vector3>
  uBeamK: THREE.IUniform<number>
}

const NEEDED = ['uTime', 'uNoise', 'uFog', 'uFogK', 'uSunCol', 'uSky', 'uWind', 'uWindDir', 'uBeam', 'uBeamK'] as const

/** Read off a mesh that is drawn in that air. */
export function airOf(mesh: THREE.Mesh): Air {
  const u = (mesh.material as THREE.ShaderMaterial).uniforms
  for (const k of NEEDED) if (!u?.[k]) throw new Error(`the city's air has no ${k}`)
  return u as Air
}

const PARS = /* glsl */ `
  uniform float uTime;
  uniform float uPace;
  uniform float uFogK;
  varying float vClear;
`

const VERTEX = /* glsl */ `
  ${PARS}
  uniform float uWind;
  uniform vec2 uWindDir;
  float clearAt(vec4 mv) { float d = length(mv.xyz); return exp(-uFogK * uFogK * d * d); }
`

const FRAGMENT = /* glsl */ `
  ${PARS}
  uniform vec3 uFog;
  uniform vec3 uSunCol;
  uniform vec3 uSky;
  // cover and glow (0 covers, 1 only adds), through the renderer's own tone curve, then premultiplied
  void paint(vec3 c, float a, float glow) {
    if (a < 0.004) discard;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow));
  }
`

/** A material in that air. `solid`: it covers and writes depth. */
export function airMaterial(name: string, air: Air, pace: number, own: Record<string, THREE.IUniform>, vertex: string, fragment: string, solid = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name,
    uniforms: { ...air, ...own, uPace: { value: pace } },
    vertexShader: VERTEX + vertex,
    fragmentShader: FRAGMENT + fragment,
    side: THREE.DoubleSide,
    ...(solid ? {} : {
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  })
}

export type Pool = THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>

/** One draw call for all copies of `shape`. */
export function pool(name: string, shape: THREE.BufferGeometry, attributes: Readonly<Record<string, readonly [data: readonly number[], size: number]>>, material: THREE.ShaderMaterial, order: number): Pool {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', shape.getAttribute('position'))
  g.setIndex(shape.index)
  let count = 0
  for (const [key, [data, size]] of Object.entries(attributes)) {
    g.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(data), size))
    count = data.length / size
  }
  g.instanceCount = count
  const mesh = new THREE.Mesh(g, material)
  mesh.name = name
  // (laid out in the shader: its bounds say nothing, and nobody's ray should meet the shape at the origin)
  mesh.frustumCulled = false
  mesh.raycast = () => undefined
  mesh.renderOrder = order
  return mesh
}

/** A card from -1 to 1. */
export function card(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}
