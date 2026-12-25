import { DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial,
  RepeatWrapping, type Object3D, type Scene } from 'three'
import { makeRng } from '../../bases/core/index.ts'

// One periodic height field. Pack slopes, roughness and cavity depth together
// so the added cost is one mip-filtered lookup, even on the large ground plane.
export function relief() {
  const n = 128
  const rng = makeRng(7319)
  const heights = new Float32Array(n * n)
  const data = new Uint8Array(n * n * 4)
  const at = (x: number, y: number) => (y & (n - 1)) * n + (x & (n - 1))
  for (const step of [32, 8, 2, 1]) {
    const grid = new Float32Array(n * n)
    for (let y = 0; y < n; y += step) for (let x = 0; x < n; x += step) grid[at(x,y)] = rng()
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = x - x % step, j = y - y % step
      const u = (x - i) / step, v = (y - j) / step
      const a = grid[at(i,j)] * (1-u) + grid[at(i+step,j)] * u
      const b = grid[at(i,j+step)] * (1-u) + grid[at(i+step,j+step)] * u
      heights[at(x,y)] += (a * (1-v) + b * v) * 0.25
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = at(x,y), h = heights[k]
    data[4*k] = 128 + 150 * (heights[at(x-1,y)] - heights[at(x+1,y)])
    data[4*k+1] = 128 + 150 * (heights[at(x,y-1)] - heights[at(x,y+1)])
    data[4*k+2] = 255 * h
    data[4*k+3] = 255 * Math.max(0, 1 - h * 1.8)
  }
  const tile = new DataTexture(data, n, n)
  tile.wrapS = tile.wrapT = RepeatWrapping
  tile.generateMipmaps = true
  tile.minFilter = LinearMipmapLinearFilter
  tile.magFilter = LinearFilter
  tile.needsUpdate = true
  return tile
}

const scales = {
  earth: 'vec2(0.30, 0.30)',
  stone: 'vec2(0.23, 0.23)',
  timber: 'vec2(1.6, 0.18)',
  cloth: 'vec2(1.8, 1.8)',
  goods: 'vec2(0.85, 0.55)',
  skyline: 'vec2(0.065, 0.065)',
}

function surface(name: string, parent?: string): keyof typeof scales | undefined {
  if (name === 'courtyard-skyline-glass') return
  if (parent?.startsWith('courtyard-skyline-')) return 'skyline'
  if (name === 'courtyard-earth') return 'earth'
  if (name === 'street-props') return 'goods'
  if (name === 'stall-solid') return 'timber'
  if (name === 'stall-cloth') return 'cloth'
  if (!/^(fort|flame|tide|stone|gale)-/.test(name)) return
  if (name.endsWith('-timber')) return 'timber'
  if (name.endsWith('-cloth')) return 'cloth'
  if (/-(masonry|dressed|cap|basalt)$/.test(name)) return 'stone'
}

const position = `
  vec4 av7Point = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    av7Point = instanceMatrix * av7Point;
  #endif
  av7World = (modelMatrix * av7Point).xyz;
`

// Fog already follows the sky through dusk. Use it in the same output
// colour space as Three's fog, keeping more contrast on the upper roofs.
const haze = `
  #ifdef USE_FOG
    float av7Veil = smoothstep(22.0, 95.0, vFogDepth)
      * mix(0.26, 0.10, smoothstep(3.0, 19.0, av7World.y));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, av7Veil);
  #endif
`

export function finishScene(scene: Scene) {
  const tile = relief()
  const undo = new Map<MeshStandardMaterial, () => void>()
  const dress = (o: Object3D) => {
    if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return
    const m = o.material
    const kind = surface(m.name, o.parent?.name)
    if (!kind || undo.has(m)) return
    const { onBeforeCompile, customProgramCacheKey } = m
    const key = m.customProgramCacheKey() + '|architecture-v7-' + kind
    const compile: typeof onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(m, shader, renderer)
      shader.uniforms.av7Tile = { value: tile }
      shader.vertexShader = 'varying vec3 av7World;\n' +
        shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + position)
      // Reuse the yard's changing collider mask, including after construction.
      const ground = kind === 'earth' && shader.fragmentShader.includes('vec4 ocD =')
      const contact = ground ? 'smoothstep(0.0, 0.55, ocD.g)' :
        '1.0 - smoothstep(0.0, 0.65 + av7Sample.b * 0.55, av7World.y)'
      shader.fragmentShader = 'varying vec3 av7World; uniform sampler2D av7Tile;\n' +
        shader.fragmentShader.replace('#include <lights_physical_fragment>', `
          vec2 av7Uv = av7World.xz + av7World.y * vec2(0.62, -0.84);
          vec4 av7Sample = texture2D(av7Tile, av7Uv * ${scales[kind]});
          vec2 av7Slope = av7Sample.rg - 0.5;
          vec3 av7Tilt = vec3(av7Slope.x, dot(av7Slope, vec2(0.62, -0.84)), av7Slope.y);
          normal = normalize(normal + mat3(viewMatrix) * av7Tilt * ${kind === 'earth' ? '0.85' : '0.48'});
          float av7Foot = ${contact};
          roughnessFactor = clamp(roughnessFactor + 0.46 * (av7Sample.b - 0.59) - 0.06 * av7Foot, 0.18, 1.0);
          diffuseColor.rgb *= (0.84 + 0.36 * av7Sample.b) * (1.0 - 0.17 * av7Foot);
          #include <lights_physical_fragment>
        `).replace('#include <lights_fragment_end>', `
          #include <lights_fragment_end>
          reflectedLight.indirectDiffuse *= 1.0 - 0.32 * av7Sample.a - 0.18 * av7Foot;
        `)
      if (kind === 'skyline') shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>', '#include <fog_fragment>\n' + haze)
    }
    m.onBeforeCompile = compile
    m.customProgramCacheKey = () => key
    m.needsUpdate = true
    const restore = () => {
      m.removeEventListener('dispose', restore)
      undo.delete(m)
      if (m.onBeforeCompile !== compile) return
      m.onBeforeCompile = onBeforeCompile
      m.customProgramCacheKey = customProgramCacheKey
      m.needsUpdate = true
    }
    undo.set(m, restore)
    m.addEventListener('dispose', restore)
  }
  scene.traverse(dress)
  const added = ({ child }: { child: Object3D }) => {
    if (child.name === 'marketplace-stalls') child.traverse(dress)
  }
  scene.addEventListener('childadded', added)
  return () => {
    scene.removeEventListener('childadded', added)
    for (const restore of undo.values()) restore()
    tile.dispose()
  }
}
