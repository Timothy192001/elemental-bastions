// The camera and the light while the hero is looked at. Neither the city nor the Wardrobe's room hands out its camera, and
// both go on using it: so it is borrowed for the length of a draw. three.js tells a scene before and after it is drawn
// (`onBeforeRender`, `onAfterRender`), with the camera in hand; between the two it stands where we want it, and after it
// everything is as it was. Nothing has to be put back when this closes.
import * as THREE from 'three'
import { RIM } from '../../game/captain.ts'
import { canonBone } from '../../game/motion-rig.ts'
import { AIM, Glide, STUDIO, VIEW, between, fitRoom, glance, lensFor, makeOrbit, nearestTurn, orbitOf, pictureHeight, shotOf, smooth, wrap, type Free, type Orbit, type ShotId } from './rules.ts'

/** What is needed of a `BaseHero`. */
export interface Figure {
  readonly root: THREE.Object3D
  readonly captain: { readonly root: THREE.Object3D }
  readonly state: { lookYaw: number }
}

export interface Place {
  /** the page's layer the picture is in: another renderer's draw of the scene is none of ours */
  host: HTMLElement
  /** free metres from a point along a direction (unit over the ground, `rise` per metre), at most `most` */
  room?(x: number, y: number, z: number, dx: number, dz: number, rise: number, most: number): number
  /** cuts in place of glides */
  calm: boolean
}

type Hook = THREE.Scene['onBeforeRender']

const point = new THREE.Vector3()
const ahead = new THREE.Vector3()
const seen = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, lens: 1, ox: 0, oy: 0 }

export class HeroCloseup {
  readonly hero: Figure
  readonly scene: THREE.Scene
  shot: ShotId = 'face'
  /** which hand is looked at */
  side: 'l' | 'r' = 'l'
  free: Free = { x: 0, y: 0, w: 1, h: 1 }
  held = false
  private readonly place: Place
  private readonly bones = new Map<string, THREE.Object3D>()
  private readonly glide = new Glide()
  private readonly goal = makeOrbit()
  private readonly home = makeOrbit()
  private readonly shown = makeOrbit()
  /** the player's own turn and zoom over the shot's */
  private yaw = 0
  private pitch = 0
  private zoom = 1
  private aspect = 1
  private room = Infinity
  private light = 0
  /** has the game's camera been seen yet? */
  private begun = false
  /** seconds on the way back, or -1 */
  private leaving = -1
  private over = false
  private readonly hooks: { before: Hook | null; after: Hook | null }

  private readonly saved = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 0, view: null as THREE.PerspectiveCamera['view'], rim: new THREE.Vector4(), color: new THREE.Color(), fill: 0 }
  private borrowed: THREE.PerspectiveCamera | null = null

  constructor(hero: Figure, scene: THREE.Scene, place: Place) {
    this.hero = hero
    this.scene = scene
    this.place = place
    hero.captain.root.traverse((o) => {
      const name = (o as THREE.Bone).isBone ? canonBone(o.name) : ''
      if (name && !this.bones.has(name)) this.bones.set(name, o)
    })
    const own = (k: 'onBeforeRender' | 'onAfterRender'): Hook | null => (Object.hasOwn(scene, k) ? scene[k] : null)
    this.hooks = { before: own('onBeforeRender'), after: own('onAfterRender') }
    scene.onBeforeRender = this.before
    scene.onAfterRender = this.after
    this.look('face')
  }

  /** Another shot; the same hand's again is the other hand's. */
  look(id: ShotId): void {
    if (id === 'hands') this.side = this.shot === 'hands' && this.side === 'l' ? 'r' : 'l'
    this.shot = id
    const s = shotOf(id)
    this.yaw = id === 'hands' && this.side === 'r' ? -s.yaw : s.yaw
    this.pitch = s.pitch
    this.zoom = 1
  }

  /** Pixels of drag. */
  turn(dx: number, dy: number): void {
    this.yaw -= dx * VIEW.drag
    this.pitch = Math.max(VIEW.low, Math.min(VIEW.high, this.pitch + dy * VIEW.drag))
  }

  /** `by` over 1: more in the picture. */
  zoomBy(by: number): void {
    this.zoom = Math.max(VIEW.near, Math.min(VIEW.wide, this.zoom * by))
  }

  /** The way back to the game's own view begins; `done` says when it is there. */
  leave(): void {
    if (this.leaving >= 0) return
    this.held = false
    this.leaving = 0
    if (this.place.calm || !this.begun) this.dispose()
  }

  get done(): boolean {
    return this.over
  }

  /** Every frame, before the picture is drawn. */
  update(dt: number): void {
    if (this.over || !(dt > 0)) return
    const back = this.leaving >= 0
    this.light += ((back ? 0 : 1) - this.light) * (1 - Math.exp(-(back ? 2 : 1) * STUDIO.rate * dt))
    if (back) {
      this.leaving += dt
      if (this.leaving >= VIEW.back) this.dispose()
      return
    }
    if (!this.begun) return
    this.aim()
    if (this.place.calm && !this.held) this.glide.jump(this.goal)
    else this.glide.step(this.goal, dt, this.held)
    this.reach(this.glide.at, dt)
  }

  /** The head turns to who is looking; the city writes its own wish again before each pose. */
  posed(pose: () => void): void {
    const { state } = this.hero
    const was = state.lookYaw
    if (this.begun && this.leaving < 0 && !this.over) state.lookYaw = glance(this.glide.at.yaw - this.facing())
    pose()
    state.lookYaw = was
  }

  dispose(): void {
    if (this.over) return
    this.over = true
    this.giveBack()
    const { scene, hooks } = this
    // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
    for (const [k, mine, was] of [['onBeforeRender', this.before, hooks.before], ['onAfterRender', this.after, hooks.after]] as const) {
      if (scene[k] !== mine) continue
      if (was) scene[k] = was
      else delete (scene as Partial<THREE.Scene>)[k]
    }
  }

  /** For checks. */
  info() {
    const { yaw, pitch, tall, far, x, y, z } = this.glide.at
    return { shot: this.shot, side: this.side, yaw: wrap(yaw - this.facing()), pitch, tall: Math.exp(tall), far: Math.min(this.room, Math.exp(far)), at: [x, y, z] as const, light: this.light, leaving: this.leaving >= 0, still: this.begun && this.glide.near(this.goal) }
  }

  /** Which way the hero faces. */
  private facing(): number {
    this.hero.root.getWorldDirection(ahead)
    return Math.atan2(ahead.x, ahead.z)
  }

  private bone(name: string): boolean {
    const b = this.bones.get(name)
    if (b) point.setFromMatrixPosition(b.matrixWorld)
    return !!b
  }

  /** Where the shot is now, on the hero as they stand and breathe. */
  private aim(): void {
    const { goal, hero, shot } = this
    const s = shotOf(shot)
    const face = this.facing()
    const size = hero.captain.root.getWorldScale(ahead).y || 1
    if (shot === 'face' && this.bone('Head')) {
      point.y += AIM.face * size
      point.x += Math.sin(face) * AIM.faceAhead * size
      point.z += Math.cos(face) * AIM.faceAhead * size
    } else if (shot === 'hands' && this.bone(`hand_${this.side}`)) point.y -= AIM.hand * size
    else {
      point.setFromMatrixPosition(hero.root.matrixWorld)
      point.y += (shot === 'face' ? 1.62 : shot === 'hands' ? 0.85 : AIM.body) * size
    }
    goal.x = point.x
    goal.y = point.y
    goal.z = point.z
    goal.yaw = nearestTurn(this.glide.at.yaw, face + this.yaw)
    // (a drag goes on past the half turn: only a new shot takes the shorter way)
    this.yaw = goal.yaw - face
    goal.pitch = this.pitch
    const tall = pictureHeight(s, this.aspect, this.free) * size * this.zoom
    goal.tall = Math.log(tall)
    goal.far = Math.log(s.far * size * Math.sqrt(this.zoom))
    goal.ox = 0.5 - (this.free.x + this.free.w / 2)
    goal.oy = 0.5 - (this.free.y + this.free.h / 2)
  }

  /** The distance the walls leave; the lens keeps the picture's size (`wear`). */
  private reach(o: Orbit, dt: number): void {
    const want = Math.exp(o.far)
    const free = this.place.room?.(o.x, o.y, o.z, Math.sin(o.yaw), Math.cos(o.yaw), Math.tan(o.pitch), want + VIEW.pad)
    this.room = free === undefined ? want : fitRoom(this.room, want, free / Math.max(0.2, Math.cos(o.pitch)), dt)
  }

  private read(c: THREE.PerspectiveCamera, out: Orbit): void {
    c.getWorldDirection(ahead)
    const v = c.view?.enabled ? c.view : null
    Object.assign(seen, { x: c.position.x, y: c.position.y, z: c.position.z, dx: ahead.x, dy: ahead.y, dz: ahead.z, lens: THREE.MathUtils.degToRad(c.fov), ox: v ? v.offsetX / v.fullWidth : 0, oy: v ? v.offsetY / v.fullHeight : 0 })
    point.setFromMatrixPosition(this.hero.root.matrixWorld)
    point.y += AIM.body
    orbitOf(seen, point.distanceTo(c.position), out)
  }

  private readonly before: Hook = (...args) => {
    const [renderer, scene, camera] = args
    if (!this.over && !renderer.getRenderTarget() && this.place.host.contains(renderer.domElement) && (camera as THREE.PerspectiveCamera).isPerspectiveCamera) this.wear(camera as THREE.PerspectiveCamera)
    // (looked up anew: others listen on the prototype, and come and go)
    ;(this.hooks.before ?? (Object.getPrototypeOf(scene) as THREE.Scene).onBeforeRender).apply(scene, args)
  }

  private readonly after: Hook = (...args) => {
    const scene = args[1]
    ;(this.hooks.after ?? (Object.getPrototypeOf(scene) as THREE.Scene).onAfterRender).apply(scene, args)
    this.giveBack()
  }

  private wear(c: THREE.PerspectiveCamera): void {
    this.giveBack() // (a draw that threw never told us it was over)
    const { saved, shown, glide } = this
    this.aspect = c.aspect
    if (!this.begun) {
      this.begun = true
      this.read(c, glide.at)
      this.aim()
      if (this.place.calm) glide.jump(this.goal)
      this.room = Math.exp(glide.at.far)
      this.reach(glide.at, 0)
    }
    let far = Math.min(this.room, Math.exp(glide.at.far))
    if (this.leaving >= 0) {
      this.read(c, this.home)
      const k = smooth(this.leaving / VIEW.back)
      between(glide.at, this.home, k, shown)
      far = THREE.MathUtils.lerp(far, Math.exp(this.home.far), k)
    } else Object.assign(shown, glide.at)

    saved.position.copy(c.position)
    saved.quaternion.copy(c.quaternion)
    saved.fov = c.fov
    saved.view = c.view && { ...c.view }
    this.borrowed = c
    const flat = Math.cos(shown.pitch) * far
    const ground = this.hero.root.matrixWorld.elements[13]
    c.position.set(shown.x + Math.sin(shown.yaw) * flat, Math.max(ground + VIEW.floor, shown.y + Math.sin(shown.pitch) * far), shown.z + Math.cos(shown.yaw) * flat)
    c.lookAt(shown.x, shown.y, shown.z)
    c.fov = THREE.MathUtils.radToDeg(lensFor(Math.exp(shown.tall), far))
    // (a page of 1000 stands for any: only the shares count)
    c.view = { enabled: true, fullWidth: 1000, fullHeight: 1000, offsetX: shown.ox * 1000, offsetY: shown.oy * 1000, width: 1000, height: 1000 }
    c.updateProjectionMatrix()
    c.updateMatrixWorld()

    const rim = this.rim
    if (rim) {
      saved.rim.copy(rim)
      rim.set(...STUDIO.color, Math.max(rim.w, STUDIO.rim * this.light))
    }
    saved.color.copy(RIM.color.value)
    saved.fill = RIM.viewFill.value
    RIM.color.value.lerp(FILL, this.light)
    RIM.viewFill.value = THREE.MathUtils.lerp(saved.fill, Math.max(saved.fill, STUDIO.fill), this.light)
  }

  private get rim(): THREE.Vector4 | null {
    return (this.hero.captain.root.userData.rimU as { value: THREE.Vector4 } | undefined)?.value ?? null
  }

  private giveBack(): void {
    const { borrowed: c, saved } = this
    if (!c) return
    this.borrowed = null
    c.position.copy(saved.position)
    c.quaternion.copy(saved.quaternion)
    c.fov = saved.fov
    c.view = saved.view
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    this.rim?.copy(saved.rim)
    RIM.color.value.copy(saved.color)
    RIM.viewFill.value = saved.fill
  }
}

const FILL = new THREE.Color(...STUDIO.fillColor)
