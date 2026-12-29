// Dev only: one faction's turret with its crew through a reload, no game around it. `window.lab`, used by sheet.cjs.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { SiegeTurretVisuals } from '../../../bases/siege/turrets-visuals/index.ts'
import type { TurretView } from '../../../bases/siege/turrets-visuals/rules.ts'
import { STARTER_OUTFITS } from '../../../bases/hero/index.ts'
import { loadForge, forgeStatus, forgeWorn } from '../../../game/motion-loader.ts'
import { MotionStage } from '../../../game/motion-stage.ts'
import { pickCharacter } from '../../../game/motion-cast.ts'
import type { Quality } from '../../realistic-ai-characters/rules.ts'
import { muster } from '../register.ts'

const W = 420, H = 330
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(W, H)
r.toneMapping = THREE.ACESFilmicToneMapping
r.shadowMap.enabled = true
document.body.append(r.domElement)
new MotionStage({} as never)
const cam = new THREE.PerspectiveCamera(38, W / H, 0.1, 60)
const crews = muster(() => cam.matrixWorld)

function stage(kind: FactionId, quality: Quality, old: boolean) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x8fa3b3)
  scene.add(new THREE.HemisphereLight(0xe6eeff, 0x776a55, 1.5))
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.8)
  sun.position.set(-4, 7, 5)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 })
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.2, 40).translate(0, -0.1, 0), new THREE.MeshStandardMaterial({ color: 0x77736b, roughness: 1 }))
  floor.receiveShadow = true
  scene.add(sun, floor)
  const v = new SiegeTurretVisuals(scene, { ground: () => 0 })
  const c = old ? null : crews.man(v, kind, quality)
  return { scene, v, c }
}
type Phase = TurretView['phase']
const lab = {
  /** `at`: seconds of a 3 s reload, or -1 for a loaded machine, or 10 + seconds since it was destroyed. */
  shot(kind: FactionId, at: number, from: [number, number, number], to: [number, number, number], old = false, quality: Quality = 'high'): { url: string; ready: boolean; ms: number; info: unknown } {
    const began = performance.now()
    const s = stage(kind, quality, old), ms = performance.now() - began
    cam.position.set(...from)
    cam.lookAt(...to)
    cam.updateMatrixWorld()
    const step = (phase: Phase, timer: number): void => s.v.update([{ id: 'a', kind, x: 0, y: 1, z: 0, yaw: 0, phase, timer }], [], [], 1 / 30)
    for (let t = 0; t < 0.6; t += 1 / 30) step('ready', 0)
    if (at >= 10) for (let t = 0; t < at - 10; t += 1 / 30) step('destroyed', 0)
    else if (at >= 0) for (let t = 0; t <= at; t += 1 / 30) step('reload', 3 - t)
    r.render(s.scene, cam)
    const url = r.domElement.toDataURL('image/jpeg', 0.9), info = s.c?.info()
    s.v.dispose()
    return { url, ready: s.c?.ready ?? false, ms, info }
  },
}
async function begin(): Promise<void> {
  await loadForge(false)
  await Promise.all(FACTION_IDS.map((f) => {
    const id = pickCharacter(forgeStatus().characters, STARTER_OUTFITS[f].element, 'foe') ?? pickCharacter(forgeStatus().characters, STARTER_OUTFITS[f].element, 'player')
    return id === null ? false : forgeWorn(id)
  }))
  ;(window as unknown as { lab: typeof lab }).lab = lab
}
void begin()
