// Dev page: the gallery without the game, and Load & Walk through a base of plain blocks. Not in the build.
import * as THREE from 'three'
import { BASE_THEMES } from '../../../layout/index.ts'
import { WalkerControls, BaseWalker, WalkerPrompt, placeWalker } from '../../../walker/index.ts'
import { createBaseGallery, walkSite, type WalkRequest } from '../index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true })
document.body.append(renderer.domElement)
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400)
const fit = (): void => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', fit)
fit()

let stop: (() => void) | null = null
let walker: BaseWalker | null = null

function walk({ layout }: WalkRequest): void {
  const site = walkSite(layout)
  const { palette } = BASE_THEMES[layout.faction]
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xbfd3de)
  scene.add(new THREE.HemisphereLight(0xffffff, 0x665544, 2.2))
  const sun = new THREE.DirectionalLight(0xffffff, 2)
  sun.position.set(30, 60, 20)
  scene.add(sun)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(site.half * 2, site.half * 2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: palette.ground }))
  scene.add(ground)
  const wall = new THREE.MeshLambertMaterial({ color: palette.wall })
  for (const c of site.colliders) {
    if (c.kind !== 'box' || c.height === undefined) continue
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.maxX - c.minX, c.height, c.maxZ - c.minZ), wall)
    m.position.set((c.minX + c.maxX) / 2, c.height / 2, (c.minZ + c.maxZ) / 2)
    scene.add(m)
  }
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1).translate(0, 0.9, 0), new THREE.MeshLambertMaterial({ color: palette.glow }))
  scene.add(body)
  const w = new BaseWalker({ ...site, onInteract: (id) => console.log('use', id), onPrompt: (p) => prompt.show(p) })
  const prompt = new WalkerPrompt(document.body, () => w.tap())
  const controls = new WalkerControls(renderer.domElement)
  const out = document.createElement('button')
  out.id = 'out'
  out.textContent = 'Back to the bases'
  out.onclick = () => {
    stop?.()
    gallery.open()
  }
  document.body.append(out)
  let last = performance.now()
  renderer.setAnimationLoop((t) => {
    const dt = (t - last) / 1000
    last = t
    w.update(dt, controls.read(dt))
    placeWalker(w, body, camera)
    renderer.render(scene, camera)
  })
  walker = w
  stop = () => {
    renderer.setAnimationLoop(null)
    controls.dispose()
    prompt.dispose()
    out.remove()
    walker = null
  }
}

const level = Number(new URLSearchParams(location.search).get('level')) || 5
const gallery = createBaseGallery({ onWalk: walk, cityLevel: () => level })
gallery.open()
Object.assign(window, { lab: { gallery, get walker() { return walker } } })
