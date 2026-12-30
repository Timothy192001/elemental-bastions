// The building kit supplies the joint relief, normals and packed occlusion/roughness.
// A second, much larger repeat carries rain tracks, dirt, soot and old fractures.
// Nothing projects out of the wall onto the breach and impact decals.
import * as THREE from 'three'
import { surfaceMaterial } from '../../bases/city-details/modular-buildings/surfaces.ts'
import { makeRng } from '../../bases/core/index.ts'

export function weatherMap(seed: number, size: number): THREE.DataTexture {
  const random = makeRng(seed)
  const pixels = new Uint8Array(size * size * 4)
  const mask = size - 1
  const grid = new Float32Array(size * size)
  // Stretched runoff, broad damp patches and fine mineral grain in separate channels.
  function layer(channel: number, nx: number, ny: number, amount: number): void {
    nx = Math.min(nx, size)
    ny = Math.min(ny, size)
    for (let i = 0; i < nx * ny; i++) grid[i] = random() * amount
    for (let y = 0; y < size; y++) {
      const v = y * ny / size
      const a = Math.floor(v) * nx
      const b = ((Math.floor(v) + 1) % ny) * nx
      const f = v % 1
      for (let x = 0; x < size; x++) {
        const u = x * nx / size
        const l = Math.floor(u), r = (l + 1) % nx
        const top = grid[a + l] + (grid[a + r] - grid[a + l]) * (u % 1)
        const bottom = grid[b + l] + (grid[b + r] - grid[b + l]) * (u % 1)
        pixels[(y * size + x) * 4 + channel] += Math.round(top + (bottom - top) * f)
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    layer(0, 32 << i, 4 << i, 108 - 30 * i)
    layer(1, 4 << i, 4 << i, 108 - 30 * i)
    layer(2, 32 << i, 32 << i, 60)
  }
  function split(x: number, y: number, angle: number, length: number, width: number): void {
    for (let i = 0; i < length; i++) {
      if (i % 6 === 0) angle += random() - 0.5
      if (width > 150 && random() < 0.06) split(x, y, angle + (random() < 0.5 ? 1 : -1), length * 0.36, 128)
      x += Math.sin(angle) + (random() - 0.5) * 0.7
      y += Math.cos(angle)
      const at = (((Math.floor(y) & mask) * size + (Math.floor(x) & mask)) * 4) + 3
      pixels[at] = Math.max(pixels[at], width * (1 - i / length))
    }
  }
  for (let i = 0; i < 15; i++) split(random() * size, random() * size, random() * 6.28, size * 0.25, 255)
  const map = new THREE.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

export function dressStone(stone: THREE.MeshStandardMaterial, weather: THREE.Texture): () => void {
  const previous = {
    map: stone.map, normalMap: stone.normalMap, aoMap: stone.aoMap, roughnessMap: stone.roughnessMap,
    onBeforeCompile: stone.onBeforeCompile, customProgramCacheKey: stone.customProgramCacheKey,
  }
  const kit = surfaceMaterial('ashlar')
  stone.map = kit.map
  stone.normalMap = kit.normalMap
  stone.aoMap = kit.aoMap
  stone.roughnessMap = kit.roughnessMap
  const key = stone.customProgramCacheKey()
  stone.customProgramCacheKey = () => key + '|siege-coursed'
  stone.onBeforeCompile = function (shader, renderer) {
    previous.onBeforeCompile.call(this, shader, renderer)
    shader.uniforms.ebRainTracks = { value: weather }
    shader.vertexShader = 'varying vec3 ebFortPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec4 fortPoint = vec4(position, 1.);
      #ifdef USE_INSTANCING
        fortPoint = instanceMatrix * fortPoint;
      #endif
      ebFortPos = (modelMatrix * fortPoint).xyz;
    `)
    shader.fragmentShader = 'uniform sampler2D ebRainTracks; varying vec3 ebFortPos;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 faceCoord = vec2(ebFortPos.x + ebFortPos.z, ebFortPos.y);
        vec4 rock = texture2D(ebRainTracks, faceCoord / 10.7);
        float grain = texture2D(ebRainTracks, faceCoord / 2.37).b;
        float seam = 1. - smoothstep(.32, .59, sampledDiffuseColor.g);
        float damp = 1. - smoothstep(.1, 2.7, ebFortPos.y + 3. * (rock.g - .5));
        float growth = smoothstep(.53, .81, rock.g + .36 * damp + .12 * seam + .45 * (grain - .5));
        float soot = smoothstep(.60, .83, rock.r + .29 * (rock.b - .5));
        float wear = smoothstep(.48, .8, grain) * seam;
        diffuseColor.rgb *= (1.32 + .58 * (grain - .5) + .61 * (rock.b - .5))
          * (1. - .42 * seam + .18 * wear) * (1. - .79 * rock.a)
          * (1. - .53 * soot) * (1. - .26 * damp);
        diffuseColor.rgb *= mix(vec3(1.), vec3(.46,.57,.25), growth);
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - .18 * damp + .12 * seam, .36, 1.);
      `)
  }
  stone.needsUpdate = true
  return () => {
    Object.assign(stone, previous)
    stone.needsUpdate = true
  }
}

// SiegeWorld merges the cylinders (one UV repeat for the entire drum) with
// metre-tiled boxes. The curved triangles have a different normal at each end.
export function courses(geo: THREE.BufferGeometry): () => void {
  const old = geo.getAttribute('uv')
  const uv = old.clone()
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal')
  for (let i = 0; i < p.count; i += 3) {
    const curved = n.getX(i) !== n.getX(i + 1) || n.getX(i) !== n.getX(i + 2)
    for (let j = i; j < i + 3; j++) {
      const x = p.getX(j), y = p.getY(j), z = p.getZ(j)
      const horizontal = Math.abs(n.getY(j)) > 0.7
      const u = curved ? old.getX(j) * 18 : Math.abs(n.getX(j)) > 0.7 ? z : x
      uv.setXY(j, u / 2.45, (horizontal ? z : y) / 2.16)
    }
  }
  geo.setAttribute('uv', uv)
  return () => { geo.setAttribute('uv', old) }
}

// Retain the moving door mesh and exact surface depths used by the gate marks.
// The host puts the eleven planks first and the three straps last.
export function ironwork(door: THREE.Mesh): () => void {
  const original = door.geometry, material = door.material
  const geo = original.clone()
  const p = geo.getAttribute('position'), uv = geo.getAttribute('uv'), c = geo.getAttribute('color')
  const straps = p.count - 3 * 36
  const tone = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i)
    const iron = i >= straps
    tone.set(iron ? 0x696566 : Math.floor(i / 36) % 2 ? 0x995f36 : 0x81492a)
    tone.multiplyScalar(0.5 + 0.5 * THREE.MathUtils.smoothstep(y, 0, 2))
    c.setXYZ(i, tone.r, tone.g, tone.b)
    uv.setXY(i, iron ? x : y * 0.51, iron ? y : x)
  }
  geo.clearGroups()
  geo.addGroup(0, straps, 0)
  geo.addGroup(straps, p.count - straps, 1)
  door.geometry = geo
  door.material = [surfaceMaterial('wood'), surfaceMaterial('metal')]
  return () => {
    door.geometry = original
    door.material = material
    geo.dispose()
  }
}
