// Dev-only viewer (npm run dev, then /src/bases/city-expansion/performance-lod-manager/lab/). Not in the build.
// `?tier=high|medium|mobile` holds a tier, `?plain` draws every prop in full at any distance, `?live` walks down the street
// and lets the monitor pick. `window.lab`.
import * as THREE from 'three'
import { FACTION_COLORS, FACTION_IDS, makeRng, type FactionId } from '../../../core/index.ts'
import { StreetPropLibrary, type PropKind } from '../../../city-details/street-props/index.ts'
import { CityLodController, InstancedPropBatcher, createCityPerformance, type CityTier, type LodRanges, type PropKindDef, type PropSpot } from '../index.ts'

const q = new URLSearchParams(location.search)
const f = q.get('faction') as FactionId
const faction = FACTION_IDS.includes(f) ? f : 'stone'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.info.autoReset = false // (else it forgets the shadow pass)
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xaab6c0)
scene.fog = new THREE.Fog(0xaab6c0, 60, 260)
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x7a6a58, 1.6))
const sun = new THREE.DirectionalLight(0xfff0d8, 3)
sun.position.set(40, 60, 30)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 200 })
scene.add(sun, sun.target)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.95 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)

const library = new StreetPropLibrary({ theme: faction, seed: 1, textureSize: 512 })
const fromLibrary = (kind: PropKind, reach: PropKindDef['reach']): PropKindDef => {
  const part = (detail: 'near' | 'far') => [{ geometry: library.geometry(kind, 0, detail), material: library.material, depthMaterial: library.depthMaterial }]
  return { near: part('near'), far: part('far'), reach }
}
const stone = new THREE.MeshStandardMaterial({ color: 0x9b9386, roughness: 0.9 })
const iron = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.5, metalness: 0.8 })
const cloth = new THREE.MeshStandardMaterial({ color: FACTION_COLORS[faction].accent, roughness: 0.9, side: THREE.DoubleSide })
const kinds: Record<string, PropKindDef> = {
  torch: fromLibrary('street-lantern', 'prop'),
  crate: fromLibrary('crates', 'micro'),
  pots: fromLibrary('pottery', 'micro'),
  stall: fromLibrary('market-stall', 'prop'),
  crenellation: { near: [{ geometry: new THREE.BoxGeometry(1.4, 1.5, 1).translate(0, 8.75, 0), material: stone }], reach: 'structure' },
  banner: {
    near: [{ geometry: new THREE.CylinderGeometry(0.05, 0.07, 5, 8).translate(0, 2.5, 0), material: iron }, { geometry: new THREE.PlaneGeometry(0.9, 2.6, 4, 8).translate(0.5, 3.4, 0), material: cloth }],
  },
}
// a giant city's worth: streets 14 m apart inside a wall 300 m long
const spots: PropSpot[] = []
const rng = makeRng(5)
const HALF = 150
for (let x = -HALF + 10; x < HALF - 5; x += 14) {
  for (let z = -HALF + 6; z < HALF - 5; z += 5) {
    for (const side of [-1, 1]) {
      const roll = rng()
      const kind = roll < 0.16 ? 'torch' : roll < 0.45 ? 'crate' : roll < 0.7 ? 'pots' : roll < 0.84 ? 'stall' : 'banner'
      spots.push({ kind, x: x + side * (kind === 'stall' ? 4.4 : 3.4), z: z + rng() * 2, yaw: (-side * Math.PI) / 2 })
    }
  }
}
for (let t = -HALF; t <= HALF; t += 2.6) for (const s of [-HALF, HALF]) spots.push({ kind: 'crenellation', x: t, z: s }, { kind: 'crenellation', x: s, z: t, yaw: Math.PI / 2 })
for (const [x, z, w, d] of [[0, -HALF, 2 * HALF, 2], [0, HALF, 2 * HALF, 2], [-HALF, 0, 2, 2 * HALF], [HALF, 0, 2, 2 * HALF]]) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 8, d), stone)
  wall.position.set(x, 4, z)
  scene.add(wall)
}
const batch = new InstancedPropBatcher({ kinds, spots })
scene.add(batch.group)

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 600)
const place = (z: number, yaw = 0): void => {
  camera.position.set(0, 2.4, z)
  camera.lookAt(Math.sin(yaw) * 10, 2, z - Math.cos(yaw) * 10)
  camera.updateMatrixWorld()
  sun.target.position.set(0, 0, z)
  sun.position.set(40, 60, z + 30)
}
const ALL: LodRanges = { detail: Infinity, micro: Infinity, prop: Infinity, shadow: Infinity, motion: Infinity }
const held = new CityLodController((q.get('tier') as CityTier | null) ?? 'high')
held.addBatch(batch)

/** One frame with a tier held (or everything): what the script took, and what the card was given, shadow pass included. */
function frame(z: number, yaw = 0, tier: CityTier | 'plain' = q.has('plain') ? 'plain' : held.tier, dt = 1 / 60) {
  place(z, yaw)
  const from = performance.now()
  if (tier === 'plain') batch.update(camera, ALL)
  else {
    held.setTier(tier)
    held.update(dt, camera)
  }
  const script = performance.now() - from
  renderer.info.reset()
  renderer.render(scene, camera)
  return { script, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs!.length }
}
declare global {
  interface Window { lab?: unknown }
}
window.lab = { frame, stats: () => batch.stats(), spots: spots.length }
if (q.has('live')) {
  const city = createCityPerformance()
  city.lod.addBatch(batch)
  city.monitor.onChange((tier) => (document.title = tier))
  let was = 0
  renderer.setAnimationLoop((ms) => {
    place(120 - ((ms / 1000) * 5) % 240)
    if (was) city.update((ms - was) / 1000, camera)
    was = ms
    renderer.render(scene, camera)
  })
} else frame(100, 0, undefined, 60)
