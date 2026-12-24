// QA page (served by run.cjs): a starter base drawn as plain blocks, walked with the real walker, controls and prompt,
// its buildings opened through the real hub. The game has no base to walk about in yet, so this is where the modules
// meet. Time only passes in `step`, so slow software rendering changes nothing. Not in the build.
import * as THREE from 'three'
import type { FactionId } from '../../../../src/bases/core/index.ts'
import { createBaseHero, type BaseHero } from '../../../../src/bases/hero/index.ts'
import { buildingPoints, createBaseHub, newHubState, type HubState } from '../../../../src/bases/hub/index.ts'
import { starterBaseLayout, type BaseLayout } from '../../../../src/bases/layout/index.ts'
import {
  BaseWalker, WalkerControls, WalkerPrompt, buildShapes, inside, placeWalker,
  type BaseCollider, type Shape,
} from '../../../../src/bases/walker/index.ts'

// Later steps' modules: an empty list while the folder is not there, so the page works on every branch.
const later = import.meta.glob([
  '/src/bases/matchmaking/queue/index.ts',
  '/src/bases/matchmaking/ai-bases/index.ts',
  '/src/bases/siege/core/index.ts',
])

const STEP = 1 / 60
const stage = document.getElementById('stage')!
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
stage.append(renderer.domElement)
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 300)

let scene = new THREE.Scene()
let faction: FactionId = 'stone'
let layout: BaseLayout
let walker: BaseWalker
let shapes: Shape[] = []
let hero: BaseHero | null = null
let state: HubState = newHubState({ gold: 500, essence: 200 }, Date.now())
const events: { what: string; data?: unknown }[] = []
const note = (what: string, data?: unknown): void => void events.push({ what, data })

const controls = new WalkerControls(stage)
const prompt = new WalkerPrompt(stage, () => walker.tap())
const hub = createBaseHub({
  faction: () => faction,
  read: () => state,
  write: (s) => void (state = s),
  onLaunchArena: (config) => note('launch', config),
  onArenaReturn: (back) => note('return', back),
  onAttack: () => { note('attack'); controls.enable(true) },
  onDefend: (stance) => { note('defend', stance); controls.enable(true) },
  onClose: (building) => { note('close', building); controls.enable(true) },
})

function block(points: readonly { x: number; z: number }[], height: number, color: THREE.ColorRepresentation, y = 0): void {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, -p.z)))
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = y
  scene.add(mesh)
}

/** A fresh base. With `withHero` the faction's own fighter walks in it, else a capsule. */
async function base(id: FactionId, withHero: boolean): Promise<{ hero: boolean }> {
  hub.close()
  hero?.dispose()
  hero = null
  faction = id
  layout = starterBaseLayout(id, 7)
  scene = new THREE.Scene()
  scene.background = new THREE.Color(0xa9c4d6)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 2.2))
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4)
  sun.position.set(20, 40, 12)
  scene.add(sun)
  const { inner, outer, segments, gateOpening: g, height } = layout.walls
  const rect = (r: typeof inner) => [{ x: r.minX, z: r.minZ }, { x: r.maxX, z: r.minZ }, { x: r.maxX, z: r.maxZ }, { x: r.minX, z: r.maxZ }]
  const tint = new THREE.Color({ stone: 0x8f7a55, tide: 0x5d87a3, flame: 0xa5583f, gale: 0x9fb0a4 }[id])
  block(rect(outer), 0.1, 0x9a8f7c, -0.12)
  for (const z of layout.zones) block(z.area, 0.02, tint.clone().lerp(new THREE.Color(0xffffff), 0.35), 0)
  for (const s of segments) block(s.area, height, tint)
  block(rect(g), height * 0.8, 0x4a3a2a)
  for (const s of layout.solids) block(s.area, s.height, tint.clone().multiplyScalar(0.8))
  const poly = (area: readonly { x: number; z: number }[], h: number): BaseCollider => ({ kind: 'poly', points: area.map((p) => [p.x, p.z] as const), height: h })
  const colliders = [...segments.map((s) => poly(s.area, height)), poly(rect(g), height), ...layout.solids.map((s) => poly(s.area, s.height))]
  shapes = buildShapes(colliders)
  walker = new BaseWalker({
    colliders,
    points: buildingPoints(layout),
    spawn: layout.spawn,
    onPrompt: prompt.show,
    onInteract(place) {
      note('interact', place)
      if (hub.open(place)) controls.enable(false)
    },
  })
  controls.enable(true)
  if (withHero) hero = await createBaseHero(id)
  const figure = hero?.root ?? new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.1).translate(0, 0.9, 0), new THREE.MeshLambertMaterial({ color: 0x30343c }))
  figure.name = 'walker'
  scene.add(figure)
  draw()
  return { hero: !!hero }
}

let low = Infinity
let high = -Infinity
const joint = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() }
/** How far each elbow is bent (degrees, 0 = a straight arm), kept as the least and most seen. */
function feelElbows(): void {
  for (const side of ['l', 'r']) {
    const [up, low_, hand] = ['upperarm_', 'lowerarm_', 'hand_'].map((n) => hero!.root.getObjectByName(n + side))
    if (!up || !low_ || !hand) return
    up.getWorldPosition(joint.a)
    low_.getWorldPosition(joint.b)
    hand.getWorldPosition(joint.c)
    const bend = THREE.MathUtils.radToDeg(joint.b.clone().sub(joint.a).angleTo(joint.c.sub(joint.b)))
    low = Math.min(low, bend)
    high = Math.max(high, bend)
  }
}

function tick(): void {
  walker.update(STEP, controls.read(STEP))
  if (!hero) return
  walker.locomotion(hero.state)
  hero.update(STEP)
}

function draw(): void {
  placeWalker(walker, scene.getObjectByName('walker')!, camera)
  renderer.render(scene, camera)
}

const at = () => ({ x: walker.state.x, z: walker.state.z, speed: walker.state.speed, prompt: walker.prompt?.zoneId ?? null, building: hub.building })
const stuck = (): boolean => {
  const { x, z } = walker.state
  const w = layout.walls.outer
  return x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ || shapes.some((s) => inside(s, x, z))
}

const lab = {
  base,
  events,
  hub,
  at,
  step(seconds: number) {
    for (let t = 0; t < seconds; t += STEP) tick()
    draw()
    return at()
  },
  /** Turns the camera to each point in turn while the held key or thumb does the walking. */
  follow(points: readonly { x: number; z: number }[], most = 20) {
    let through = false
    let left = most
    let top = 0
    for (const p of points) {
      for (;;) {
        const dx = p.x - walker.state.x
        const dz = p.z - walker.state.z
        if (Math.hypot(dx, dz) < 0.6 || left <= 0) break
        walker.orbit.yaw = Math.atan2(dx, dz)
        tick()
        left -= STEP
        top = Math.max(top, walker.state.speed)
        through ||= stuck()
        if (hero && walker.state.speed > 1) feelElbows()
      }
    }
    draw()
    const last = points[points.length - 1]
    return { ...at(), through, top, seconds: most - left, there: Math.hypot(last.x - walker.state.x, last.z - walker.state.z) < 0.7 }
  },
  /** The way from the plaza to every building with a screen, along the streets. */
  routes() {
    const seen = new Set<string>()
    return buildingPoints(layout).flatMap((p) => {
      if (seen.has(p.zoneId)) return []
      seen.add(p.zoneId)
      const spot = layout.interactions.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.01)!
      const path = layout.paths.find((q) => q.to === spot.zone)!
      return [{ id: p.zoneId, points: [path.start, path.end, { x: p.x, z: p.z }] }]
    })
  },
  walls: () => layout.walls.inner,
  elbows: () => ({ low: Math.round(low), high: Math.round(high) }),
  has: (name: string): boolean => `/src/bases/${name}/index.ts` in later,
  load: (name: string): Promise<unknown> => later[`/src/bases/${name}/index.ts`]!(),
}
;(window as unknown as { qaLab: typeof lab }).qaLab = lab
