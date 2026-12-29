import { Matrix4, Vector3 } from 'three'
import { clamp, ramp } from '../../game/motion-math.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import expressions from '../hero-facial-expressions/register.ts'
import portrait from '../hero-portrait-closeup-cam/register.ts'
import type { HeroCloseup } from '../hero-portrait-closeup-cam/session.ts'
import type { FeaturePlugin } from '../types.ts'

// Only the inspected face. The face writer already knows the centres of
// both eyes, including on a fighter whose meshes have been joined.
function follow(face: HeroFace, view: HeroCloseup): (() => void) | undefined {
  const eyes = face['worn'].find(part => part.morphs.yaw && part.morphs.pitch)
  if (!eyes) return
  const { mesh, base, morphs, shown } = eyes
  const yaw = morphs.yaw!, pitch = morphs.pitch!
  const p = eyes.own.position
  const head = mesh.skeleton.bones.findIndex(b => b.name === 'Head')
  if (head < 0 || yaw.verts.length !== pitch.verts.length) return

  // A unit yaw moves each point by (z - centreZ, 0, centreX - x).
  // Recover the pivots from the fitted morph, in metres in bind space.
  const left = new Vector3(), right = new Vector3()
  for (let j = 0; j < yaw.verts.length; j++) {
    if (yaw.verts[j] !== pitch.verts[j]) return
    const i = yaw.verts[j] * 3
    const eye = base[i] < 0 ? right : left
    eye.x = base[i] + yaw.move[3 * j + 2]
    eye.z = base[i + 2] - yaw.move[3 * j]
  }
  if (!(left.x > 0 && right.x < 0)) return
  const height = base[pitch.verts[0] * 3 + 1] + pitch.move[2]
  const lens = new Vector3(), world = new Matrix4()
  let focus = 0, leftYaw = 0, rightYaw = 0, up = 0
  let live = true
  // Inspect borrows the camera for just the draw. Sample it there for
  // the next pose, including any shortening of the orbit near a wall.
  const own = Object.hasOwn(mesh, 'onBeforeRender')
  const before = mesh.onBeforeRender
  const read = mesh.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
    before.call(mesh, renderer, scene, camera, geometry, material, group)
    if (!live || scene !== view.scene || renderer.getRenderTarget()) return
    world.multiplyMatrices(mesh.skeleton.bones[head].matrixWorld, mesh.skeleton.boneInverses[head]).multiply(mesh.bindMatrix)
    lens.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(world.invert())
    const z = lens.z - (left.z + right.z) / 2
    const x = lens.x - (left.x + right.x) / 2
    const elevation = Math.atan2(lens.y - height, Math.sqrt(x * x + z * z))
    // Let go in profile and behind the head. Never roll a pupil to the
    // corner just to follow a camera going round to the other side.
    focus = (1 - ramp(Math.abs(Math.atan2(x, z)), 0.4, 0.85)) * (1 - ramp(Math.abs(elevation), 0.23, 0.52))
    // Keep a little of the face clock’s seeded motion during fixation.
    leftYaw = clamp(Math.atan2(lens.x - left.x, z) + shown.yaw * 0.1, -0.17, 0.17)
    rightYaw = clamp(Math.atan2(lens.x - right.x, z) + shown.yaw * 0.1, -0.17, 0.17)
    up = clamp(elevation + shown.pitch * 0.1, -0.08, 0.08)
  }

  // Save only the affected vertices. The face writer can skip a still
  // pose, so always restore its exact input before adding a new turn.
  const saved = new Float32Array(yaw.verts.length * 3)
  let applied = false, weight = 0, a = 0, b = 0, tilt = 0
  function restore(): void {
    if (!applied) return
    for (let j = 0; j < yaw.verts.length; j++) {
      p.setXYZ(yaw.verts[j], saved[j * 3], saved[j * 3 + 1], saved[j * 3 + 2])
    }
    p.needsUpdate = true
    applied = false
  }
  const pose = face.update
  const move = face.update = function (dt, state, cue, show = true) {
    restore()
    pose.call(face, dt, state, cue, show)
    if (!live || !show || face.clock.mood !== 'calm' || view.done || view.shot !== 'face') return
    const k = 1 - Math.exp(-dt / 0.058)
    weight += (focus - weight) * k
    a += (leftYaw * focus - a) * k
    b += (rightYaw * focus - b) * k
    tilt += (up * focus - tilt) * k
    if (weight < 0.001) return
    const lift = tilt - shown.pitch * weight
    for (let j = 0; j < yaw.verts.length; j++) {
      const i = yaw.verts[j] * 3, h = j * 3
      const turn = (base[i] < 0 ? b : a) - shown.yaw * weight
      saved[h] = p.array[i]
      saved[h + 1] = p.array[i + 1]
      saved[h + 2] = p.array[i + 2]
      p.array[i] += yaw.move[h] * turn
      p.array[i + 1] += pitch.move[h + 1] * lift
      p.array[i + 2] += yaw.move[h + 2] * turn + pitch.move[h + 2] * lift
    }
    applied = true
    p.needsUpdate = true
  }
  return () => {
    live = false
    restore()
    if (face.update === move) face.update = pose
    if (mesh.onBeforeRender !== read) return
    if (own) mesh.onBeforeRender = before
    else Reflect.deleteProperty(mesh, 'onBeforeRender')
  }
}

let active: HeroCloseup | null = null
let release: (() => void) | undefined
let quiet = false

function clear(): void {
  release?.()
  release = undefined
  active = null
}

const plugin: FeaturePlugin = {
  id: 'portrait-eye-contact',
  label: 'Eye contact in Inspect Hero',
  modes: ['city'],
  mount() {
    quiet = getSettings().reduceMotion
    const off = onSettingsChange(s => { quiet = s.reduceMotion })
    return () => { off(); clear() }
  },
  update(ctx) {
    const view = portrait.session
    if (active && (active !== view || quiet || view?.shot !== 'face' || ctx.mode !== 'city')) clear()
    if (!view || active || quiet || view.shot !== 'face' || ctx.mode !== 'city') return
    const face = expressions.faces.find(f => f.root === view.hero.captain.root)
    if (!face) return
    active = view
    release = follow(face, view)
  },
}

export default plugin
