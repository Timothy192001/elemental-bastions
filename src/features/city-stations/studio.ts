// A small stage of its own for the two stations that need the hero: the wardrobe's room and the drills' yard. The walking
// city keeps its scene, hero and camera to itself, so these bring theirs, and give all of it back when they close.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { applyThemeToCityGroup, createCityThemeKit, disposeThemeKit, markSurface, metricUVs } from '../../bases/city-details/theme-kits/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { createBaseHero, type BaseHero } from '../../bases/hero/index.ts'
import { buildYardPieces } from '../../bases/integration/city-details/pieces.ts'
import { zoneOf, type BaseLayout } from '../../bases/layout/index.ts'

export interface Studio {
  readonly root: HTMLElement
  readonly canvas: HTMLCanvasElement
  readonly camera: THREE.PerspectiveCamera
  readonly hero: BaseHero
  /** On the page and drawing. `step`: each frame, seconds, before the picture is drawn. */
  start(step: (dt: number) => void): void
  dispose(): void
}

/** The yard's walls (m): their height, and how far off the training ground. */
const WALL = { high: 4.6, off: 6 } as const

/** The hero in an empty room, or with a `yard` in the training ground of this layout. Null: no hero or no picture. */
export async function makeStudio(faction: FactionId, yard?: BaseLayout): Promise<Studio | null> {
  const hero = await createBaseHero(faction, null)
  if (!hero) return null
  const root = document.createElement('div')
  root.className = 'ebcs-studio'
  const canvas = document.createElement('canvas')
  root.append(canvas)
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  } catch {
    hero.dispose()
    return null
  }
  const coarse = matchMedia('(pointer: coarse)').matches
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const light = pmrem.fromScene(room, 0.04)
  room.dispose()
  pmrem.dispose()
  scene.environment = light.texture
  scene.environmentIntensity = 0.45
  const sun = new THREE.DirectionalLight(0xfff0dc, yard ? 2.4 : 1.7)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  const camera = new THREE.PerspectiveCamera(yard ? 58 : 40, 1, 0.1, 200)
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(yard ? 90 : 12, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: yard ? 0x8a7a5c : 0x77705c, roughness: 1 }),
  )
  floor.receiveShadow = true
  const kit = yard ? createCityThemeKit(faction) : null
  let pieces: THREE.Group | null = null
  const c = yard ? zoneOf(yard, 'training-ground').centre : { x: 0, z: 0 }
  floor.position.set(c.x, 0, c.z)
  sun.target.position.set(c.x, 0, c.z)
  if (yard && kit) {
    scene.background = new THREE.Color(0x9fb6c4)
    sun.position.set(c.x + 9, 16, c.z + 7)
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 })
    pieces = buildYardPieces(yard, kit, true)
    // four walls round it: nobody looks out of an empty yard into nothing
    const { minX, maxX, minZ, maxZ } = zoneOf(yard, 'training-ground').bounds
    const [w, d] = [maxX - minX + WALL.off * 2, maxZ - minZ + WALL.off * 2]
    const walls = new THREE.Group()
    for (const [x, z, long, yaw] of [[0, d / 2, w, 0], [0, -d / 2, w, 0], [w / 2, 0, d, Math.PI / 2], [-w / 2, 0, d, Math.PI / 2]] as const) {
      const g = new THREE.BoxGeometry(long, WALL.high, 0.8).toNonIndexed()
      metricUVs(g, 'masonry')
      const m = markSurface(new THREE.Mesh(g), 'masonry')
      m.position.set(c.x + x, WALL.high / 2, c.z + z)
      m.rotation.y = yaw
      m.receiveShadow = true
      walls.add(m)
    }
    applyThemeToCityGroup(walls, kit)
    pieces.add(walls)
    scene.add(pieces)
  } else {
    scene.background = new THREE.Color(0x77858c)
    sun.position.set(2.5, 4, 4)
    camera.position.set(0, 1.4, 5.4)
    camera.lookAt(0, 0.95, 0)
  }
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xcfe0ff, 0x6a5a40, yard ? 0.8 : 0.35), floor, hero.root)

  let last = 0
  let gone = false
  const fit = (): void => {
    renderer.setPixelRatio(Math.min(coarse ? 1.5 : 2, devicePixelRatio))
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  return {
    root, canvas, camera, hero,
    start(step) {
      document.body.append(root)
      addEventListener('resize', fit)
      fit()
      last = performance.now()
      renderer.setAnimationLoop((now) => {
        const dt = Math.min(0.05, (now - last) / 1000)
        last = now
        if (gone || !(dt > 0)) return
        step(dt)
        // (the step may have closed the station)
        if (!gone) renderer.render(scene, camera)
      })
    },
    dispose() {
      if (gone) return
      gone = true
      renderer.setAnimationLoop(null)
      removeEventListener('resize', fit)
      hero.dispose()
      pieces?.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
      if (kit) disposeThemeKit(kit)
      floor.geometry.dispose()
      floor.material.dispose()
      sun.shadow.map?.dispose()
      light.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      root.remove()
    },
  }
}
