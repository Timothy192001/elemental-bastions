import * as THREE from 'three'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Momentum } from './camera.ts'
import { Puffs, Ribbon } from './effects.ts'

// Borrow only this scene's draw. Resolve inherited callbacks at draw time
// because city features can start and stop listening during a visit.
function listen(scene: THREE.Scene, draw: (c: THREE.Camera) => void, finish: () => void) {
  const before = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
  const after = Object.hasOwn(scene, 'onAfterRender') ? scene.onAfterRender : null
  let live = true
  const start: THREE.Scene['onBeforeRender'] = (r, s, c, g, m, group) => {
    const parent = before ?? THREE.Scene.prototype.onBeforeRender
    parent.call(scene, r, s, c, g, m, group)
    if (live) draw(c)
  }
  const end: THREE.Scene['onAfterRender'] = (r, s, c, g, m, group) => {
    if (live) finish()
    const parent = after ?? THREE.Scene.prototype.onAfterRender
    parent.call(scene, r, s, c, g, m, group)
  }
  scene.onBeforeRender = start
  scene.onAfterRender = end
  return () => {
    live = false
    if (scene.onBeforeRender === start) {
      if (before) scene.onBeforeRender = before
      else delete (scene as Partial<THREE.Scene>).onBeforeRender
    }
    if (scene.onAfterRender === end) {
      if (after) scene.onAfterRender = after
      else delete (scene as Partial<THREE.Scene>).onAfterRender
    }
  }
}

function mount(ctx: FeatureContext) {
  const ribbon = new Ribbon(), dust = new Puffs(), lens = new Momentum()
  const group = new THREE.Group()
  group.add(ribbon.mesh, dust.mesh)
  group.visible = false
  // The field compiles hidden meshes immediately after mounting features.
  ctx.scene.add(group)
  let home = false
  let figure: THREE.Object3D | null = null
  let drive: MotionDrive | null = null
  let pelvis: THREE.Object3D | undefined
  let stop: (() => void) | undefined
  let seconds = 0
  let calm = getSettings().reduceMotion
  const unwatch = onSettingsChange(s => {
    calm = s.reduceMotion
    if (calm) lens.reset()
  })

  function clear() {
    lens.reset()
    dust.reset()
    ribbon.sash.reset()
    group.visible = false
    seconds = 0
  }

  function leave() {
    clear()
    stop?.()
    stop = undefined
    group.removeFromParent()
    figure = drive = null
    pelvis = undefined
  }

  // After all pose layers and the field's own camera placement. Multiple
  // render passes can share one pose without advancing the cloth again.
  function draw(camera: THREE.Camera) {
    if (!drive || !pelvis || !(camera instanceof THREE.PerspectiveCamera) || (!home && camera !== ctx.camera)) return
    if (!figure?.visible || figure.parent !== group.parent || !drive.body.root.visible || (!home && ctx.phase !== 'play')) {
      clear()
      return
    }
    if (seconds > 0) {
      const p = drive.place
      ribbon.step(seconds, pelvis, p.yaw, p.vx, p.vz)
      dust.step(seconds)
      group.visible = true
      seconds = 0
    }
    if (!calm && !pinned && !ctx.paused) lens.apply(camera, home)
  }

  function claim(candidate: MotionDrive): boolean {
    const holder = candidate.body.root.parent
    if (!holder) return false
    const base = ctx.mode === 'city' || ctx.mode === 'visit'
    const root = base ? holder : holder.parent
    if (!root || !(root.parent instanceof THREE.Scene)) return false
    if (base) {
      if (!root.name.startsWith('base-hero-')) return false
    } else {
      if (ctx.phase !== 'play' || root.parent !== ctx.scene || root.children[1]?.name !== 'ring') return false
      // Only at acquisition. Other captains can also wear a ring.
      const me = ctx.player()
      if (!me || Math.abs(root.position.x - me.x) > 0.02 || Math.abs(root.position.z - me.z) > 0.02) return false
    }
    const waist = candidate.body.root.getObjectByName('pelvis')
    if (!waist) return false
    home = base
    figure = root
    drive = candidate
    pelvis = waist
    ribbon.dress(candidate.element)
    if (group.parent !== root.parent) root.parent.add(group)
    stop = listen(root.parent, draw, () => lens.restore())
    return true
  }

  const proto = MotionDrive.prototype
  const update = proto.update
  let live = true
  const observe: MotionDrive['update'] = function (this: MotionDrive, dt, s) {
    update.call(this, dt, s)
    if (!live || dt <= 0 || ctx.paused) return
    if (drive ? drive !== this : !claim(this)) return
    if (!s.alive || (!home && ctx.phase !== 'play')) return clear()

    // The city walker has no sprint flag on the drive. Its jog tops out
    // at 3.9 m/s. A match also requires the player's sprint wish.
    const p = this.place
    const graph = this.body.graph as FullGraph
    const sprint = s.grounded && !s.stunned && !s.dodging && !s.sliding && !s.flying && s.dashT < 0 &&
      (home || p.sprint) && s.speed > 4.2 && p.vx * p.vx + p.vz * p.vz > 4.2 * 4.2
    seconds = Math.min(0.1, seconds + dt)
    if (!calm) lens.step(dt, sprint)

    // Read each lock transition at simulation rate. The captain state is
    // shared by all fighters, so consume its ground sampler immediately.
    const legs = graph.legs
    const holder = this.body.root.parent
    if (!holder || !legs) return
    const world = holder.matrixWorld.elements
    for (let i = 0; i < 2; i++) {
      const down = legs.stands(i as 0 | 1)
      if (!dust.landed(i, down) || !sprint || graph.state !== 'loco') continue
      const at = i * 3
      const foot = dust.origin
      foot.x = world[12] + legs.balls[at] * world[0] + legs.balls[at + 2] * world[8]
      foot.z = world[14] + legs.balls[at] * world[2] + legs.balls[at + 2] * world[10]
      foot.y = s.groundAt ? s.groundAt(foot.x, foot.z) : s.baseY
      dust.emit(p.vx, p.vz)
    }
  }
  proto.update = observe

  type Pin = (from: unknown, to?: unknown) => unknown
  const hooks = (globalThis as { __bastions?: { pinCamera?: Pin } }).__bastions
  const pin = hooks?.pinCamera
  let pinned = false
  const mark: Pin = function (this: unknown, from, to) {
    pinned = !!from && !!to
    return pin?.call(this, from, to)
  }
  if (hooks && pin) hooks.pinCamera = mark

  return {
    change() {
      if (figure) leave()
    },
    check() {
      if (!figure) return
      const holder = drive?.body.root.parent
      if (figure.parent !== group.parent || (home ? holder : holder?.parent) !== figure) leave()
      else if (!home && ctx.phase !== 'play' && group.visible) clear()
    },
    dispose() {
      live = false
      leave()
      unwatch()
      if (hooks && hooks.pinCamera === mark) hooks.pinCamera = pin
      if (proto.update === observe) proto.update = update
      ribbon.mesh.geometry.dispose()
      ribbon.mesh.material.dispose()
      dust.mesh.geometry.dispose()
      dust.mesh.material.dispose()
      dust.mesh.dispose()
    },
  }
}

let active: ReturnType<typeof mount> | undefined
const plugin: FeaturePlugin = {
  id: 'astra-ref-ribbon-speed',
  label: 'Sash, sprint dust and camera momentum',
  mount(ctx) {
    const instance = active = mount(ctx)
    return () => {
      instance.dispose()
      if (active === instance) active = undefined
    }
  },
  update() { active?.check() },
  onModeChange() { active?.change() },
}
export default plugin
