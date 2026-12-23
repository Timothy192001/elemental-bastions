// Dev-only view of a Map Forge arena (src/maps) without the game: its ground, assets, water, air and light in a
// couple of seconds, with draw calls and triangles. Open /tools/arena-lab/?arena=<folder>&tier=high on the dev server
// (npm run dev) and drag to look round, or drive it through window.lab (tools/shots/arena-lab.cjs). Not in the build.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import '../../src/game/atmosphere.ts'
import type { ConcreteTier } from '../../src/game/perf.ts'
import { mountEnvironment } from '../../src/maps/forge/runtime/environment.ts'
import type { ArenaManifest } from '../../src/maps/format.ts'
import { MapForgeArenaLoader } from '../../src/maps/MapForgeArenaLoader.ts'

const query = new URLSearchParams(location.search)
const tier = (query.get('tier') ?? 'high') as ConcreteTier
const url = query.get('url') ?? `/src/maps/arenas/${query.get('arena') ?? 'volcanic-basalt-ridge'}/map-manifest.json`
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.2, 1500)
const controls = new OrbitControls(camera, renderer.domElement)

const t0 = performance.now()
const def = await new MapForgeArenaLoader().load(url)
const loadMs = Math.round(performance.now() - t0)
const forge = def.forge
if (!forge) throw new Error('no arena')
const manifest = (await (await fetch(url)).json()) as ArenaManifest
const light = mountEnvironment(manifest.environment, manifest.bounds.world, { scene, renderer })
const looks = forge.build(scene, tier)
const builtMs = Math.round(performance.now() - t0) - loadMs
// two fighters' worth of size, where a duel starts
for (const z of [0, 7]) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.15, 6, 14), new THREE.MeshStandardMaterial({ color: 0x8a5a4a, roughness: 0.6 }))
  m.position.set(0, forge.heightAt(0, z) + 0.9, z)
  m.castShadow = true
  scene.add(m)
}
looks.photograph(renderer, scene, new THREE.Object3D())

const lab = {
  scene, camera, renderer, looks, ready: true,
  /** Look from a point to a point (heights over the ground) and draw. */
  view(from: [number, number, number], to: [number, number, number], time = 5) {
    camera.position.set(from[0], from[1] + forge.heightAt(from[0], from[2]), from[2])
    controls.target.set(to[0], to[1] + forge.heightAt(to[0], to[2]), to[2])
    camera.lookAt(controls.target)
    return lab.frame(time)
  },
  frame(time: number) {
    camera.updateMatrixWorld()
    light.update({ x: 0, y: 0, z: 4 }, time)
    looks.update(time, camera)
    renderer.render(scene, camera)
    return { loadMs, builtMs, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, ...renderer.info.memory, ...looks.info() }
  },
  /** Pixels that are not numbers, looking all round from the middle (one of them turns into a black block under bloom). */
  nan(): number {
    const size = 256
    const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType })
    const cube = new THREE.CubeCamera(0.2, 1500, target)
    cube.position.set(0, forge.heightAt(0, 0) + 1.5, 0)
    // the assets are only there where the camera looks: once towards each side
    let bad = 0
    for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      lab.view([-x * 3, 2, -z * 3], [x * 20, 2, z * 20])
      cube.update(renderer, scene)
      bad += count()
    }
    target.dispose()
    return bad
    function count(): number {
    let n = 0
    const px = new Uint16Array(size * size * 4)
    for (let f = 0; f < 6; f++) {
      renderer.readRenderTargetPixels(target, 0, 0, size, size, px, f)
      for (const v of px) if ((v & 0x7c00) === 0x7c00) n++
    }
    return n
    }
  },
  /** Take it all away again: what is left on the card. */
  drop() {
    looks.dispose()
    forge.release()
    renderer.render(scene, camera)
    return { ...renderer.info.memory }
  },
}
Object.assign(window, { lab })
lab.view([0, 3.2, -7], [0, 1.6, 6])
if (!query.has('still')) renderer.setAnimationLoop((t) => (controls.update(), lab.frame(t / 1000)))
