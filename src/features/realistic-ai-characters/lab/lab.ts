// Dev only (npm run dev, then /src/features/realistic-ai-characters/lab/). Not in the build: nothing imports it.
// Soldiers of the walls at any moment of what they do. ?faction=stone|flame|gale|tide (whose colours) &quality=low|medium|high
// window.lab is stepped by hand for pictures (shots.cjs).
import * as THREE from 'three'
import type { FactionId } from '../../../bases/core/index.ts'
import { STARTER_OUTFITS } from '../../../bases/hero/index.ts'
import { GarrisonVisuals, type SoldierRole } from '../../../bases/city-expansion/wall-defense/index.ts'
import { pickCharacter } from '../../../game/motion-cast.ts'
import { forgeBody, forgeStatus, forgeWorn, loadForge } from '../../../game/motion-loader.ts'
import { readHero } from '../../hero-grade-npcs/hero.ts'
import { Muster, ROLES, type Man } from '../muster.ts'
import type { Quality } from '../rules.ts'
import { Quartermaster } from '../shapes.ts'

const ask = new URLSearchParams(location.search), faction = (ask.get('faction') as FactionId | null) ?? 'stone', quality = (ask.get('quality') as Quality | null) ?? 'high'
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.debug.onShaderError = (gl, program, vs, fs) => console.error('SHADER', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xa9bfce)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x7a6a4e, 1.5))
const sun = new THREE.DirectionalLight(0xfff0d6, 3)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.02
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, far: 40 })
sun.position.set(3.5, 9, 6)
scene.add(sun)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x8d8474, roughness: 1 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200)

type Set = Partial<{ -readonly [K in keyof Man]: Man[K] }> & { role: SoldierRole }
const old = new GarrisonVisuals(faction, 80)
const figures = { body: old['body'], legs: old['legs'], arms: old['arms'] }
let muster = new Muster({ faction, most: 80, quality, shadows: true, figures, lie: 6 }), store: Quartermaster | null = null, men: Man[] = [], time = 0
scene.add(old.group)
old.group.add(muster.group)
const { element } = STARTER_OUTFITS[faction]
void loadForge(false).then(async () => {
  const id = pickCharacter(forgeStatus().characters, element, 'foe') ?? pickCharacter(forgeStatus().characters, element, 'player')
  if (id === null || !(await forgeWorn(id))) throw new Error('no fighter')
  store = new Quartermaster(readHero(forgeBody(id, element)!)!, faction)
  lab.fresh()
})
const lab = {
  renderer, scene, camera, get muster() { return muster }, get ready() { return muster.ready },
  /** a new muster: nobody remembers what they did */
  fresh() {
    muster.dispose()
    muster = new Muster({ faction, most: 80, quality, shadows: true, figures, lie: 6 })
    old.group.add(muster.group)
    if (store) muster.clothe(readyHero(), faction, store, ROLES)
  },
  see(from: number[], to: number[], fov = 30) {
    camera.position.set(from[0], from[1], from[2])
    camera.fov = fov
    camera.aspect = innerWidth / innerHeight
    camera.lookAt(to[0], to[1], to[2])
    camera.updateProjectionMatrix()
    renderer.setSize(innerWidth, innerHeight)
  },
  /** who stands there */
  cast(list: Set[]) {
    men = list.map((m, i) => ({ id: i + 1, x: (i - (list.length - 1) / 2) * -1.35, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, hp: 100, stride: 0, since: 99, arrived: true, post: null, ...m }))
  },
  /** `s` seconds of it; somebody who runs stays in the picture, and their feet go */
  run(s: number, tell?: (men: { -readonly [K in keyof Man]: Man[K] }[], t: number) => void) {
    const e = camera.matrixWorld.elements, dt = 1 / 60
    camera.updateMatrixWorld()
    for (let t = 0; t < s - 1e-6; t += dt) {
      time += dt
      const all = men as { -readonly [K in keyof Man]: Man[K] }[]
      for (const m of all) {
        m.since += dt
        m.stride += Math.hypot(m.vx, m.vz) * dt
      }
      tell?.(all, t)
      old.update(men as never, dt, time)
      muster.update(men, dt, time, { x: camera.position.x, y: camera.position.y, z: camera.position.z, dx: -e[8], dy: -e[9], dz: -e[10] })
    }
  },
  plain: (on: boolean) => void (muster.group.visible = !on, Object.values({ ...figures.arms, b: figures.body, l: figures.legs }).forEach((o) => void (o.visible = on))),
  draw() {
    renderer.render(scene, camera)
    return { ...muster.info(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length }
  },
}
const readyHero = () => store!['tailor']['hero']
;(window as unknown as { lab: typeof lab }).lab = lab
