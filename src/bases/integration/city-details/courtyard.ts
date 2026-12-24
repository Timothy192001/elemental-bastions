import * as THREE from 'three'
import type { ArtSurfaces } from './art-surfaces.ts'
import type { CityThemeKit } from '../../city-details/theme-kits/index.ts'
import { Noise } from '../../city-details/theme-kits/noise.ts'
import { makeRng } from '../../core/index.ts'
import { distanceToSegment, zoneOf, type BaseLayout } from '../../layout/index.ts'

/** Metres one repeat of the flagstones covers. */
const SLABS = 2.8

/** 0 open sand .. 1 paved: old streets half under the sand, and a band along the foot of the walls. */
export function pavedAt(layout: BaseLayout, x: number, z: number): number {
  const { smoothstep } = THREE.MathUtils
  let k = 0
  for (const p of layout.paths) {
    const half = p.width / 2
    k = Math.max(k, 1 - smoothstep(distanceToSegment(p.start, p.end, x, z), half * 0.45, half * 0.95))
  }
  return Math.max(k, smoothstep(Math.max(Math.abs(x) - 32.6, Math.abs(z) - 35.6), 0, 2))
}

// A fine tiling grain over broad, non-repeating wheel tracks, scuffs and worn sand.
export function courtyard(layout: BaseLayout, kit: CityThemeKit, art: ArtSurfaces) {
  const root = new THREE.Group()
  const plaza = new THREE.Group()
  const noise = new Noise(layout.seed)
  const rng = makeRng(layout.seed)
  const n = 512
  const bytes = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const u = (i % n) / n, v = Math.floor(i / n) / n
    const grit = noise.at(u, v, 170, 166)
    const grains = noise.fbm(u, v, 5, 7, 6) + rng() * 0.52
    const shade = Math.min(255, Math.round(107 + grains * 83 + (grit > 0.81 ? -68 : grit * 32)))
    bytes.set([shade, 250 - grit * 55, shade, 255], i * 4)
  }
  const map = new THREE.DataTexture(bytes, n, n)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  const sand = new THREE.MeshStandardMaterial({
    vertexColors: true, map, bumpMap: map, bumpScale: 0.034, roughnessMap: map, roughness: 1,
  })
  // Reuse the red grain channel for albedo. Green stores roughness.
  const paving = art.paving(kit)
  sand.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb *= texture2D(map, vMapUv).rrr;')
    if (!paving) return
    shader.uniforms.uSlab = { value: paving.maps.map }
    shader.uniforms.uSlabNormal = { value: paving.maps.normalMap }
    shader.uniforms.uSlabRough = { value: paving.maps.roughnessMap }
    shader.uniforms.uSlabTint = { value: paving.tint }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPaved;\nvarying float vPaved;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaved = aPaved;')
    // Sand lies in the joints first, then over the lower edges of the slabs. The mesh is flat and its UVs are metres,
    // so the slabs' normals turn into the world by swapping two axes.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vPaved;
        uniform sampler2D uSlab;
        uniform sampler2D uSlabNormal;
        uniform sampler2D uSlabRough;
        uniform vec3 uSlabTint;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 slabUv = vMapUv * ${(5 / SLABS).toFixed(4)};
        vec3 slab = texture2D(uSlab, slabUv).rgb;
        float bare = smoothstep(0.42, 0.62, vPaved + (slab.g - 0.42) * 0.55);
        slab *= uSlabTint * mix(vec3(1.0), vColor / max(0.05, dot(vColor, vec3(0.333))), 0.35);
        diffuseColor.rgb = mix(diffuseColor.rgb, slab, bare * 0.88);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, texture2D(uSlabRough, slabUv).g, bare);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 slabN = texture2D(uSlabNormal, slabUv).xyz * 2.0 - 1.0;
        normal = normalize(mix(normal, (viewMatrix * vec4(slabN.x, slabN.z, slabN.y, 0.0)).xyz, bare));`)
  }
  const floor = new THREE.PlaneGeometry(78, 80, 200, 208).rotateX(-Math.PI / 2)
  const { position, uv } = floor.attributes
  const yard = zoneOf(layout, 'training-ground').centre
  const colors = []
  const paved = []
  const tint = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i)
    const dust = noise.fbm(uv.getX(i), uv.getY(i), 8, 8, 5)
    const pit = Math.hypot((x - yard.x) / 10.2, (z - yard.z) / 8.5)
    const track = Math.abs(Math.abs(x + 0.42 * Math.sin(z * 0.3)) - 1.12)
    const rut = 1 - Math.max(0, 1 - track / 0.44) * THREE.MathUtils.smoothstep(z, 3, 10) * 0.14
    tint.setHex(pit < 1 ? 0xe9c28b : 0xc79d72).multiplyScalar((0.48 + dust * 0.93) * rut)
    // Darker soil at the foot of the fortifications and beneath the two market rows.
    const edge = Math.max(Math.abs(x) - 33, Math.abs(z) - 36)
    const rows = Math.max(Math.abs(Math.abs(x) - 3.6) - 1.6, Math.abs(z) - 3)
    tint.multiplyScalar(1 - 0.34 * THREE.MathUtils.smoothstep(edge, 0, 4) - 0.36 * (1 - THREE.MathUtils.smoothstep(rows, 0, 1.2)))
    colors.push(tint.r, tint.g, tint.b)
    // worn through in patches, never a clean edge
    paved.push(pavedAt(layout, x, z) * (0.35 + dust * 1.1))
    uv.setXY(i, x / 5, z / 5)
  }
  floor.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  if (paving) floor.setAttribute('aPaved', new THREE.Float32BufferAttribute(paved, 1))
  const earth = new THREE.Mesh(floor, sand)
  earth.receiveShadow = true
  root.add(earth)
  // All overlays are flush with the sand. Offset depth only, never the surface.
  const stone = kit.material('paver').clone()
  const band = kit.material('metal').clone()
  const inlay = kit.material('basalt').clone()
  const geometries: THREE.BufferGeometry[] = [floor]
  for (const [i, material] of [stone, band, inlay].entries()) {
    material.polygonOffset = true
    material.polygonOffsetFactor = material.polygonOffsetUnits = -1 - i
  }
  function ring(parent: THREE.Group, mat: THREE.Material, x: number, z: number, a: number, b: number, scale = 1) {
    const g = new THREE.RingGeometry(a, b, 128).rotateX(-Math.PI / 2).scale(1, 1, scale)
    const { position, uv } = g.attributes
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / SLABS, -position.getZ(i) / SLABS)
    geometries.push(g)
    const mesh = new THREE.Mesh(g, mat)
    mesh.receiveShadow = true
    mesh.position.set(x, 0, z)
    parent.add(mesh)
  }
  const arena = zoneOf(layout, 'arena').centre
  ring(root, stone, arena.x, arena.z, 6.15, 6.5)
  ring(root, band, arena.x, arena.z, 6.5, 6.58)
  ring(root, inlay, yard.x, yard.z, 9.91, 10, 0.833)
  ring(root, stone, yard.x, yard.z, 10, 10.35, 0.833)
  ring(plaza, stone, 0, 2, 0, 14)
  for (const r of [4.5, 11, 13.4]) {
    ring(plaza, band, 0, 2, r - 0.12, r + 0.56)
    ring(plaza, inlay, 0, 2, r, r + 0.44)
  }
  return { root, plaza, dispose() {
    for (const g of geometries) g.dispose()
    for (const m of [stone, band, inlay, sand, map]) m.dispose()
  } }
}
