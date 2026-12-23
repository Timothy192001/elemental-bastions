// Still and open water: three's own standard shader (so the sky, the sun and the fog treat it like everything else)
// with moving small waves, a colour that deepens with the water under it, foam along the shore, and, for a basin, the
// picture of the columns round it (taken once, corrected for where you stand).
import * as THREE from 'three'
import { noise2 } from '../forge/assets/core/noise.ts'
import type { Heightfield } from '../forge/runtime/heightfield.ts'
import type { WaterDef } from '../format.ts'

/** A tiling normal map of small waves with their height in blue. */
function waveTexture(size: number): THREE.DataTexture {
  const h = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [x / size, y / size]
      let sum = 0
      for (let o = 0, f = 4, a = 0.5; o < 4; o++, f *= 2, a *= 0.52) sum += (1 - Math.abs(noise2(u * f, v * f, 11 + o * 7, f)) * 1.4) * a
      h[y * size + x] = sum
    }
  }
  const data = new Uint8Array(size * size * 4)
  const at = (x: number, y: number): number => h[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * size * 0.05
      const ny = (at(x, y - 1) - at(x, y + 1)) * size * 0.05
      const l = 1 / Math.hypot(nx, ny, 1)
      const o = (y * size + x) * 4
      data[o] = (nx * l * 0.5 + 0.5) * 255
      data[o + 1] = (ny * l * 0.5 + 0.5) * 255
      data[o + 2] = Math.max(0, Math.min(255, at(x, y) * 255))
      data[o + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

export interface Water {
  meshes: THREE.Mesh[]
  time: { value: number }
  /** Use this picture for what it mirrors. */
  mirror(cube: THREE.Texture): void
  dispose(): void
}

/** Triangles only where there is water (and a little past the shore, where the depth fades it out). */
function waterGeometry(field: Heightfield, level: number, keep: (x: number, z: number) => boolean): THREE.BufferGeometry | null {
  const step = 2
  const nx = Math.max(1, Math.round((field.maxX - field.minX) / step))
  const nz = Math.max(1, Math.round((field.maxZ - field.minZ) / step))
  const pos: number[] = []
  const depth: number[] = []
  const idx: number[] = []
  const ids = new Map<number, number>()
  const X = (i: number): number => field.minX + ((field.maxX - field.minX) * i) / nx
  const Z = (j: number): number => field.minZ + ((field.maxZ - field.minZ) * j) / nz
  const id = (i: number, j: number): number => {
    const key = j * (nx + 1) + i
    let v = ids.get(key)
    if (v === undefined) {
      v = pos.length / 3
      ids.set(key, v)
      pos.push(X(i), level, Z(j))
      depth.push(level - field.heightAt(X(i), Z(j)))
    }
    return v
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (!keep(X(i + 0.5), Z(j + 0.5))) continue
      let low = Infinity
      for (let a = 0; a <= 2; a++) for (let b = 0; b <= 2; b++) low = Math.min(low, field.heightAt(X(i + a / 2), Z(j + b / 2)))
      if (low > level) continue
      const [a, b, c, d] = [id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i + 1, j)]
      idx.push(a, b, d, b, c, d)
    }
  }
  if (!idx.length) return null
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** The sea past the drawn land: from the land's square edge out to the horizon. */
function seaGeometry(field: Heightfield, level: number): THREE.BufferGeometry {
  const pos: number[] = []
  const depth: number[] = []
  const idx: number[] = []
  const n = 24
  const rings = [1, 1.6, 3, 7, 14]
  const half = [(field.maxX - field.minX) / 2, (field.maxZ - field.minZ) / 2]
  const mid = [(field.maxX + field.minX) / 2, (field.maxZ + field.minZ) / 2]
  for (const k of rings) {
    for (let s = 0; s < 4 * n; s++) {
      const side = Math.floor(s / n)
      const t = ((s % n) / n) * 2 - 1
      const [x, z] = [[t, -1], [1, t], [-t, 1], [-1, -t]][side]
      pos.push(mid[0] + x * half[0] * k, level, mid[1] + z * half[1] * k)
      depth.push(k === 1 ? Math.max(0.5, level - field.heightAt(mid[0] + x * half[0], mid[1] + z * half[1])) : 30)
    }
  }
  const m = 4 * n
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let s = 0; s < m; s++) {
      const [a, b] = [r * m + s, r * m + ((s + 1) % m)]
      idx.push(a, b, a + m, b, b + m, a + m)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export function buildWater(def: WaterDef, field: Heightfield, lean: boolean): Water {
  const waves = waveTexture(lean ? 128 : 256)
  const time = { value: 0 }
  const materials: THREE.MeshStandardMaterial[] = []
  const make = (still: boolean): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: still ? 0.03 : 0.12, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: still ? 1.6 : 1 })
    m.name = still ? 'arena-basin' : 'arena-sea'
    m.userData.solid = true
    const box = def.mirror
    const uniforms = {
      uWaves: { value: waves },
      uTime: time,
      uShallow: { value: new THREE.Color(def.shallow) },
      uDeep: { value: new THREE.Color(def.deep) },
      uClear: { value: def.clarity },
      uChop: { value: still ? def.waves * 0.3 : def.waves },
      uBoxMin: { value: new THREE.Vector3(box ? box.x - box.half : 0, def.level - 0.5, box ? box.z - box.half : 0) },
      uBoxMax: { value: new THREE.Vector3(box ? box.x + box.half : 0, def.level + (box?.height ?? 1), box ? box.z + box.half : 0) },
      uEye: { value: new THREE.Vector3(box?.x ?? 0, def.level + MIRROR_EYE, box?.z ?? 0) },
    }
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aDepth;\nvarying float vDepth;\nvarying vec3 vArenaP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepth = aDepth;\nvArenaP = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${still ? '#define STILL' : ''}\n${PARS}`)
        .replace('#include <map_fragment>', COLOR)
        .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( waN, 0.0 ) ).xyz );')
      if (still) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <envmap_physical_pars_fragment>',
          THREE.ShaderChunk.envmap_physical_pars_fragment.replace('reflectVec = inverseTransformDirection( reflectVec, viewMatrix );', 'reflectVec = waMirror( inverseTransformDirection( reflectVec, viewMatrix ) );'),
        )
      }
      // seen flat along the water it is all reflection
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float waF = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 5.0 );
        diffuseColor.a = max( diffuseColor.a, ( 0.08 + 0.92 * waF ) * smoothstep( 0.0, 0.05, vDepth ) );
        // the sky's own mist takes over at the horizon
        diffuseColor.a *= smoothstep( 1000.0, 330.0, length( vViewPosition ) );
        #include <opaque_fragment>`)
    }
    m.customProgramCacheKey = () => `eb-arena-water|${still}`
    materials.push(m)
    return m
  }
  const meshes: THREE.Mesh[] = []
  const inBasin = (x: number, z: number): boolean => !!def.mirror && Math.max(Math.abs(x - def.mirror.x), Math.abs(z - def.mirror.z)) < def.mirror.half + 1
  const add = (g: THREE.BufferGeometry | null, m: () => THREE.MeshStandardMaterial): void => {
    if (!g) return
    const mesh = new THREE.Mesh(g, m())
    mesh.name = 'arena-water'
    mesh.receiveShadow = true
    mesh.renderOrder = 1
    mesh.userData.solid = true
    meshes.push(mesh)
  }
  const basin = def.mirror ? waterGeometry(field, def.level, inBasin) : null
  add(basin, () => make(true))
  const open = waterGeometry(field, def.level, (x, z) => !inBasin(x, z))
  const sea = def.sea ? seaGeometry(field, def.level) : null
  if (open || sea) {
    const shared = make(false)
    add(open, () => shared)
    add(sea, () => shared)
  }
  return {
    meshes,
    time,
    mirror(cube) {
      const still = materials.find((m) => m.name === 'arena-basin')
      if (!still) return
      still.envMap = cube
      still.needsUpdate = true
    },
    dispose() {
      for (const m of meshes) m.geometry.dispose()
      for (const m of materials) m.dispose()
      waves.dispose()
    },
  }
}

/** Metres over the water the mirrored picture is taken from. */
export const MIRROR_EYE = 1.1

const PARS = /* glsl */ `
varying float vDepth;
varying vec3 vArenaP;
uniform sampler2D uWaves;
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform float uClear;
uniform float uChop;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform vec3 uEye;
#ifdef STILL
// the picture was taken from the basin's middle: bend the ray to where it meets the columns' box from here
vec3 waMirror( vec3 r ) {
  r.y = abs( r.y ) + 1e-4;
  vec3 far = max( ( uBoxMax - vArenaP ) / r, ( uBoxMin - vArenaP ) / r );
  float t = min( min( far.x, far.y ), far.z );
  return normalize( vArenaP + r * t - uEye );
}
#endif
`

const COLOR = /* glsl */ `
vec2 waP = vArenaP.xz;
float waFar = smoothstep( 260.0, 30.0, length( vViewPosition ) );
vec4 w1 = texture2D( uWaves, waP * 0.071 + uTime * vec2( 0.011, 0.006 ) );
vec4 w2 = texture2D( uWaves, waP * 0.163 + uTime * vec2( - 0.013, 0.017 ) + 0.37 );
vec4 w3 = texture2D( uWaves, waP * 0.017 + uTime * vec2( 0.004, - 0.003 ) );
vec2 waS = ( w1.xy + w2.xy - 1.0 ) * ( 0.25 + 0.75 * waFar ) + ( w3.xy - 0.5 ) * 1.4;
vec3 waN = normalize( vec3( waS.x * uChop, 1.0, waS.y * uChop ) );
float waThick = 1.0 - exp( - max( vDepth, 0.0 ) * uClear );
diffuseColor.rgb = mix( uShallow, uDeep, waThick );
diffuseColor.a = mix( 0.12, 0.96, waThick ) * smoothstep( - 0.01, 0.05, vDepth );
#ifndef STILL
  // foam: a lacy line that runs up and draws back, and flecks further out
  float waRun = vDepth - 0.16 - 0.12 * sin( uTime * 0.55 + w3.z * 7.0 );
  float waFoam = smoothstep( 0.3, 0.0, abs( waRun ) ) * smoothstep( 0.42, 0.66, w1.z * 0.55 + w2.z * 0.55 );
  waFoam += smoothstep( 0.79, 0.96, w1.z * 0.6 + w2.z * 0.55 ) * 0.22 * uChop * waFar;
  waFoam = clamp( waFoam, 0.0, 0.85 );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.9, 0.91 ), waFoam );
  diffuseColor.a = max( diffuseColor.a, waFoam * smoothstep( - 0.02, 0.03, vDepth ) );
#endif
`
