// A sprint without the jolt at every landing and push-off: the player's drawn body only, at home and in every match.
// No button, nothing on the page, nothing drawn, no sound. See README.md.
import type { Object3D } from 'three'
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import type { MotionDrive } from '../../game/motion-drive.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { ramp } from '../../game/motion-math.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { BOUNCE, Range, rise } from './bounce.ts'
import { Leg } from './stand.ts'

type Stride = FullGraph & { readonly phase: number; readonly duty: number }

/** Another fighter never stands this near to the player's middle (m). */
const NEAR = 0.06

const free = (s: CaptainState): boolean =>
  s.alive && s.grounded && !s.flying && !s.dodging && !s.sliding && !s.crouching && !s.charging && !s.blocking &&
  !s.stunned && !s.staggered && s.downT < 0 && s.dashT < 0

let forget: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'sprint-smooth-bounce',
  label: 'Even rise and fall in a sprint',
  onModeChange() { forget?.() },
  mount(ctx) {
    const range = new Range()
    const legs: Leg[] = []
    let hero: MotionDrive | null = null
    let pelvis: Object3D | undefined
    let live = true
    // (fields of one object: numbers kept in the closure itself are boxed anew at every write on Node 22)
    const now = { weight: 0, shift: 0 }

    const clear = (): void => {
      hero = null
      pelvis = undefined
      legs.length = 0
      now.weight = now.shift = 0
      range.reset()
    }
    forget = clear

    function bind(drive: MotionDrive): void {
      clear()
      hero = drive
      const { root } = drive.body
      const bone = (n: string): Object3D | undefined => root.getObjectByName(n)
      pelvis = bone('pelvis')
      for (const s of ['l', 'r']) {
        const [thigh, calf, foot, ball] = [bone(`thigh_${s}`), bone(`calf_${s}`), bone(`foot_${s}`), bone(`ball_${s}`)]
        if (thigh && calf && foot && ball && calf.parent === thigh && foot.parent === calf) legs.push(new Leg(thigh, calf, foot, ball))
      }
    }

    function settle(drive: MotionDrive, dt: number, s: CaptainState): void {
      const { body, place } = drive
      const { root, rest } = body
      const holder = root.parent
      if (!pelvis || legs.length !== 2 || !holder) return
      const graph = body.graph as Stride
      const ok = dt <= 0.1 && free(s)
      if (!ok) {
        now.weight = now.shift = 0
        range.reset()
        return
      }
      const { vx, vz, yaw } = place
      const speed = Math.sqrt(vx * vx + vz * vz)
      const { phase, duty } = graph
      let aim = 0
      if (graph.state === 'loco' && !drive.casting && speed > 3.95 && duty > 0.05 && duty < 0.4 && phase >= 0 && phase < 1) {
        const floor = holder.matrixWorld.elements[13]
        const height = pelvis.matrixWorld.elements[13] - floor
        range.see(phase, height)
        const steep = Math.max(Math.abs(graph.legs.feet[0].gy), Math.abs(graph.legs.feet[1].gy)) / rest.leg
        const ahead = (vx * Math.sin(yaw) + vz * Math.cos(yaw)) / speed
        const tall = range.top - range.low
        if (range.ready && tall > BOUNCE.least) {
          now.weight = Math.min(1, now.weight + dt / BOUNCE.join)
          aim = (range.low + tall * rise(phase, duty) - height) * ramp(now.weight, 0, 1) *
            ramp(speed, 3.95, 5.1) * ramp(ahead, 0.8, 0.98) * ramp(steep, 0.12, 0.025)
        } else now.weight = 0
        now.shift = aim
      } else {
        // out of the sprint: what is left of it goes in a few frames
        range.reset()
        now.weight = 0
        now.shift *= Math.exp(-dt / BOUNCE.leave)
      }
      let by = now.shift
      if (Math.abs(by) < 5e-4) return
      // Past its time on the ground a boot that is still held may peel off it, straight up: the leg has no more to give.
      const over = now.weight > 0 && phase % 0.5 > duty
      for (let i = 0; i < 2; i++) {
        const leg = legs[i]
        leg.read()
        if (graph.legs.stands(i as 0 | 1)) {
          if (!over) by = Math.min(by, leg.room())
        }
        // a boot that has just left the ground is not pushed back into it
        else if (by < 0) by = Math.max(by, Math.min(0, holder.matrixWorld.elements[13] + rest.ball - leg.ball.matrixWorld.elements[13]))
      }
      now.shift = by
      root.position.y += by / (holder.matrixWorld.elements[5] || 1)
      for (let i = 0; i < 2; i++) if (graph.legs.stands(i as 0 | 1)) legs[i].stand(by, over ? Math.max(0, by - legs[i].room()) : 0)
      root.updateMatrixWorld(true)
    }

    // Last of all: the airborne layer and the sprint's knees have had their say, and the soles are on the ground.
    const boots = CaptainAnimator.prototype
    const { groundBoots } = boots
    const grounded: CaptainAnimator['groundBoots'] = function (this: CaptainAnimator, dt, s) {
      groundBoots.call(this, dt, s)
      if (!live || !(dt > 0) || !this.motion) return
      try {
        if (this.motion !== hero) {
          if (s.speed < 3.9 || !player(ctx, this.motion, hero)) return
          bind(this.motion)
        }
        settle(this.motion, dt, s)
      } catch (e) {
        live = false
        console.error('sprint-smooth-bounce is switched off', e)
      }
    }
    boots.groundBoots = grounded
    return () => {
      live = false
      clear()
      if (forget === clear) forget = undefined
      if (boots.groundBoots === grounded) boots.groundBoots = groundBoots
    }
  },
}

/** Is this the player's own body? At home it goes by its name; in a match it is the one that stands where they do. */
function player(ctx: FeatureContext, drive: MotionDrive, known: MotionDrive | null): boolean {
  const holder = drive.body.root.parent
  const { mode } = ctx
  if (!holder?.parent || mode === 'menu' || mode === 'visit' || mode === 'base') return false
  if (mode === 'city') return holder.name.startsWith('base-hero-')
  const owner = known?.body.root.parent?.parent
  if (owner && (owner === ctx.scene || owner.parent === ctx.scene)) return false
  if (holder.parent !== ctx.scene && holder.parent.children[1]?.name !== 'ring') return false
  const at = ctx.player()
  const e = holder.matrixWorld.elements
  return !!at && Math.abs(e[12] - at.x) < NEAR && Math.abs(e[14] - at.z) < NEAR
}

export default plugin
