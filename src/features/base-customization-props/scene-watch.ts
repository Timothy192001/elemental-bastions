// Finds the scene of the walkable city, which no hook hands out: three.js calls `Scene.onBeforeRender` for every scene it
// draws, so while the city is open and not found yet this listens there. Other features do the same, so it only passes on
// what it finds in its way, and puts nothing back that somebody has wrapped since.
import * as THREE from 'three'
import type { CityView } from './props.ts'

export interface City {
  scene: THREE.Scene
  renderer: THREE.WebGLRenderer
  camera: THREE.Camera
  /** the city's layer on the page */
  root: HTMLElement
}

type Hook = THREE.Scene['onBeforeRender']

export class SceneWatch {
  found: City | null = null
  private listening = false
  private before: Hook | null = null

  private readonly hook: Hook = (...args) => {
    const [renderer, scene, camera] = args
    this.before?.apply(scene, args)
    if (!this.listening) return
    // (the sky is drawn by itself first, for what mirrors it)
    const root = renderer.domElement.closest?.<HTMLElement>('.ebct-root')
    if (!root || viewOf(scene) === null) return
    this.found = { scene, renderer, camera, root }
    this.stop()
  }

  start(): void {
    if (this.listening || this.found) return
    this.listening = true
    const proto = THREE.Scene.prototype as THREE.Scene
    // (still there, or inside somebody else's, from the last visit)
    if (this.before) return
    this.before = proto.onBeforeRender
    proto.onBeforeRender = this.hook
  }

  private stop(): void {
    this.listening = false
    const proto = THREE.Scene.prototype as Partial<THREE.Scene>
    if (proto.onBeforeRender !== this.hook || !this.before) return
    if (this.before === THREE.Object3D.prototype.onBeforeRender) delete proto.onBeforeRender
    else proto.onBeforeRender = this.before
    this.before = null
  }

  reset(): void {
    this.found = null
    this.stop()
  }
}

/** Which of its three yards the city shows now; null when this is no city. Allocates nothing. */
export function viewOf(scene: THREE.Object3D): CityView | null {
  let outpost = false
  let view: CityView = 'outpost'
  for (const o of scene.children) {
    if (o.name === 'outpost') outpost = true
    else if ((o.name === 'city' || o.name === 'defend') && o.visible) view = o.name
  }
  return outpost ? view : null
}
