// Dev-only: Trial 2's bending moves on a plain meadow under the Trial's midday light, stepped by hand. The rules are
// the game's own (`bending-world.ts`), the looks are the game's own (`bending-*-visuals.ts`), and two Trial captains
// stand in for the fighters. Not in the build. Driven from the console or tools/shots/bend-lab.cjs through window.lab:
//   await lab.bodies()                      load the two captains (without it two plain posts stand there)
//   lab.play('stone-wall', { foe: 7 })      a fresh field; "me" (id 1, earth) faces +Z, the foe (id 2) is 7 m away
//   (12 signature moves: lab.cam("wide") shows both fighters and what is over their heads)
//   lab.to('rise', 0.2)                     run until 0.2 s after that mark; lab.run(0.5) runs on
//   lab.cam('back' | 'side' | 'front' | 'foe' | 'top')  or  lab.view([x,y,z], [x,y,z])
//   lab.draw()                              one picture; lab.info() counts
import * as THREE from 'three'
import { EarthVisuals } from '../../src/game/earth-visuals.ts'
import { FxBus } from '../../src/game/fx.ts'
import { AirVisuals } from '../../src/game/air-visuals.ts'
import { FireVisuals } from '../../src/game/fire-visuals.ts'
import { WaterVisuals, syncWaterLight } from '../../src/game/water-visuals.ts'
import { loadCaptain, makeCaptainState, useTrialLook, type Captain } from '../../src/game/captain.ts'
import { useMap } from '../../src/game/maps.ts'
import { SKIES, sunDirection } from '../../src/game/sky.ts'
import { heightAt, surfaceAt } from '../../src/game/terrain.ts'
import { BEND_MOVES, defaultPlan, markDelay, type BendMark, type BendMoveId } from '../../src/game/bending-moves.ts'
import { castMark, freezeOn, newBendWorld, stepBendWorld, type BendBody, type BendFx } from '../../src/game/bending-world.ts'
import type { BendBodies, BendKit, BendLook, BendPart } from '../../src/game/bending-look.ts'
import { ImpactVisuals, setAftermath, setImpacts } from '../../src/game/impact-visuals.ts'
import { Aftermath } from '../../src/game/aftermath.ts'
import { PostFX } from '../../src/game/post.ts'
import { GRADES } from '../../src/game/grade.ts'

const W = Number(new URLSearchParams(location.search).get('w')) || 960
const H = Number(new URLSearchParams(location.search).get('h')) || 540
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1)
renderer.setSize(W, H)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
useMap('drowned-field')
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(55, W / H, 0.1, 900)
// ?post=low|medium|high: through the game's own picture pipeline (bloom, tone curve, grade), so colours are a match's
const tier = new URLSearchParams(location.search).get('post') as 'low' | 'medium' | 'high' | null
const post = tier ? new PostFX(renderer, scene, camera) : null
if (post) {
  post.setGrade(GRADES.noon)
  post.setSize(W, H)
  post.setTier(tier!)
  // shaders made ahead are made for drawing into its target, as the game does (`compileIntoScene` in game.ts)
  const compile = renderer.compile.bind(renderer)
  renderer.compile = (...a) => {
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(post.sceneTarget())
    try {
      return compile(...a)
    } finally {
      renderer.setRenderTarget(was)
    }
  }
}

// ---- the Trial's midday light ----------------------------------------------------------------------------------
const sky = SKIES.noon
const sunDir = new THREE.Vector3(...sunDirection(sky))
scene.background = new THREE.Color(sky.fogColor)
scene.fog = new THREE.Fog(sky.fogColor, 90, 450)
const sun = new THREE.DirectionalLight(sky.sunColor, sky.sunIntensity)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
const sc = sun.shadow.camera
sc.left = sc.bottom = -16
sc.right = sc.top = 16
sc.near = 1
sc.far = 90
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.03
scene.add(sun, sun.target)
const hemi = new THREE.HemisphereLight(sky.hemiSky, sky.hemiGround, sky.hemiIntensity)
scene.add(hemi)
renderer.toneMappingExposure = sky.exposure
{
  // the sky as an environment: blue above, pale at the horizon, grass below
  const s = new THREE.Scene()
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 v; void main(){ float h = normalize(v).y;
        vec3 c = h > 0.0 ? mix(vec3(0.78, 0.88, 1.0), vec3(0.2, 0.42, 0.85), pow(h, 0.6)) : mix(vec3(0.5, 0.55, 0.42), vec3(0.2, 0.26, 0.1), min(1.0, -h * 3.0));
        gl_FragColor = vec4(c, 1.0); }`,
    }),
  )
  s.add(ball)
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(s, 0.02).texture
  scene.environmentIntensity = sky.envIntensity * 0.6
}

// ---- the ground: the arena's own height, grass with dry patches ---------------------------------------------------
{
  const n = 60
  const geo = new THREE.PlaneGeometry(n * 2, n * 2, n, n)
  geo.rotateX(-Math.PI / 2)
  const p = geo.attributes.position as THREE.BufferAttribute
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    p.setY(i, surfaceAt(x, z))
    const k = 0.5 + 0.5 * Math.sin(x * 0.9 + Math.sin(z * 0.7) * 2) * Math.sin(z * 0.8 + 1.3)
    const c = new THREE.Color().setRGB((104 + 26 * k) / 255, (122 + 8 * k) / 255, (54 + 10 * k) / 255, THREE.SRGBColorSpace)
    col.set([c.r, c.g, c.b], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.computeVertexNormals()
  // short blades: bright and dark flecks round white, over the field's own colours
  const cv = document.createElement('canvas')
  cv.width = cv.height = 256
  const g2 = cv.getContext('2d')!
  g2.fillStyle = '#e4e4e4'
  g2.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 5200; i++) {
    const v = 150 + Math.floor(Math.random() * 105)
    g2.strokeStyle = `rgba(${v},${v},${Math.floor(v * 0.9)},0.6)`
    const x = Math.random() * 256, y = Math.random() * 256
    g2.beginPath()
    g2.moveTo(x, y)
    g2.lineTo(x + (Math.random() - 0.5) * 5, y - 3 - Math.random() * 7)
    g2.stroke()
  }
  const tex = new THREE.CanvasTexture(cv)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(50, 50)
  tex.anisotropy = 4
  tex.colorSpace = THREE.SRGBColorSpace
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, color: 0xffffff, roughness: 1 }))
  ground.receiveShadow = true
  scene.add(ground)
}

// ---- the effect systems, as in the game ----------------------------------------------------------------------------
const fx = new FxBus(scene)
const smoke = new FxBus(scene, { size: 260, blend: 'normal' })
const earth = new EarthVisuals(scene, smoke)
const water = new WaterVisuals(scene, fx, smoke, () => false)
earth.setTier('high')
water.setTier('high')
const fire = new FireVisuals(scene, fx, smoke, () => false, () => false)
const air = new AirVisuals(scene, smoke, () => {})
fire.setTier(tier ?? 'high')
air.setTier(tier ?? 'high')
// the big blasts and what they leave behind, as TechniqueRunner builds them in the game
const impacts = new ImpactVisuals(scene)
setImpacts(impacts)
const after = new Aftermath(scene, { fx, smoke, fire, water, earth, air } as never)
setAftermath(after)
const kit: BendKit = { scene, fx, smoke, earth, water, fire, air }
const looks: Record<string, BendLook> = {}
// whichever looks exist: a missing or broken one never stops the page
const found = import.meta.glob('../../src/game/bending-*-visuals.ts') as Record<string, () => Promise<Record<string, unknown>>>
const errors: string[] = []
const loaded = (async () => {
  for (const [path, load] of Object.entries(found)) {
    try {
      const mod = await load()
      for (const [name, make] of Object.entries(mod)) {
        if (!/^Bend\w*Visuals$/.test(name)) continue
        const look = new (make as new (k: BendKit) => BendLook)(kit)
        look.setTier(tier ?? 'high')
        looks[name] = look
      }
    } catch (e) {
      errors.push(`${path}: ${String(e)}`)
    }
  }
})()

// ---- the two fighters ------------------------------------------------------------------------------------------------
interface Doll {
  body: BendBody
  root: THREE.Group
  cap: Captain | null
  state: ReturnType<typeof makeCaptainState>
  post: THREE.Mesh
}
const doll = (id: number, side: number, color: number): Doll => {
  const root = new THREE.Group()
  const post = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.15, 6, 16), new THREE.MeshStandardMaterial({ color }))
  post.position.y = 0.9
  post.castShadow = true
  root.add(post)
  scene.add(root)
  return { body: { id, side, x: 0, z: 0, y: 0, r: 0.55, tall: 1.8, yaw: 0, alive: true, immune: false, frozen: false }, root, cap: null, state: makeCaptainState(), post }
}
const me = doll(1, 0, 0x8a6a3c)
const foe = doll(2, 1, 0x3c6a9a)
const dolls = [me, foe]
const world = newBendWorld(7)
const BONE: Record<BendPart, string> = {
  handL: 'hand_l', handR: 'hand_r', elbowL: 'lowerarm_l', elbowR: 'lowerarm_r', chest: 'spine_03', head: 'Head', hips: 'pelvis', footL: 'foot_l', footR: 'foot_r',
}
/** where the parts sit on a plain post (across to the left, up, forward) */
const PLAIN: Record<BendPart, [number, number, number]> = {
  handL: [0.25, 1.25, 0.5], handR: [-0.25, 1.25, 0.5], elbowL: [0.35, 1.15, 0.2], elbowR: [-0.35, 1.15, 0.2],
  chest: [0, 1.3, 0], head: [0, 1.62, 0], hips: [0, 0.95, 0], footL: [0.15, 0.08, 0.1], footR: [-0.15, 0.08, -0.1],
}
const bodies: BendBodies = {
  part(id, part, out) {
    const d = dolls.find((o) => o.body.id === id)
    if (!d) return false
    const bone = d.cap?.root.getObjectByName(BONE[part])
    if (bone) bone.getWorldPosition(out)
    else {
      const [l, u, f] = PLAIN[part]
      const s = Math.sin(d.body.yaw), c = Math.cos(d.body.yaw)
      out.set(d.body.x + l * c + f * s, d.root.position.y + u, d.body.z - l * s + f * c)
    }
    return true
  },
}

let time = 0
/** the last move played, and how long ago it began */
let cast: { id: BendMoveId; t: number } | null = null
let casting: { d: Doll; id: BendMoveId; t: number; next: number } | null = null
const DT = 1 / 60
const log: { t: number; type: string; kind: string | null }[] = []

function place(d: Doll): void {
  d.root.position.set(d.body.x, heightAt(d.body.x, d.body.z) + d.body.y, d.body.z)
  d.root.rotation.y = d.body.yaw
}

function tick(): void {
  time += DT
  if (cast) cast.t += DT
  if (casting) {
    const c = casting
    c.t += DT
    const p = defaultPlan(c.id)
    const frame = 1 + c.t * 30 * p.rate
    while (c.next < p.marks.length && p.marks[c.next][1] <= frame) {
      castMark(world, c.d.body, c.id, p.marks[c.next++][0], c.d.body.yaw, dolls.map((d) => d.body))
    }
    if (c.next >= p.marks.length && frame >= p.frames) casting = null
  }
  // the ride carries its rider along, as the fighting rules do in a match
  for (const t of world.things) if (t.kind === 'ride' && t.phase === 'live' && t.by === 1) {
    t.vz = 9.5
    me.body.z += 9.5 * DT
    me.body.y = Math.min(0.4, me.body.y + 2 * DT)
  }
  // `lab.late`: as in a match when several ticks go by for one picture, the looks catch up just before the next step
  // (so they see what was only just made before it has moved)
  if (lab.late) for (const l of Object.values(looks)) l.sync(world.things, bodies, DT, time)
  stepBendWorld(world, DT, dolls.map((d) => d.body))
  for (const d of dolls) {
    place(d)
    if (d.cap) {
      d.state.baseY = d.root.position.y
      d.state.groundAt = heightAt
      d.cap.animator.update(DT, d.state)
      d.state.cast = ''
    }
  }
  scene.updateMatrixWorld()
  for (const e of world.fx) {
    log.push({ t: +time.toFixed(3), type: e.type, kind: e.kind })
    for (const l of Object.values(looks)) l.event(e as BendFx, bodies)
  }
  world.fx.length = 0
  world.hits.length = 0
  if (!lab.late) for (const l of Object.values(looks)) l.sync(world.things, bodies, DT, time)
  fx.update(DT)
  smoke.update(DT)
  water.update(DT, time)
  earth.update(DT, time)
  fire.update(DT, time)
  air.update(DT, time)
  impacts.update(DT)
  after.update(DT)
  post?.setHeat([], time, fire.heatSources())
}

const cams: Record<string, [[number, number, number], [number, number, number]]> = {
  // the game's own fighting camera: low behind the right shoulder, the fighter low on the left
  back: [[-1.6, 2.7, -5.6], [-0.4, 1.35, 4]],
  side: [[-9.5, 2.1, 3.2], [0, 1.2, 3.2]],
  front: [[2.4, 1.7, 9.2], [0, 1.2, 1]],
  // a few steps off: what a flame or a wave is made of
  near: [[-6.2, 1.9, 5], [0, 1.5, 5]],
  close: [[-2.6, 1.7, -1.2], [0.1, 1.2, 1.4]],
  foe: [[1.5, 2.2, 12.5], [0, 1.2, 0]],
  wide: [[-10.5, 4.2, -3.5], [0, 2.2, 4.6]],
  top: [[0, 15, 3.5], [0, 0, 4]],
}

const lab = {
  /** Load the two Trial captains (about half a minute in software rendering). */
  async bodies() {
    useTrialLook(true)
    for (const [d, el] of [[me, 'earth'], [foe, 'water']] as const) {
      const cap = await loadCaptain(el)
      if (!cap) continue
      d.cap = cap
      d.post.visible = false
      d.root.add(cap.root)
    }
    for (let i = 0; i < 20; i++) tick()
  },
  looks: () => Object.keys(looks),
  /** One look itself, to feed it a list of things of your own (how much fits at once). */
  look: (name: string) => looks[name],
  tier(t: 'low' | 'medium' | 'high') {
    for (const l of Object.values(looks)) l.setTier(t)
  },
  errors,
  world,
  log,
  scene,
  camera,
  renderer,
  /** A fresh field with `me` about to do a move. `foe` metres ahead (`side` metres to my left), `wall`: they have that wall up, `mine`: I have a stone wall up, `by: 'foe'`: they do the move at me, `frozen`: the foe is in ice. */
  play(id: BendMoveId, o: { foe?: number; side?: number; wall?: 'stone-wall' | 'ice-wall'; mine?: boolean; by?: 'me' | 'foe'; frozen?: boolean } = {}) {
    world.things.length = world.fx.length = world.hits.length = 0
    log.length = 0
    for (const l of Object.values(looks)) l.clear()
    earth.clear()
    water.clear()
    fire.clear()
    air.clear()
    impacts.clear()
    after.clear()
    Object.assign(me.body, { x: 0, z: 0, y: 0, yaw: 0, frozen: false })
    Object.assign(foe.body, { x: o.side ?? 0, z: o.foe ?? 7, y: 0, yaw: Math.PI, frozen: false })
    casting = null
    const all = dolls.map((d) => d.body)
    if (o.wall) {
      castMark(world, foe.body, o.wall, 'rise', foe.body.yaw, all)
      lab.run(0.4)
      if (o.wall === 'ice-wall') castMark(world, foe.body, o.wall, 'freeze', foe.body.yaw, all)
      lab.run(0.6)
    }
    if (o.mine) {
      castMark(world, me.body, 'stone-wall', 'rise', me.body.yaw, all)
      lab.run(1)
    }
    if (o.frozen) {
      foe.body.frozen = true
      freezeOn(world, foe.body, 1, 0)
      lab.run(0.5)
    }
    log.length = 0
    const d = o.by === 'foe' ? foe : me
    casting = { d, id, t: 0, next: 0 }
    cast = { id, t: 0 }
    const def = BEND_MOVES[id]
    d.state.cast = def.kata.clip
    d.state.castLead = markDelay(defaultPlan(id), def.kata.on)
  },
  /** `me` in the air on a water spout (a water bender's second jump). */
  spout(high = 1.6) {
    lab.play('dodge')
    casting = null
    me.body.y = high
    lab.run(1 / 60)
    ;(looks.BendWaterVisuals as unknown as { spout(id: number, b: BendBodies): void }).spout(1, bodies)
  },
  run(seconds: number) {
    for (let t = 0; t < seconds - 1e-6; t += DT) tick()
  },
  /** Compile every look ahead, as the game does behind its loading screen; programs before and after. */
  async warmUp() {
    const before = renderer.info.programs?.length ?? 0
    for (const l of Object.values(looks)) await l.warm(renderer, scene, camera)
    return [before, renderer.info.programs?.length ?? 0]
  },
  /** Run until `after` seconds past a mark of the move under way. */
  to(mark: BendMark, after = 0) {
    // (also once the body is done and what it threw goes on)
    if (!cast) return
    lab.run(Math.max(0, markDelay(defaultPlan(cast.id), mark) + after - cast.t))
  },
  move(who: 'me' | 'foe', x: number, z: number, y = 0, yaw?: number) {
    const b = (who === 'me' ? me : foe).body
    Object.assign(b, { x, z, y, yaw: yaw ?? b.yaw })
  },
  /** true: the looks catch up before each step instead of after it (see `tick`) */
  late: false,
  cam(name: string) {
    const c = cams[name]
    lab.view(c[0], c[1])
  },
  /** Fixed camera; heights are above the ground at the middle. */
  view(from: [number, number, number], to: [number, number, number]) {
    const g = heightAt(0, 0)
    camera.position.set(from[0], from[1] + g, from[2])
    camera.lookAt(to[0], to[1] + g, to[2])
  },
  draw() {
    const g = heightAt(0, 0)
    sun.position.copy(sunDir).multiplyScalar(45).add(new THREE.Vector3(0, g, 5))
    sun.target.position.set(0, g, 5)
    camera.updateMatrixWorld()
    fx.syncScale(renderer, camera)
    smoke.syncScale(renderer, camera)
    syncWaterLight(sunDir, sun.color, hemi.color, hemi.groundColor)
    if (post) post.render()
    else renderer.render(scene, camera)
    return lab.info()
  },
  info() {
    const by: Record<string, Record<string, number>> = {}
    for (const [k, l] of Object.entries(looks)) by[k] = l.info()
    return { time: +time.toFixed(2), things: world.things.map((t) => `${t.kind}:${t.phase}`), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length ?? 0, looks: by }
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
void loaded.then(() => {
  lab.cam('back')
  for (let i = 0; i < 2; i++) tick()
  ;(window as unknown as { ready: boolean }).ready = true
})
