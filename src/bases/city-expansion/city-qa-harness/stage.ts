// The stage cities are photographed on: one renderer, one sun, a floor and a sky, the same for all.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { QA_VIEWPORTS, type CityQaViewport } from './config.ts'
import { readPicture } from './pixels.ts'
import type { CityQaMount, CityQaShot, CityQaStage, CityQaView, CityQaViewId } from './types.ts'

export interface CityQaStageOptions {
  /** Drawn on this one; a loose one is made if left out. */
  canvas?: HTMLCanvasElement
  /** On unless said: the counts then hold the shadow pass, as in the game. */
  shadows?: boolean
}

const EYE = 1.7
const FOV = 55
const STEP = 1 / 60
/** The floor lies this much lower than asked, so it never flickers through paving at the same height. */
const FLOOR_GAP = 0.05
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i

/** Three looks at a city whose War Gate faces +z, worked out from its size and the aspect of the picture. */
export function cityViews(box: THREE.Box3, aspect: number, floorAt?: CityQaMount['floorAt']): Record<CityQaViewId, CityQaView> {
  const c = box.getCenter(new THREE.Vector3())
  const s = box.getSize(new THREE.Vector3())
  const tall = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
  // Far enough that the whole width fits, seen from half above.
  const back = Math.max(s.x / 2 / (tall * aspect), (s.z * 0.45 + s.y * 0.5) / 2 / tall) + s.z * 0.3
  const x = c.x + 1.5
  const z = c.z + s.z * 0.34
  const eye = (floorAt?.(x, z) ?? 0) + EYE
  return {
    aerial: { id: 'aerial', from: [c.x + s.x * 0.18, back * 0.62 + s.y * 0.4, c.z + back * 0.85], to: [c.x, s.y * 0.1, c.z] },
    gate: { id: 'gate', from: [c.x + 7, 6, box.max.z + 26], to: [c.x, 6, box.max.z - 10] },
    street: { id: 'street', from: [x, eye, z], to: [c.x, eye + 3, c.z - s.z * 0.2] },
  }
}

/** The box round what is solid: mist and motes past the walls do not count. */
export function cityBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true)
  const all = new THREE.Box3()
  const solid = new THREE.Box3()
  const one = new THREE.Box3()
  root.traverseVisible((o) => {
    const mesh = o as THREE.InstancedMesh
    if (!mesh.isMesh) return
    if (mesh.isInstancedMesh) {
      if (mesh.count === 0) return
      if (!mesh.boundingBox) mesh.computeBoundingBox()
      one.copy(mesh.boundingBox as THREE.Box3)
    } else {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      one.copy(mesh.geometry.boundingBox as THREE.Box3)
    }
    one.applyMatrix4(mesh.matrixWorld)
    all.union(one)
    if (mesh.castShadow) solid.union(one)
  })
  return solid.isEmpty() ? all : solid
}

export function createCityQaStage(options: CityQaStageOptions = {}): CityQaStage {
  const renderer = new THREE.WebGLRenderer({ canvas: options.canvas, antialias: true, powerPreference: 'high-performance' })
  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = options.shadows ?? true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  // three.js starts its count over after the shadow pass, which would leave that pass out.
  renderer.info.autoReset = false
  const problems: string[] = []
  renderer.debug.onShaderError = (g, program, vertex, fragment) => {
    const log = [g.getProgramInfoLog(program), g.getShaderInfoLog(vertex), g.getShaderInfoLog(fragment)].filter(Boolean).join(' ')
    problems.push(`shader: ${log.trim()}`)
  }

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xa9b9c6)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const sky = pmrem.fromScene(room)
  room.dispose()
  pmrem.dispose()
  scene.environment = sky.texture
  scene.environmentIntensity = 0.35
  const sun = new THREE.DirectionalLight(0xffeed8, 3)
  sun.castShadow = true
  sun.shadow.normalBias = 0.06
  const fill = new THREE.HemisphereLight(0xdfeaf5, 0x5a5248, 0.9)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x6b6a60, roughness: 1 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(sun, sun.target, fill, floor)
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 3000)

  let mounted: CityQaMount | null = null
  let box = new THREE.Box3()
  const pixel = new Uint8Array(4)

  const draw = (): void => {
    renderer.info.reset()
    renderer.render(scene, camera)
  }
  const grab = (): Uint8Array => {
    const w = gl.drawingBufferWidth
    const h = gl.drawingBufferHeight
    const out = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out)
    return out
  }
  const look = (v: CityQaView): void => {
    camera.position.set(v.from[0], v.from[1], v.from[2])
    camera.lookAt(v.to[0], v.to[1], v.to[2])
    camera.updateMatrixWorld()
  }

  const stage: CityQaStage = {
    gpu: { name, software: SOFTWARE.test(name) },
    setViewport(v: Readonly<CityQaViewport>) {
      renderer.setPixelRatio(v.pixelRatio)
      renderer.setSize(v.width, v.height)
      camera.aspect = v.width / v.height
      camera.updateProjectionMatrix()
      const map = v.profile === 'mobile' ? 1024 : 2048
      if (sun.shadow.mapSize.x !== map) {
        sun.shadow.mapSize.set(map, map)
        sun.shadow.map?.dispose()
        sun.shadow.map = null
      }
    },
    show(mount) {
      stage.clear()
      mounted = mount
      box = cityBounds(mount.root)
      if (box.isEmpty()) throw new Error('the city has nothing in it')
      scene.add(mount.root)
      floor.position.y = -(mount.sunk ?? 0) - FLOOR_GAP
      const c = box.getCenter(new THREE.Vector3())
      const r = box.getSize(new THREE.Vector3()).length() / 2
      sun.target.position.set(c.x, 0, c.z)
      sun.position.set(c.x + r * 0.7, r * 1.1, c.z + r * 0.8)
      Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: r * 3.2 })
      sun.shadow.camera.updateProjectionMatrix()
    },
    span() {
      const s = box.getSize(new THREE.Vector3())
      return Math.max(s.x, s.z)
    },
    shoot(id): CityQaShot {
      if (!mounted) throw new Error('shoot: no city on the stage')
      look(cityViews(box, camera.aspect, mounted.floorAt)[id])
      mounted.update?.(STEP, camera)
      mounted.root.visible = false
      draw()
      const empty = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
      const without = grab()
      mounted.root.visible = true
      draw()
      const { calls, triangles } = renderer.info.render
      const picture = readPicture(grab(), without, gl.drawingBufferWidth, gl.drawingBufferHeight)
      return { view: id, drawCalls: calls - empty.calls, triangles: triangles - empty.triangles, picture }
    },
    time(frames, warm) {
      if (!mounted) throw new Error('time: no city on the stage')
      const at = cityViews(box, camera.aspect, mounted.floorAt).street
      const out: number[] = []
      for (let i = 0; i < frames + warm; i++) {
        look(at)
        // A slow look round, so culling and detail levels do their work.
        camera.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, Math.sin((i / (frames + warm)) * Math.PI * 2) * 0.7)
        camera.updateMatrixWorld()
        const from = performance.now()
        mounted.update?.(STEP, camera)
        draw()
        // Reading a pixel back waits until the graphics card is done.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        if (i >= warm) out.push(performance.now() - from)
      }
      return out
    },
    clear() {
      if (mounted) scene.remove(mounted.root)
      mounted = null
    },
    memory: () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
    errors() {
      for (let e = gl.getError(), n = 0; e !== gl.NO_ERROR && n < 8; e = gl.getError(), n++) problems.push(`WebGL error 0x${e.toString(16)}`)
      return problems.splice(0)
    },
    dispose() {
      stage.clear()
      floor.geometry.dispose()
      floor.material.dispose()
      sun.dispose()
      fill.dispose()
      sky.dispose()
      renderer.dispose()
      // A browser keeps only a few WebGL contexts: give back our own, never a canvas that was lent.
      if (!options.canvas) renderer.forceContextLoss()
    },
  }
  stage.setViewport(QA_VIEWPORTS[0])
  return stage
}
