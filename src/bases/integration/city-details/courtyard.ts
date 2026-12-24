import * as THREE from 'three'
import type { CityThemeKit } from '../../city-details/theme-kits/index.ts'
import { Noise } from '../../city-details/theme-kits/noise.ts'
import { makeRng } from '../../core/index.ts'
import { zoneOf, type BaseLayout } from '../../layout/index.ts'

// A fine tiling grain over broad, non-repeating wheel tracks, scuffs and worn sand.
export function courtyard(layout: BaseLayout, kit: CityThemeKit) {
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
  sand.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb *= texture2D(map, vMapUv).rrr;')
  }
  const floor = new THREE.PlaneGeometry(78, 80, 200, 208).rotateX(-Math.PI / 2)
  const { position, uv } = floor.attributes
  const yard = zoneOf(layout, 'training-ground').centre
  const colors = []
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
    uv.setXY(i, x / 5, z / 5)
  }
  floor.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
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
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 2.8, -position.getZ(i) / 2.8)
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
