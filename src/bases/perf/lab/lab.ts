// Dev-only benchmark scene for a large siege: the game's own crowd and horde (crowd.ts, horde-visuals.ts, horde.ts) charging
// a wall with turrets, shots in the air and marching squads. `npm run dev`, then /src/bases/perf/lab/index.html
// (add ?run to watch it live on a phone). bench.cjs drives it through window.lab. Not in the build.
import * as THREE from 'three'
import { Crowd } from '../../../game/crowd.ts'
import { H_FREE, hitArea, newHorde, orderLine, rankSpots, spawnHorde, stepHorde, type HordeFoe } from '../../../game/horde.ts'
import { HordeVisuals } from '../../../game/horde-visuals.ts'
import { ARMY } from '../../../game/army.ts'
import { HORDE_KEYS, LodInstances, SIEGE_LIMITS, SiegePerf, SlotPool, SmoothView, auditScene, createPerfHud, deviceHints, type SiegeTier } from '../index.ts'

const TURRETS = 12, SQUADS = 60, SHOTS = 96, WALL = 48
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
renderer.setPixelRatio(1)
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xb9c6cf)
scene.fog = new THREE.Fog(0xb9c6cf, 60, 220)
const sun = new THREE.DirectionalLight(0xffe6c4, 3)
sun.position.set(30, 50, -20)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
const sc = sun.shadow.camera
sc.left = sc.bottom = -28; sc.right = sc.top = 28; sc.far = 160
scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, 1.1))
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: 0x6f6a4a, roughness: 0.95 }))
ground.name = 'ground'
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 600)

const crowd = new Crowd(scene)
const vis = new HordeVisuals(scene, crowd)
let siege = new SiegePerf({ device: deviceHints(renderer.getContext()), units: SQUADS + TURRETS })
let hud = createPerfHud(siege)
const pool = new SlotPool(SHOTS)
const sx = new Float32Array(SHOTS), sy = new Float32Array(SHOTS), sz = new Float32Array(SHOTS)
const vx = new Float32Array(SHOTS), vy = new Float32Array(SHOTS), vz = new Float32Array(SHOTS)
const stone = new THREE.MeshStandardMaterial({ color: 0x8b8578, roughness: 0.9 })
const iron = new THREE.MeshStandardMaterial({ color: 0x4c443c, roughness: 0.7 })
const wall = new LodInstances(scene, [{ geometry: new THREE.BoxGeometry(4, 6, 2, 4, 6, 2), to: 40, shadow: true }, { geometry: new THREE.BoxGeometry(4, 6, 2), to: Infinity }], stone, WALL)
const turrets = new LodInstances(scene, [{ geometry: new THREE.TorusKnotGeometry(0.8, 0.28, 64, 10), to: 30, shadow: true }, { geometry: new THREE.TorusKnotGeometry(0.8, 0.28, 24, 5), to: Infinity }], iron, TURRETS)
const shots = new LodInstances(scene, [{ geometry: new THREE.IcosahedronGeometry(0.3, 2), to: 25, shadow: true }, { geometry: new THREE.IcosahedronGeometry(0.3, 0), to: Infinity }], iron, SHOTS)
wall.group.name = 'wall'; turrets.group.name = 'turrets'; shots.group.name = 'shots'
for (let i = 0; i < WALL; i++) wall.place(i, (i - WALL / 2) * 4, 3, -4)

let horde = newHorde(520, 'samurai', 5)
let smooth = new SmoothView(horde, HORDE_KEYS)
const foes: HordeFoe[] = Array.from({ length: 6 }, (_, i) => ({ x: (i - 2.5) * 5, z: 0, y: 0, alive: true }))
const flat = () => 0
const world = { ground: flat }
const squadX = new Float32Array(SQUADS), squadZ = new Float32Array(SQUADS)
let paced = true, army = 300, time = 0, fireT = 0, fired = 0, landed = 0, wave = 0

const spawn = () => {
  const free = army - horde.alive
  // (each fresh rank comes on behind the last)
  for (const [k, p] of rankSpots(0, 52, Math.PI, Math.max(0, free), 30, 1.6).entries()) if (spawnHorde(horde, k % 10 < 3 ? 'bow' : 'sword', 0, p.x, p.z, Math.PI) < 0) break
  orderLine(horde, 0, 'charge', 0, 0)
}
const rules = (dt: number) => stepHorde(horde, dt, foes, world)
const keep = () => smooth.keep()

/** A squad's thinking, standing in for the real one: looks at every soldier near it. */
const squad = (i: number, dt: number) => {
  let n = 0
  for (let k = 0; k < horde.n; k++) if (Math.abs(horde.x[k] - squadX[i]) + Math.abs(horde.z[k] - squadZ[i]) < 8) n++
  squadZ[i] -= dt * (n > 4 ? 1 : 2)
  if (squadZ[i] < 4) squadZ[i] = 70
}

function script(dt: number): void {
  time += dt
  siege.begin(dt, camera)
  if (paced) siege.rules(rules, keep)
  else rules(dt)
  for (let i = 0; i < SQUADS; i++) {
    const d = paced ? siege.due(i, squadX[i], squadZ[i]) : dt
    if (d > 0) squad(i, d)
  }
  // turrets: 24 shots a second between them, each into the thick of it
  fireT += dt
  while (fireT > 1 / 24) {
    fireT -= 1 / 24
    const t = fired++ % TURRETS, s = pool.take(true, siege.limits.shots)
    const x = (t - TURRETS / 2 + 0.5) * 6, tx = ((fired * 7.3) % 40) - 20, tz = 8 + ((fired * 3.7) % 30)
    sx[s] = x; sy[s] = 7; sz[s] = -4
    vx[s] = (tx - x) / 1.6; vz[s] = (tz + 4) / 1.6; vy[s] = 7
  }
  for (let k = pool.count - 1; k >= 0; k--) {
    const s = pool.live[k]
    vy[s] -= 14 * dt
    sx[s] += vx[s] * dt; sy[s] += vy[s] * dt; sz[s] += vz[s] * dt
    if (sy[s] > 0) { shots.place(s, sx[s], sy[s], sz[s]); continue }
    if (landed++ % 3 === 0) hitArea(horde, sx[s], sz[s], 2, 30, 8)
    shots.hide(s)
    pool.free(s)
  }
  for (let i = 0; i < TURRETS; i++) turrets.place(i, (i - TURRETS / 2 + 0.5) * 6, 7, -4, Math.sin(time + i))
  if ((wave -= dt) < 0) { wave = 2; spawn() }
  if (paced) {
    const v = smooth.view
    smooth.blend(siege.pacer.alpha)
    for (let i = 0; i < horde.n; i++) if (horde.state[i] !== H_FREE) siege.soldier(v.x[i], v.z[i])
    crowd.farFrom = siege.crowdFrom()
  } else crowd.farFrom = siege.tier === 'high' ? ARMY.farFrom : ARMY.farFromPhone
  crowd.begin(camera)
  vis.draw(paced ? smooth.view : horde, flat)
  crowd.end()
  wall.update(camera); turrets.update(camera); shots.update(camera)
  siege.end()
}

const part = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y), at = (q: number) => +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(2)
  return { p50: at(0.5), p95: at(0.95), worst: at(1) }
}

const lab = {
  async load() {
    const ok = await vis.prepare()
    await crowd.warm(renderer, scene, camera)
    await vis.warm(renderer, scene, camera)
    // (the first pictures upload everything: not what is measured)
    lab.setup('medium')
    for (const on of [false, true]) { paced = on; lab.run(2); lab.bench(3, true); lab.bench(60) }
    return ok
  },
  /** `on` false: as it was without this module (rules every frame, a fixed near level) */
  setup(tier: SiegeTier, n = SIEGE_LIMITS[tier].soldiers, on = true, breach = false) {
    hud.dispose()
    // (the lab says which device this is: the graphics here are drawn by software)
    siege = new SiegePerf({ device: { touch: tier !== 'high', cores: 8, memory: tier === 'low' ? 2 : 0, gpu: '' }, units: SQUADS + TURRETS })
    hud = createPerfHud(siege)
    paced = on; army = n; time = fireT = fired = landed = wave = 0
    horde = newHorde(520, 'samurai', 5)
    smooth = new SmoothView(horde, HORDE_KEYS)
    pool.clear(); shots.clear()
    for (let i = 0; i < SQUADS; i++) { squadX[i] = (i % 12) * 5 - 27; squadZ[i] = 10 + Math.floor(i / 12) * 14 }
    // from the wall, or down in the breach with the crowd all round
    camera.position.set(breach ? 1 : 6, breach ? 3.4 : 8, breach ? -2.2 : -12)
    camera.lookAt(0, 1, breach ? 9 : 14)
    camera.updateMatrixWorld()
    sun.target.position.set(0, 0, 8)
    sun.position.set(30, 50, -12)
    return siege.tier
  },
  /** Seconds of siege without drawing. */
  run(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 60) script(1 / 60)
  },
  /** Each of `frames` frames' script and draw submission (ms), and the most a picture held. */
  bench(frames = 240, draw = false) {
    // (three.js does all its work, but the card is not asked to draw: here that is software, seconds behind)
    const gl = renderer.getContext() as WebGL2RenderingContext
    const real = [gl.drawElements, gl.drawArrays, gl.drawElementsInstanced, gl.drawArraysInstanced] as const
    if (!draw) gl.drawElements = gl.drawArrays = gl.drawElementsInstanced = gl.drawArraysInstanced = () => {}
    const work: number[] = [], submit: number[] = []
    let calls = 0, tris = 0, shown = 0
    for (let i = 0; i < frames; i++) {
      const a = performance.now()
      script(1 / 60)
      const b = performance.now()
      renderer.render(scene, camera)
      work.push(b - a)
      submit.push(performance.now() - b)
      calls = Math.max(calls, renderer.info.render.calls)
      tris = Math.max(tris, renderer.info.render.triangles)
      shown = Math.max(shown, vis.drawn)
    }
    ;[gl.drawElements, gl.drawArrays, gl.drawElementsInstanced, gl.drawArraysInstanced] = real
    return { script: work, submit, calls, tris, shown, alive: horde.alive, near: +crowd.farFrom.toFixed(1), step: siege.load.step, held: siege.throttle.held }
  },
  /** The page's own frames for `seconds`. */
  live(seconds: number) {
    hud.toggle(true)
    return new Promise((done) => {
      const times: number[] = []
      let last = 0, first = 0
      const tick = (now: number) => {
        if (last) {
          const dt = (now - last) / 1000
          times.push(dt * 1000)
          script(Math.min(0.05, dt))
          renderer.render(scene, camera)
          hud.frame(dt, renderer.info.render)
        } else first = now
        last = now
        if (now - first < seconds * 1000) requestAnimationFrame(tick)
        else done({ frames: times.length, fps: +((1000 * times.length) / times.reduce((x, y) => x + y, 0)).toFixed(1), ...part(times) })
      }
      requestAnimationFrame(tick)
    })
  },
  audit: () => auditScene(scene, camera, siege.limits),
  hud: (on?: boolean) => hud.toggle(on),
}
;(window as unknown as { lab: typeof lab }).lab = lab
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
})
if (new URLSearchParams(location.search).has('run')) {
  const { tier } = siege.device
  void lab.load().then(() => { lab.setup(tier); return lab.live(1e9) })
}
