// Dev-only: the robe motion on the real base hero (npm run dev, then
// /src/bases/city-expansion/robe-secondary-physics/preview/?faction=gale). Left: the hero as it is in the city today;
// right: with `RobeMotion`. The buttons pick what they do. For scripts, `window.robeLab`:
//   await robeLab.ready; robeLab.strip('flip', [2.2, 2.5], 'left')    two rows of pictures: today, with RobeMotion
//   robeLab.measure('sprint')   cloth inside the legs (share of its vertices), how far the ends swing, jumps between frames
//   robeLab.cost()              ms a frame
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { makeMoveState, stepMove, type MoveIntent, type MoveState } from '../../../../game/move.ts'
import type { FactionId } from '../../../core/index.ts'
import { createBaseHero, type BaseHero } from '../../../hero/index.ts'
import { CITY_WINDS, RobeMotion, WindRampartField } from '../index.ts'

const DT = 1 / 60
const WALL = 7
const query = new URLSearchParams(location.search)
const asked = query.get('faction') as FactionId
const faction: FactionId = asked in CITY_WINDS ? asked : 'stone'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x8fa0a8)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.6
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
scene.add(sun, sun.target, new THREE.HemisphereLight(0xdfe8ff, 0x6a5a40, 0.9))
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x8a836f, roughness: 1 }))
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
const grid = new THREE.GridHelper(200, 200, 0x5a5546, 0x716b59)
scene.add(floor, grid)
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200)
const VIEWS: Record<string, [number, number, number]> = { front: [0, 0.2, 1], three: [0.8, 0.25, 0.75], left: [1, 0.12, 0], back: [-0.35, 0.25, -1] }

/** What the hero does at `t`: the way it wants to go (m/s), and the buttons. */
interface Act {
  length: number
  height?: number
  /** `now(at)`: this is the frame in which `at` comes round */
  run(t: number, it: MoveIntent, now: (at: number) => boolean): void
}
const go = (it: MoveIntent, speed: number, yaw: number): void => {
  it.wantX = Math.sin(yaw) * speed
  it.wantZ = Math.cos(yaw) * speed
}
const ACTS: Record<string, Act> = {
  stand: { length: 4, run: () => {} },
  wall: { length: 4, height: WALL, run: () => {} },
  walk: { length: 4, run: (t, it) => go(it, t > 0.3 && t < 3 ? 1.7 : 0, 0) },
  sprint: { length: 4.5, run: (t, it) => go(it, t > 0.3 && t < 3.2 ? 5.15 : 0, t < 1.4 ? 0 : t < 2.2 ? (t - 1.4) * 1.9 : Math.PI) },
  flip: { length: 3.2, run: (t, it, now) => (go(it, t > 0.3 && t < 2.6 ? 5.15 : 0, 0), (it.jump = now(1) || now(1.35) || now(1.75)), (it.flip = 'front')) },
  strike: { length: 3.2, height: WALL, run: () => {} },
}

class Doll {
  robe: RobeMotion | null = null
  mv: MoveState = makeMoveState()
  t = 0
  yaw = 0
  readonly it: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }
  constructor(readonly hero: BaseHero, readonly wind: WindRampartField) {}

  begin(act: Act): void {
    this.mv = makeMoveState()
    this.t = 0
    this.yaw = 0
    this.hero.root.position.set(this.robe ? 1 : -1, act.height ?? 0, 0)
    this.wind.time = 0
    for (let i = 0; i < 90; i++) this.step({ ...ACTS.stand, height: act.height }, DT)
    this.t = 0
  }

  step(act: Act, dt: number): void {
    const { hero, it, mv } = this
    it.jump = false
    it.wantX = it.wantZ = 0
    act.run(this.t, it, (at) => this.t <= at && this.t + dt > at)
    it.faceX = Math.sin(this.yaw)
    it.faceZ = Math.cos(this.yaw)
    stepMove(mv, it, dt)
    const speed = Math.hypot(mv.vx, mv.vz)
    const before = this.yaw
    if (speed > 0.4) {
      const d = Math.atan2(mv.vx, mv.vz) - this.yaw
      this.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * 12))
    }
    const p = hero.root.position
    p.x += mv.vx * dt
    p.z += mv.vz * dt
    p.y = (act.height ?? 0) + mv.y
    hero.root.rotation.y = this.yaw
    const s = hero.state
    Object.assign(s, { speed, grounded: mv.grounded, vy: mv.vy, jumped: mv.jumped, doubleJumped: mv.doubleJumped, flipped: mv.flipped, flipDir: mv.flipDir, landed: mv.landed, height: mv.y, baseY: act.height ?? 0, turnRate: -(this.yaw - before) / dt })
    // a chain of blows, for the walls
    const blow = act === ACTS.strike && this.t > 0.4 ? (this.t - 0.4) / 0.5 : -1
    s.comboStep = blow >= 0 && blow < 5 ? Math.floor(blow) : -1
    s.comboT = blow >= 0 ? (blow % 1) * 0.5 : 0
    s.comboDur = 0.5
    hero.update(dt, 0)
    if (this.robe) {
      this.wind.update(dt)
      this.robe.update(dt)
    }
    this.t += dt
  }
}

const dolls: Doll[] = []
async function begin(): Promise<void> {
  for (const mine of [false, true]) {
    const hero = await createBaseHero(faction)
    if (!hero) throw new Error('no hero')
    scene.add(hero.root)
    const d = new Doll(hero, new WindRampartField({ weather: faction, wallHeight: WALL, strength: Number(query.get('siege') ?? 0) }))
    if (mine) d.robe = RobeMotion.forHero(hero, d.wind)
    dolls.push(d)
  }
  // (the packs of clips flow in one after the other: compare nothing before the last is here)
  const version = (): number => dolls[0].hero.captain.animator.motion?.body.lib.version ?? 0
  for (let still = 0, seen = version(); still < 8; ) {
    await new Promise((go) => setTimeout(go, 250))
    still = version() === seen ? still + 1 : 0
    seen = version()
  }
}

function look(d: THREE.Vector3, view: string, far: number, act: Act): void {
  const h = act.height ?? 0
  floor.position.y = grid.position.y = h
  grid.position.y += 0.003
  const mid = new THREE.Vector3(d.x, d.y + 0.85, d.z)
  camera.position.copy(mid).add(new THREE.Vector3(...VIEWS[view]).setLength(far))
  camera.position.y = Math.max(h + 0.2, camera.position.y)
  camera.lookAt(mid)
  camera.updateMatrixWorld()
  sun.position.copy(mid).add(new THREE.Vector3(3, 5, 4))
  sun.target.position.copy(mid)
}

const V = new THREE.Vector3()
const HIP = new THREE.Vector3()
/** The cloth's own vertices: those the skirt, hem and their twins hold most of. */
function cloth(root: THREE.Object3D): { mesh: THREE.SkinnedMesh; at: number[] }[] {
  const out: { mesh: THREE.SkinnedMesh; at: number[] }[] = []
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh || !mesh.visible) return
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes
    const loose = mesh.skeleton.bones.map((b) => /^(skirt|hem|sash)_/.test(b.name))
    const at: number[] = []
    for (let i = 0; i < position.count; i += 3) {
      let w = 0
      for (let k = 0; k < 4; k++) if (loose[skinIndex.getComponent(i, k)]) w += skinWeight.getComponent(i, k)
      if (w > 0.6) at.push(i)
    }
    if (at.length) out.push({ mesh, at })
  })
  return out
}

let playing = ACTS[query.get('act') ?? ''] ?? ACTS.sprint
const lab = {
  ready: begin(),
  live: true,
  acts: Object.keys(ACTS),
  strip(name: string, times: number[], view = 'left', w = 260, h = 330, far = 4.4): string {
    this.live = false
    const act = ACTS[name]
    const sheet = document.createElement('canvas')
    sheet.width = w * times.length
    sheet.height = h * 2
    const g = sheet.getContext('2d')!
    renderer.setPixelRatio(1)
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    dolls.forEach((d, row) => {
      dolls.forEach((o) => (o.hero.root.visible = o === d))
      d.begin(act)
      let i = 0
      for (let f = 0; i < times.length && f * DT < act.length; f++) {
        d.step(act, DT)
        if (d.t < times[i] - 1e-6) continue
        look(d.hero.root.position, view, far, act)
        renderer.render(scene, camera)
        g.drawImage(renderer.domElement, w * i++, h * row)
      }
    })
    return sheet.toDataURL('image/jpeg', 0.9)
  },
  measure(name: string) {
    this.live = false
    const act = ACTS[name]
    return dolls.map((d) => {
      d.begin(act)
      const parts = cloth(d.hero.captain.root)
      const bone = (n: string): THREE.Object3D => d.hero.captain.root.getObjectByName(n)!
      const legs = ['l', 'r'].flatMap((s) => [[bone(`thigh_${s}`), bone(`calf_${s}`), 0.062], [bone(`calf_${s}`), bone(`foot_${s}`), 0.045]] as [THREE.Object3D, THREE.Object3D, number][])
      const line = new THREE.Line3()
      let inside = 0
      let all = 0
      let deep = 0
      const far: Record<string, number> = {}
      const last = new Map<string, THREE.Vector3[]>()
      let jolt = 0
      let joltAt = 0
      let jolts = 0
      let joltN = 0
      for (let f = 0; f * DT < act.length; f++) {
        d.step(act, DT)
        d.hero.root.updateMatrixWorld(true)
        for (const s of d.robe?.swings ?? []) far[s.name] = Math.max(far[s.name] ?? 0, s.off)
        // points of the coat, seen from the hips: how much their speed changes from one frame to the next
        bone('pelvis').getWorldPosition(HIP)
        for (const { mesh, at } of parts)
          for (let j = 0; j < at.length; j += 25) {
            const p = mesh.getVertexPosition(at[j], new THREE.Vector3()).applyMatrix4(mesh.matrixWorld).sub(HIP)
            const key = `${mesh.id}:${j}`
            const q = last.get(key) ?? []
            if (q.length === 2) {
              const n = p.clone().addScaledVector(q[1], -2).add(q[0]).length()
              if (n > jolt) [jolt, joltAt] = [n, d.t]
              jolts += n
              joltN++
            }
            last.set(key, [...q.slice(-1), p])
          }
        if (f % 6) continue
        for (const { mesh, at } of parts)
          for (const i of at) {
            mesh.getVertexPosition(i, V).applyMatrix4(mesh.matrixWorld)
            all++
            for (const [a, b, r] of legs) {
              line.start.setFromMatrixPosition(a.matrixWorld)
              line.end.setFromMatrixPosition(b.matrixWorld)
              const n = line.closestPointToPoint(V, true, new THREE.Vector3()).distanceTo(V)
              if (n < r) {
                inside++
                deep = Math.max(deep, r - n)
                break
              }
            }
          }
      }
      return { robe: !!d.robe, inside: +((100 * inside) / all).toFixed(2), deep: +deep.toFixed(3), joltMm: [+((1000 * jolts) / joltN).toFixed(2), +(jolt * 1000).toFixed(0), +joltAt.toFixed(2)], swings: Object.fromEntries(Object.entries(far).map(([k, v]) => [k, +v.toFixed(3)])) }
    })
  },
  cost(n = 4000) {
    const d = dolls[1]
    d.begin(ACTS.sprint)
    for (let i = 0; i < 60; i++) d.step(ACTS.sprint, DT)
    const time = (far: number): number => {
      const t0 = performance.now()
      for (let i = 0; i < n; i++) d.robe!.update(DT, far)
      return +((performance.now() - t0) / n).toFixed(4)
    }
    time(0)
    return { near: time(0), far: time(2), bones: d.robe!.count }
  },
  dolls,
}
;(window as unknown as { robeLab: typeof lab }).robeLab = lab

void lab.ready.then(() => {
  const bar = document.getElementById('bar')!
  for (const name of lab.acts) {
    const b = document.createElement('button')
    b.textContent = name
    b.onclick = () => {
      playing = ACTS[name]
      dolls.forEach((d) => d.begin(playing))
    }
    bar.append(b)
  }
  dolls.forEach((d) => d.begin(playing))
  let last = performance.now()
  const frame = (now: number): void => {
    requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (!lab.live || !(dt > 0)) return
    for (const d of dolls) {
      if (d.t > playing.length) d.begin(playing)
      d.step(playing, dt)
    }
    renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    look(V.copy(dolls[0].hero.root.position).lerp(dolls[1].hero.root.position, 0.5).clone(), 'three', 6.5, playing)
    renderer.render(scene, camera)
  }
  requestAnimationFrame(frame)
})
