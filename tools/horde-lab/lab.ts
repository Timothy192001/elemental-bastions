// Dev-only view of the Fortress Siege horde (horde.ts + horde-visuals.ts) before game.ts wires it in.
// Open http://127.0.0.1:47321/tools/horde-lab/ and drive it through window.lab (tools/shots/horde.cjs).
// A stand-in player at the origin cuts the nearest foe every 0.45 s; a few Legion benders (violet glow) stand
// among the ranks to show the two tiers side by side. Not part of the game build.
import * as THREE from 'three'
import { Crowd } from '../../src/game/crowd.ts'
import { HordeVisuals } from '../../src/game/horde-visuals.ts'
import { HORDE, hitArc, nearestHorde, newHorde, orderLine, rankSpots, spawnHorde, splitHorde, stepHorde, type HordeFoe } from '../../src/game/horde.ts'
import { LEGION } from '../../src/game/legion.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xb9c6cf)
scene.fog = new THREE.Fog(0xb9c6cf, 60, 220)
const sun = new THREE.DirectionalLight(0xffe6c4, 3)
sun.position.set(30, 50, -20)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
const sc = sun.shadow.camera as THREE.OrthographicCamera
sc.left = sc.bottom = -45; sc.right = sc.top = 45; sc.far = 160
scene.add(sun, sun.target)
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 1.1))
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0x6f6a4a, roughness: 0.95 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 600)

const crowd = new Crowd(scene)
const vis = new HordeVisuals(scene, crowd)
let horde = newHorde(HORDE.cap.desktop, 'samurai', 5)
const me: HordeFoe = { x: 0, z: 0, y: 0, alive: true }
const benders: { x: number; z: number; yaw: number }[] = []
let cutT = 0, myYaw = 0, swingT = -1, time = 0
const flat = () => 0

const lab = {
  ready: false,
  horde: () => horde,
  async load() {
    const ok = await vis.prepare()
    await crowd.prepare('fire')
    await crowd.warm(renderer, scene, camera)
    lab.ready = ok
    return ok
  },
  /** a garrison of `n` defenders in ranks `z` m north of the player, facing south; split as the plan says */
  setup(n: number, z = 30, cols = 24) {
    horde = newHorde(Math.max(HORDE.cap.desktop, n), 'samurai', 5)
    benders.length = 0
    const mix = splitHorde(n)
    const spots = rankSpots(0, z, Math.PI, n, cols, 1.5)
    // archers in the back ranks, benders spread through the front
    const bendAt = new Set<number>()
    for (let k = 0; k < mix.benders; k++) bendAt.add(Math.floor(((k + 0.5) / mix.benders) * cols) + cols)
    let bows = mix.bow
    for (let k = spots.length - 1; k >= 0; k--) {
      const p = spots[k]
      if (bendAt.has(k)) benders.push({ x: p.x, z: p.z, yaw: Math.PI })
      else spawnHorde(horde, bows-- > 0 ? 'bow' : 'sword', 0, p.x, p.z, Math.PI)
    }
    return mix
  },
  charge() { orderLine(horde, 0, 'charge', 0, 0) },
  /** where the crowd's far level starts (m): the phone's nearer start, or the desktop's */
  farFrom(m: number) { crowd.farFrom = m },
  /** advance the sim; `mow` = the stand-in player cuts */
  run(seconds: number, mow = true) {
    const dt = 1 / 30
    for (let t = 0; t < seconds; t += dt) {
      time += dt
      stepHorde(horde, dt, [me])
      cutT -= dt
      if (swingT >= 0) swingT += dt
      if (swingT > 0.5) swingT = -1
      if (mow && cutT <= 0) {
        const n = nearestHorde(horde, 0, 0, 4)
        if (n >= 0) {
          myYaw = Math.atan2(horde.x[n], horde.z[n])
          hitArc(horde, 0, 0, myYaw, 2.35, 0.1, 23, 5, 3)
          cutT = 0.45
          swingT = 0
        }
      }
      for (const b of benders) {
        const dx = -b.x, dz = -b.z, d = Math.hypot(dx, dz)
        if (d > 6) { b.x += (dx / d) * 4 * dt; b.z += (dz / d) * 4 * dt }
        b.yaw = Math.atan2(dx, dz)
      }
    }
    return { alive: horde.alive, kills: horde.kills, routs: horde.routs, arrows: horde.arrowsLoosed }
  },
  view(from: [number, number, number], to: [number, number, number]) {
    camera.position.set(...from)
    camera.lookAt(...to)
    camera.updateMatrixWorld()
    sun.target.position.set(to[0], 0, to[2])
    sun.position.set(to[0] + 30, 50, to[2] - 20)
  },
  /**
   * Phone-cost check: `frames` steps of 1/30 s, each timed in three parts (ms): the horde's rules, preparing its draw
   * (crowd and weapons) and the render. Percentiles p50 / p90 / worst.
   */
  bench(frames = 90) {
    const sim: number[] = []
    const prep: number[] = []
    const ren: number[] = []
    for (let i = 0; i < frames; i++) {
      const t0 = performance.now()
      lab.run(1 / 30)
      const t1 = performance.now()
      lab.frame(false)
      const t2 = performance.now()
      renderer.render(scene, camera)
      const t3 = performance.now()
      sim.push(t1 - t0)
      prep.push(t2 - t1)
      ren.push(t3 - t2)
    }
    const pc = (a: number[]) => {
      const s = [...a].sort((x, y) => x - y)
      return { p50: +s[Math.floor(s.length * 0.5)].toFixed(2), p90: +s[Math.floor(s.length * 0.9)].toFixed(2), worst: +s[s.length - 1].toFixed(2) }
    }
    return { alive: horde.alive, sim: pc(sim), prep: pc(prep), render: pc(ren), calls: renderer.info.render.calls, tris: renderer.info.render.triangles }
  },
  frame(render = true) {
    crowd.begin(camera)
    const dur = crowd.clipLengths('fire')
    // the stand-in player: a plain fire soldier, swinging
    if (dur) crowd.add('fire', 0, 0, 0, myYaw, 1.05, swingT >= 0 ? 'punch' : 'idle', swingT >= 0 ? swingT * dur.punch * 2 : time, 0, 0, 0, 0)
    // benders: Legion look and the violet glow
    const g = LEGION.glow.raider
    for (const b of benders) if (dur) crowd.add('fire', b.x, 0, b.z, b.yaw, 1, 'run', time, g[0] * 6, g[1] * 6, g[2] * 6, 1)
    vis.draw(horde, flat)
    crowd.end()
    if (render) renderer.render(scene, camera)
    return { ...vis.info(), crowd: crowd.info(), calls: renderer.info.render.calls, tris: renderer.info.render.triangles }
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
})
