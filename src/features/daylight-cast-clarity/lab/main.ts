// A pale floor at noon with the four factions' throws side by side, drawn by the real pools and shaders, under the ribbons and
// cores the game draws over them (`npm run dev`, then /src/features/daylight-cast-clarity/lab/). Not in the build.
//   ?ours=0 without this feature, ?day=0 at night, ?calm=1 Reduce Motion, ?t=0.2 seconds after the throw, ?close=1 where they land
import * as THREE from 'three'
import { CastEffects } from '../../astra-ref-ability-cast-vfx/effects.ts'
import { useMap } from '../../../game/maps.ts'
import { surfaceAt } from '../../../game/terrain.ts'
import type { Field } from '../../charged-techniques/seam.ts'
import { Pictures as Glows } from '../../combat-trails-sparks/draw.ts'
import { Pool } from '../../combat-trails-sparks/pool.ts'
import { Ribbons } from '../../combat-trails-sparks/ribbons.ts'
import { Fliers } from '../../combat-trails-sparks/sources.ts'
import { Pictures } from '../draw.ts'
import { landMark, launchMark } from '../rules.ts'

type Thing = Field['things'][number]
const ask = new URLSearchParams(location.search)
const num = (k: string, or: number): number => Number(ask.get(k) ?? or)
const [day, calm, ours, until] = [num('day', 1), num('calm', 0), num('ours', 1), num('t', 0.28)]
const DT = 1 / 60

// (the arena's ground is level in the middle)
useMap('ruined-plain')
const base = surfaceAt(0, 4)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(day ? 0xa9c7dd : 0x0a1020)
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200)
const close = num('close', 0)
camera.position.set(-7.5 + close * 4, base + 5.2 - close * 3, -4.5 + close * 8)
camera.lookAt(0, base + 0.2, 3.2 + close * 5)
camera.updateMatrixWorld()
const map = await new THREE.TextureLoader().loadAsync('/textures/' + (ask.get('floor') ?? 'rock_tile_floor') + '_col.jpg')
map.colorSpace = THREE.SRGBColorSpace
map.wrapS = map.wrapT = THREE.RepeatWrapping
map.repeat.set(12, 12)
const ground = new THREE.PlaneGeometry(60, 60, 30, 30).rotateX(-Math.PI / 2)
const spots = ground.attributes.position
for (let i = 0; i < spots.count; i++) spots.setY(i, surfaceAt(spots.getX(i), spots.getZ(i)))
ground.computeVertexNormals()
const floor = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ map, color: 0xfff0da }))
const sun = new THREE.DirectionalLight(0xfff4e0, day ? 4.7 : 0.7)
sun.position.set(3, 8, -2)
scene.add(floor, sun, new THREE.HemisphereLight(0xc5d7ea, 0x7a6246, day ? 1.3 : 0.4))

const pool = new Pool()
const inks = new Ribbons()
const ribbons = new Ribbons()
const pictures = new Pictures(scene, pool)
pictures.stay(true)
const glows = new Glows(scene, new Pool())
const cast = new CastEffects(scene)
pictures.day.value = day
pictures.calm.value = calm
inks.calm = ribbons.calm = cast.calm = calm > 0
const ELEMENTS = ['fire', 'water', 'earth', 'air'] as const
const KINDS = ['bolt', 'shard', 'slab', 'bolt'] as const
const lane = (i: number): number => (i - 1.5) * 3.1
const things = ELEMENTS.map((el, i) => ({ id: i + 1, kind: KINDS[i], el, by: i, x: lane(i), z: 0.6, y: 1.2, yaw: 0, vx: 0, vz: 22, r: 0.36, half: 0.5, high: 1, len: 0, phase: 'live', pt: 0.1 }) as unknown as Thing)
const flying = [new Fliers(inks), new Fliers(ribbons)]
const bodies = { part: () => false }
const step = (t: number): void => {
  if (t === 0) ELEMENTS.forEach((_, i) => {
    pool.lay(i, lane(i), surfaceAt(lane(i), 0), 0, 0, 1, 0, launchMark(1))
    pool.burst(i, 'light', lane(i), base + 1.2, 0.8, 0, 1, 1)
  })
  if (Math.abs(t - 0.1) < DT / 2) ELEMENTS.forEach((el, i) => {
    pool.lay(i, lane(i), surfaceAt(lane(i), 8.4), 8.4, 0, 1, 0, landMark(1))
    pool.burst(i, 'heavy', lane(i), base + 0.9, 8.4, 1, 0, 0.6)
    pool.burst(i, 'heavy', lane(i), base + 0.9, 8.4, -1, 0, 0.6)
    cast.event({ type: 'hit', el, x: lane(i), y: 0.6, z: 8.4, size: 1 } as Parameters<CastEffects['event']>[0])
  })
  for (const r of [inks, ribbons]) r.step(DT)
  pool.step(DT)
  for (const thing of things) thing.z += thing.vz * DT
  for (const f of flying) {
    f.begin(camera)
    f.field(things)
    f.end()
  }
  cast.sync(things, bodies, DT)
}
for (let k = 0; k * DT <= until; k++) step(k * DT)
pictures.drawPieces(pool)
pictures.drawTrails(inks, DT)
glows.drawRibbons(ribbons, DT)
if (!ours) pictures.hide()
renderer.render(scene, camera)
document.title = 'ready'
