// Dev only: the four champions on a bare field, stepped by hand (`npm run dev`, then
// /src/bases/city-expansion/faction-siege-bosses/lab/). Not in the build. `window.lab`:
//   still(faction, view, yaw, heat)   one body in one pose        view(w, h, from, to)  draw()
//   fight(faction, ahead, only)       a champion against a man    run(s)  until(at)  hurt(share)  play()  info()  cost()
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { SiegeBossModel } from '../siegeBossMeshes.ts'
import type { RigView } from '../bossRig.ts'
import { createSiegeBoss, type BossAttack, type BossTarget, type SiegeBoss } from '../index.ts'
import { Plumes } from '../../../../game/plume-visuals.ts'
import { syncWaterLight } from '../../../../game/water-visuals.ts'
import type { FactionId } from '../../../core/index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa8bccb)
scene.fog = new THREE.Fog(0xa8bccb, 40, 160)
// a sky to mirror: bright above, a warm band, dark ground, a sun
const sky = new THREE.Scene()
sky.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide,
  vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 p; void main(){ vec3 d = normalize(p); vec3 c = mix(vec3(0.85,0.78,0.68), vec3(0.26,0.42,0.68), smoothstep(0.0,0.7,d.y)); c = mix(c, vec3(0.13,0.12,0.09), smoothstep(0.03,-0.12,d.y)); c += vec3(9.0,7.5,5.5) * pow(max(0.0, dot(d, normalize(vec3(0.55,0.6,0.6)))), 90.0); gl_FragColor = vec4(c,1.0); }' })))
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(sky, 0.01).texture
scene.environmentIntensity = 0.75
scene.add(new THREE.HemisphereLight(0xcfe0f5, 0x5a4c36, 0.5))
const sun = new THREE.DirectionalLight(0xffe9c8, 3)
sun.position.set(16, 22, 18)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0006
sun.shadow.normalBias = 0.03
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 80 })
scene.add(sun)
const tex = new THREE.TextureLoader().load('/textures/forest_ground_04_col.jpg')
tex.wrapS = tex.wrapT = THREE.RepeatWrapping
tex.repeat.set(30, 30)
tex.colorSpace = THREE.SRGBColorSpace
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }))
floor.receiveShadow = true
scene.add(floor)
const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 400)
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 }))
composer.addPass(new RenderPass(scene, camera))
composer.addPass(new OutputPass())

let body: SiegeBossModel | null = null
const base: RigView = { state: 'walk', at: 0, attack: null, walked: 0, pace: 0, speed: 1, enraged: false, y: 0, sinceHurt: 9 }
const lab = {
  /** One body in one pose, settled for a second. */
  still(faction: FactionId, view: Partial<RigView> = {}, yaw = 0, heat = 0) {
    if (body?.faction !== faction) { body?.dispose(); body = new SiegeBossModel(faction); scene.add(body.root) }
    const v = { ...base, ...view }
    for (let i = 0; i < 40; i++) body.pose(1 / 30, 0, 0, 0, yaw, v)
    body.glow.uHeat.value = heat
    return body.triangles
  },
  view(w: number, h: number, from: number[], to: number[]) {
    renderer.setSize(w, h); composer.setSize(w, h)
    camera.aspect = w / h; camera.updateProjectionMatrix()
    camera.position.set(from[0], from[1], from[2]); camera.lookAt(to[0], to[1], to[2])
  },
  draw() { composer.render() },
}

// ---- the whole champion, stepped by hand ----
let boss: SiegeBoss | null = null
const cards = new Plumes(scene)
syncWaterLight(sun.position, new THREE.Color(1, 0.94, 0.84), new THREE.Color(0.75, 0.84, 0.92), new THREE.Color(0.42, 0.38, 0.28))
const man = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2, 6, 14).translate(0, 0.9, 0), new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.7 }))
man.castShadow = true
man.visible = false
scene.add(man)
const hud = document.createElement('div')
document.body.append(hud)
const hero: BossTarget = { id: 'hero', kind: 'hero', x: 0, z: 6, r: 0.4 }
let hits: unknown[] = []
const step = (dt: number): void => {
  if (!boss) return
  for (const e of boss.update(dt, [hero])) if (e.type === 'hit') hits.push([e.attack.id, Math.round(e.damage)])
  man.position.set(hero.x, 0, hero.z)
  cards.update(dt)
}
Object.assign(lab, {
  /** A champion with a man `ahead` metres before it. `only`: the one attack it may use. */
  fight(faction: FactionId, ahead = 5, only = '', level = 1, detail: 'low' | 'medium' | 'high' = 'high') {
    body?.dispose(); body = null
    boss?.dispose(); cards.clear(); hits = []
    hero.x = 0; hero.z = ahead; man.visible = true
    boss = createSiegeBoss({ scene, hud, faction, level, x: 0, z: 0, detail, seed: 3, onDefeat: (r) => { Object.assign(window, { reward: r }) } })
    if (only) {
      ;(boss.fight as { attacks: readonly BossAttack[] }).attacks = boss.fight.attacks.filter((a) => a.id === only).map((a) => ({ ...a, phase: 1 as const }))
    }
    return boss
  },
  run(s: number) { for (let t = 0; t < s - 1e-6; t += 1 / 60) step(1 / 60) },
  /** Runs until the wind-up is this far on (0..1), or, above 1, this many seconds after the blow. */
  until(at: number): void {
    for (let i = 0; i < 1500 && boss!.fight.state !== 'windup'; i++) step(1 / 60)
    for (let i = 0; i < 300 && boss!.fight.state === 'windup' && boss!.fight.charge < at; i++) step(1 / 60)
    if (at > 1) for (let t = 1; t < at; t += 1 / 60) step(1 / 60)
  },
  hurt(share: number) { return boss!.hurt(boss!.fight.maxHp * share) },
  info: () => ({ state: boss?.fight.state, hits, programs: renderer.info.programs?.length, triangles: boss?.model.triangles }),
  /** Draw calls of one plain picture, and script milliseconds a tick. */
  cost() {
    renderer.info.autoReset = false
    renderer.info.reset(); renderer.render(scene, camera)
    const withBoss = renderer.info.render.calls
    boss!.model.root.visible = boss!.fx.root.visible = false
    renderer.info.reset(); renderer.render(scene, camera)
    const without = renderer.info.render.calls
    boss!.model.root.visible = boss!.fx.root.visible = true
    renderer.info.autoReset = true
    const t = performance.now()
    for (let i = 0; i < 600; i++) step(1 / 60)
    return { calls: withBoss - without, ms: (performance.now() - t) / 600 }
  },
  /** Shaders compiled by `warm`, and by a whole fight after it (should add none); and what is left after `dispose`. */
  async warmth(faction: FactionId) {
    boss?.dispose(); boss = null
    const was = { ...renderer.info.memory }
    const b = createSiegeBoss({ scene, faction, x: 0, z: 0, seed: 3 })
    const keys = () => renderer.info.programs!.map((p) => p as unknown as { name: string; cacheKey: string })
    const warmed = (await b.warm(renderer, camera, scene, composer.readBuffer), renderer.info.programs!.length)
    const had = new Set(keys().map((p) => p.cacheKey))
    boss = b
    hero.x = 0
    for (let i = 0; i < 1200; i++) { hero.z = b.fight.z + 5; step(1 / 60); b.hurt(b.fight.maxHp / 2000); if (i % 40 === 0) composer.render() }
    b.hurt(1e9)
    for (let i = 0; i < 360; i++) { step(1 / 60); if (i % 40 === 0) composer.render() }
    const after = renderer.info.programs!.length
    b.dispose(); boss = null
    const names = keys().filter((p) => !had.has(p.cacheKey)).map((p) => p.name)
    return { warmed, after, names, gone: b.gone, geometries: renderer.info.memory.geometries - was.geometries, textures: renderer.info.memory.textures - was.textures }
  },
  play() {
    let last = performance.now()
    const tick = (now: number): void => { step(Math.min(0.05, (now - last) / 1000)); last = now; composer.render(); requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  },
})
Object.assign(window, { lab, ready: true })
