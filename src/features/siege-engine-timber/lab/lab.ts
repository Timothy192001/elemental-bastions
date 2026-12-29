// Dev only (not in the build): a ram and a trebuchet by themselves, as they were and as they are. `lab.show(...)`; `sheet.cjs` takes pictures.
import * as THREE from 'three'
import type { FactionId } from '../../../bases/core/index.ts'
import { EngineLooks } from '../../siege-ram-catapult/looks.ts'
import { ShotField, makeEngine } from '../../siege-ram-catapult/rules.ts'
import { over, type Looks } from '../dress.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xb9c4d0)
scene.add(new THREE.HemisphereLight(0xdfeaff, 0x6b5a3a, 1.4))
const sun = new THREE.DirectionalLight(0xffe2b8, 3)
sun.position.set(14, 20, 16)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 60 })
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x7c7560, roughness: 1 }))
ground.receiveShadow = true
scene.add(sun, ground)
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400)
type View = [kind: 'ram' | 'trebuchet', from: THREE.Vector3Tuple, to: THREE.Vector3Tuple]
const VIEWS: Record<string, View> = {
  ram: ['ram', [6.2, 3.2, 7.4], [0, 1.8, 0.4]], head: ['ram', [2.6, 1.9, 6.2], [0, 1.5, 2.6]], roof: ['ram', [5.5, 7, -4], [0, 2.6, 0]], under: ['ram', [3.4, 1.3, 0.6], [0, 1.6, 0]],
  treb: ['trebuchet', [7.2, 3.6, 7.6], [0, 2.6, -0.4]], back: ['trebuchet', [-5.6, 2.6, -8], [0, 2.4, -0.6]], cup: ['trebuchet', [2.4, 2.6, -6.4], [0, 1, -3.6]], winch: ['trebuchet', [3.4, 2, -4], [0, 1.2, -1.4]],
}
let clear = (): void => {}
const lab = {
  /** `arm`: 0 wound down to 1 let go; `swing`: the trunk's angle; `down`: seconds broken; `rolled`: metres */
  show(f: FactionId, view: string, o: { before?: boolean; arm?: number; swing?: number; down?: number; rolled?: number; level?: number; px?: number } = {}): Record<string, unknown> {
    clear()
    const px = o.px ?? 560
    const [kind, from, to] = VIEWS[view]
    const e = makeEngine(1, kind, [{ x: 0, z: 0 }], 0)
    e.arm = o.arm ?? 0
    e.log.angle = o.swing ?? 0
    e.rolled = o.rolled ?? 0
    if (o.down !== undefined) Object.assign(e, { state: 'down', t: o.down })
    const t = performance.now()
    const undo = o.before ? null : over(EngineLooks.prototype as unknown as Looks, () => [f, o.level ?? 0])
    const looks = new EngineLooks(f, f, () => 0)
    looks.update(1 / 60, [e], new ShotField(f, {} as never))
    const ms = Math.round(performance.now() - t)
    scene.add(looks.group)
    clear = () => { looks.dispose(); undo?.undo() }
    renderer.setSize(px, px)
    camera.position.set(...from)
    camera.lookAt(...to)
    renderer.render(scene, camera)
    const { calls, triangles } = renderer.info.render
    return { f, view, ms, calls, triangles }
  },
  picture: (): string => renderer.domElement.toDataURL('image/jpeg', 0.9),
}
;(window as unknown as { lab: typeof lab }).lab = lab
