// Dev-only view of the Hollow Citadel's castle (fortress-visuals.ts, MASTER_PLAN 10.4) on its ground, without the
// game: exact draw calls per chunk near and far. Open http://127.0.0.1:47321/tools/fortress-lab/ and drive it
// through window.lab (tools/shots/fortress-shots.cjs). Not part of the game build.
import * as THREE from 'three'
import { buildFortress } from '../../src/game/fortress-visuals.ts'
import { fortressFeatures } from '../../src/game/fortress.ts'
import { HOLLOW_CITADEL } from '../../src/game/map-defs.ts'
import { registerMap, useMap } from '../../src/game/maps.ts'
import { heightAt } from '../../src/game/terrain.ts'
import { SiegeVisuals } from '../../src/game/siege-visuals.ts'

registerMap(HOLLOW_CITADEL)
useMap(HOLLOW_CITADEL.id)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9b6c2)
scene.fog = new THREE.Fog(0xa9b6c2, 160, 1100)
const sun = new THREE.DirectionalLight(0xffe2bc, 2.6)
sun.position.set(-120, 160, -200)
scene.add(sun, new THREE.HemisphereLight(0xcfe0ff, 0x5a5040, 1.2))
// the ground from terrain.ts, 2 m cells: the citadel and the Long Road up to it (10.18)
const g = new THREE.PlaneGeometry(520, 1100, 260, 550)
g.rotateX(-Math.PI / 2)
g.translate(0, 0, -280)
const p = g.getAttribute('position') as THREE.BufferAttribute
for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)))
g.computeVertexNormals()
scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x6e6a50, roughness: 0.95 })))
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 2000)
const t0 = performance.now()
const looks = buildFortress(scene, fortressFeatures(HOLLOW_CITADEL.fortress ?? { seed: 11 }))
const builtMs = Math.round(performance.now() - t0)

let tools: SiegeVisuals | null = null
const lab = {
  scene,
  /** the siege tools (10.9 looks) before the curtain wall, all at step `t` (0..1): ladders, the ram, a ramp, an ice bridge, an updraft */
  siege(t: number) {
    if (!tools) {
      tools = new SiegeVisuals(scene)
      const top = (x: number, z: number) => heightAt(x, z) + 14.8
      tools.ladder('a', { x: -74, z: 33.6 }, { x: -74, y: top(-74, 40), z: 37.6 })
      tools.ladder('b', { x: -78, z: 33.6 }, { x: -78, y: top(-78, 40), z: 37.6 })
      tools.ram('ram')
      tools.ramp('ramp', { x: -60, z: 19 }, { x: -60, y: top(-60, 40), z: 37.4 })
      tools.bridge('ice', { x: -30, y: heightAt(-30, 21) + 0.2, z: 21 }, { x: -30, y: heightAt(-30, 34) + 0.2, z: 34 })
      tools.updraft('air', -45, 34.5)
    }
    tools.raise('a', t)
    tools.raise('b', t * 0.5)
    tools.ramAt('ram', 0, 29, 0, t * 2 - 1)
    tools.rampRise('ramp', t)
    tools.bridgeGrow('ice', t)
    tools.draftLevel('air', t)
    tools.update(performance.now() / 1000)
    return tools.info()
  },
  view(from: number[], to: number[]) {
    camera.position.set(from[0], from[1], from[2])
    camera.lookAt(to[0], to[1], to[2])
    // twice: moving parts (the catapult arms) set their pose as they are drawn
    lab.frame()
    lab.frame()
  },
  frame() {
    renderer.render(scene, camera)
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
  },
  info: () => looks.info(),
  breakables: () => Object.keys(looks.breakables),
  /** swing a battery's catapult (10.5) */
  fire: (id: string) => looks.fire(id),
  /** how long building the castle and its outworks took (ms) */
  built: builtMs,
  /** show a breakable part at a damage share (10.9): the stage drawn */
  breakTo: (id: string, share: number) => looks.setBreak(id, share),
  breakIds: () => looks.breakIds(),
  /** stages 1-3 are built after load: true once all are; `readyMs` how long after load that took */
  breaksReady: () => looks.breaksReady(),
  readyMs: 0,
  /** a breakable part's middle (world) */
  where(id: string) {
    const o = looks.breakables[id]
    if (!o) return null
    o.updateWorldMatrix(true, true)
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())
    return [c.x, c.y, c.z]
  },
  hide(id: string, on = false) {
    const o = looks.breakables[id]
    if (o) o.visible = on
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
const tReady = performance.now()
const waitReady = () => {
  if (looks.breaksReady()) lab.readyMs = Math.round(performance.now() - tReady)
  else setTimeout(waitReady, 20)
}
waitReady()
lab.view([0, 20, -230], [0, 10, 60])
