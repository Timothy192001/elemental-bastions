// Dev-only viewer (npm run dev, then /src/bases/city-details/street-props/lab/). Not in the build: nothing imports it.
// `?view=prop&kind=market-stall&faction=flame&variant=0&detail=near`, or `?view=street|forge|square`. `window.lab`.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { FACTION_IDS, type FactionId } from '../../../core/index.ts'
import { createStreetProp, layoutForgeYard, layoutMarketStreet, layoutWellSquare, PROP_KINDS, StreetPropCluster, StreetPropLibrary, type PropDetail, type PropKind } from '../index.ts'

const q = new URLSearchParams(location.search)
const num = (k: string, d: number): number => Number(q.get(k) ?? d)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.setPixelRatio(num('dpr', 1))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = num('exposure', 1)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xaab6c0)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = num('env', 0.45)
const sun = new THREE.DirectionalLight(0xfff0d8, num('sun', 3))
const span = q.get('view') === 'prop' || !q.get('view') ? 5 : 24
sun.position.set(span, span * 1.6, span * 1.1)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.normalBias = 0.02
sun.shadow.bias = -0.0004
Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, far: span * 5 })
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x8d8578, roughness: 0.95 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(num('fov', 38), innerWidth / innerHeight, 0.05, 300)
const faction = (q.get('faction') ?? 'stone') as FactionId
const seed = num('seed', 1)
const updates: ((t: number) => void)[] = []
let cluster: StreetPropCluster | null = null
const view = q.get('view') ?? 'prop'
let target: [number, number, number] = [0, 1, 0]
let eye: [number, number, number] = [2.4, 2.2, 5]
if (view === 'prop') {
  const all = q.get('faction') === 'all'
  const kinds = (q.get('kind') ?? 'market-stall').split(',').filter((k): k is PropKind => (PROP_KINDS as readonly string[]).includes(k))
  const gap = num('gap', 3.4)
  const list = kinds.flatMap((k) => (all ? FACTION_IDS : [faction]).map((f) => ({ k, f })))
  const libs = new Map<FactionId, StreetPropLibrary>()
  list.forEach(({ k, f }, i) => {
    let library = libs.get(f)
    if (!library) libs.set(f, (library = new StreetPropLibrary({ theme: f, seed })))
    const p = createStreetProp(k, { library, variant: num('variant', 0), detail: (q.get('detail') ?? 'near') as PropDetail })
    p.object.position.x = (i - (list.length - 1) / 2) * gap
    p.object.rotation.y = num('yaw', 0)
    scene.add(p.object)
    updates.push((t) => p.update(t))
  })
} else {
  const placements = view === 'forge' ? layoutForgeYard({ seed }) : view === 'square' ? layoutWellSquare({ seed }) : layoutMarketStreet({ seed, length: num('length', 40) })
  cluster = new StreetPropCluster({ theme: faction, seed, placements, near: num('near', 16) })
  scene.add(cluster.group)
  updates.push((t) => cluster!.update(t, camera))
  eye = view === 'forge' ? [2, 4, 8.5] : view === 'square' ? [4, 4, 9] : [0.6, 2.1, 17]
  target = view === 'street' ? [0, 1.4, 0] : [0, 0.8, -0.6]
}
const vec = (k: string, d: [number, number, number]): [number, number, number] => (q.get(k)?.split(',').map(Number) as [number, number, number] | undefined) ?? d
camera.position.set(...vec('eye', eye))
camera.lookAt(...vec('at', target))
function draw(t: number): void {
  for (const u of updates) u(t)
  renderer.render(scene, camera)
}
draw(num('t', 0.8))
declare global {
  interface Window { lab?: unknown }
}
window.lab = { draw, stats: () => cluster?.stats(), info: () => ({ ...renderer.info.render, programs: renderer.info.programs?.length }) }
if (q.has('live')) renderer.setAnimationLoop((ms) => draw(ms / 1000))
