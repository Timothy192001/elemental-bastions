// With a wall at their back in a base siege, the hero and the fight stay in the picture: the camera steps into the wall
// instead of up over the hero's head, and the wall is left out while it is there. No button, nothing on the page. README.md.
//
// The last thing the game does as it places its camera is to tell the sound where the ear is (`AudioBus.setListener`): that is
// where this comes in, as the action camera does. The game never sees the shift, so nothing adds up.
import * as THREE from 'three'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { AudioBus } from '../../game/audio.ts'
import { CAMERA, lookStep, stepReach } from '../../game/camera.ts'
import { Input } from '../../game/input.ts'
import { centreAim, portraitShare } from '../../game/portrait-cam.ts'
import { SEE } from '../../game/see-through.ts'
import type { Circle } from '../../game/sim.ts'
import { heightAt } from '../../game/terrain.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import { WINCH } from '../ov83-gatehouse-portcullis/rules.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { clear, cutInto, show } from './cut.ts'
import { BACK, cuts, drums, height, soft, step, tipOf, type Cut, type Step } from './rules.ts'

type Pin = (from: unknown, to?: unknown) => unknown
interface Walls { world: { stoneMat?: THREE.Material; woodMat?: THREE.Material } }
/** A filmed moment (an Ultimate, the last blow) has carried the camera this far (m) from where the game follows the hero. */
const FILMED = 1.6
/** The game's usual distance (m) until its own has been seen. */
const USUAL = 6
/** In these pictures of a siege its scene is looked through for what a wall is made of: all before the fight begins, for a
 *  shader made in it is a freeze on a phone. */
const LOOKS: ReadonlySet<number> = new Set([1, 2, 3, 10, 30])
const winch: Circle = { x: WINCH.x, z: FACE + WINCH.behind, r: WINCH.solid }

export function createBackToWall(): FeaturePlugin & { enabled: boolean; readonly now: { dist: number; own: number; tip: number } } {
  const want: Step = { dist: 0, own: 0 }
  const cx: Cut = { side: 1, at: 0, share: 0 }
  const cz: Cut = { side: 1, at: 0, share: 0 }
  const aim = new THREE.Vector3()
  const mine = new THREE.Vector3()
  const mid = new THREE.Vector3()
  const hero = new THREE.Vector3()
  const all: Circle[] = []
  const hard: Circle[] = []
  const now = { dist: 0, own: 0, tip: BACK.tip as number }
  let ctx: FeatureContext | null = null
  let siege: Stage3 | null = null
  let key = NaN
  let looks = 0
  let dt = 0
  /** the usual distance, as last seen with nothing in the way, and what is still to be tipped of a look by hand */
  let full = USUAL
  let left = 0
  let pinned = false
  let broken = false

  const reset = (): void => {
    now.dist = now.own = 0
    clear()
  }

  const solids = (s: Stage3): void => {
    if (s.solidsKey === key) return
    key = s.solidsKey
    all.length = hard.length = 0
    for (const c of s.circles()) {
      all.push(c)
      if (!soft(c, winch)) hard.push(c)
    }
  }

  /** The camera stands where the game wants it, looking along `yaw`; the hero is at (x, z). */
  const place = (x: number, z: number, yaw: number): void => {
    const s = siege
    const time = dt
    dt = 0
    const p = ctx && s && ctx.mode === 'siege' && (ctx.phase === 'play' || ctx.phase === 'ending') && !s.cutscene ? ctx.player() : null
    if (!plugin.enabled || !ctx || !s || !p || pinned || p.y > BACK.high || ctx.hook<number>('camOffset') > FILMED) return reset()
    solids(s)
    const { camera } = ctx
    const e = camera.position
    const feet = heightAt(x, z)
    const gx = e.x - x
    const gz = e.z - z
    const game = Math.sqrt(gx * gx + gz * gz)
    const upright = portraitShare(camera.aspect)
    const sin = Math.sin(yaw)
    const cos = Math.cos(yaw)
    const side = CAMERA.shoulder * BACK.side * (1 - upright)
    step(x, z, x - sin * full + cos * side, z - cos * full - sin * side, game, all, hard, s.match.walls.openings, want)
    if (want.own === 0) {
      if (game > BACK.room && p.y < 0.05) {
        full = Math.max(5.5, Math.min(12, game))
        now.tip = tipOf(e.y - feet, game)
        left = 0
      }
    } else {
      const tip = lookStep(left, time)
      left -= tip
      now.tip = Math.max(BACK.tipLeast, Math.min(BACK.tipMost, now.tip + tip))
    }
    // from where the game has it: out at the game's own pace, and in more gently than it does (the wall is not in the picture)
    const to = want.own > 0 ? want.dist : game
    const was = Math.max(now.dist, game)
    now.dist = time <= 0 ? to : to > was ? stepReach(was, to, time) : to + (was - to) * Math.exp(-BACK.in * time)
    const more = now.dist - game
    if (more < 0.02) {
      now.dist = game
      now.own = 0
      clear()
      return
    }
    const k = Math.min(1, more / 0.9)
    now.own = k * k * (3 - 2 * k)
    const slant = Math.sqrt(full * full + side * side)
    const ux = (-sin * full + cos * side) / slant
    const uz = (-cos * full - sin * side) / slant
    const y = feet + p.y * 0.5
    // from the game's own aim over to ours, as far as we have carried the eye from where the game had it
    camera.getWorldDirection(aim)
    mid.set(x + ux * now.dist, y + height(now.dist, now.tip), z + uz * now.dist)
    mine.set(x + sin * BACK.ahead, y + BACK.aim, z + cos * BACK.ahead)
    if (upright > 0) {
      hero.set(x, feet + p.y + 1, z)
      centreAim(mid, mine, hero, camera.fov, upright)
    }
    mine.sub(mid).normalize()
    e.x += (mid.x - e.x) * now.own
    e.y += (mid.y - e.y) * now.own
    e.z += (mid.z - e.z) * now.own
    aim.lerp(mine, now.own).add(e)
    camera.lookAt(aim)
    SEE.a.value.copy(e)
    cuts(x, z, e.x, e.z, cx, cz)
    show(cx, cz)
  }

  const plugin = {
    id: 'siege-back-to-wall',
    label: 'The fight stays in sight with a wall at your back',
    enabled: true,
    /** For checks. */
    now,

    mount(c: FeatureContext) {
      ctx = c
      broken = pinned = false
      const offs = [
        around(AudioBus.prototype, 'setListener', (hear, on) => function (this: AudioBus, x, y, z, yaw) {
          hear.call(this, x, y, z, yaw)
          if (!on() || broken) return
          try {
            place(x, z, yaw)
          } catch (e) {
            // (this runs inside the game's own frame: the usual camera is better than no picture)
            broken = true
            reset()
            console.error('siege-back-to-wall: the usual camera from here on.', e)
          }
        }),
        around(Input.prototype, 'takeLook', (take, on) => function (this: Input) {
          const look = take.call(this)
          if (on() && siege) left -= look.dy * 0.0022
          return look
        }),
        around(Stage3.prototype, 'circles', (circles, on) => function (this: Stage3) {
          const out = circles.call(this)
          if (on() && plugin.enabled) drums(out)
          return out
        }),
        around(Stage3.prototype, 'draw', (draw, on) => function (this: Stage3, ...a) {
          if (on()) {
            if (siege !== this) {
              siege = this
              key = NaN
              looks = 0
              full = USUAL
              left = 0
              now.tip = BACK.tip
              reset()
            }
            looks++
            if (LOOKS.has(looks) && (c.phase !== 'play' || this.cutscene)) {
              const { stoneMat, woodMat } = (this as unknown as Walls).world
              cutInto(c.scene, stoneMat, woodMat)
            }
          }
          draw.apply(this, a)
        }),
      ]
      // photo mode, a victory's closing picture: whoever has pinned the camera has all of it
      const hooks = (globalThis as unknown as { __bastions?: { pinCamera?: Pin } }).__bastions
      const pin = hooks?.pinCamera
      const pinning: Pin = function (this: unknown, from, to) {
        pinned = !!from && !!to
        return pin?.call(this, from, to)
      }
      if (hooks && pin) hooks.pinCamera = pinning
      return () => {
        for (const off of offs) off()
        if (hooks && hooks.pinCamera === pinning) hooks.pinCamera = pin
        reset()
        ctx = siege = null
      }
    },

    update(c: FeatureContext, seconds: number) {
      dt = c.paused ? 0 : seconds
    },

    onModeChange(_c: FeatureContext, mode: string) {
      if (mode === 'siege') return
      siege = null
      all.length = hard.length = 0
      reset()
    },
  }
  return plugin
}

export default createBackToWall()
