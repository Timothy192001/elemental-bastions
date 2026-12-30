// With a boulder at their back in a base siege, the hero and the fight stay in the picture: the camera keeps its distance
// instead of going up over the hero's head, and the boulder is left out while it is in between. No button, nothing on the
// page. README.md.
//
// The last thing the game does as it places its camera is to tell the sound where the ear is (`AudioBus.setListener`): that is
// where this comes in, as the action camera does. The game never sees the shift, so nothing adds up.
import * as THREE from 'three'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { AudioBus } from '../../game/audio.ts'
import { CAMERA } from '../../game/camera.ts'
import { Input } from '../../game/input.ts'
import { centreAim, portraitShare } from '../../game/portrait-cam.ts'
import { SEE } from '../../game/see-through.ts'
import type { Circle } from '../../game/sim.ts'
import { heightAt } from '../../game/terrain.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { LINE, cutInto } from './cut.ts'
import { ROCK, height, isRock, lift, newEye, step, type Eye } from './rules.ts'

type Pin = (from: unknown, to?: unknown) => unknown

export function createBackToRock(): FeaturePlugin & { enabled: boolean; readonly eye: Eye } {
  const eye = newEye()
  const aim = new THREE.Vector3()
  const mine = new THREE.Vector3()
  const mid = new THREE.Vector3()
  const hero = new THREE.Vector3()
  const all: Circle[] = []
  const hard: Circle[] = []
  let ctx: FeatureContext | null = null
  let siege: Stage3 | null = null
  /** the boulders of this siege can be left out: without that the camera had better stay before them */
  let ready = false
  let key = NaN
  let dt = 0
  let pinned = false
  let broken = false

  const reset = (): void => {
    eye.dist = eye.own = eye.gone = eye.owed = 0
    LINE.gone.value = 0
  }

  const solids = (s: Stage3): void => {
    if (s.solidsKey === key) return
    key = s.solidsKey
    all.length = hard.length = 0
    const field = s.match.ground.field.obstacles
    for (const c of s.circles()) {
      all.push(c)
      if (!isRock(c, field)) hard.push(c)
    }
  }

  /** The camera stands where the game wants it, looking along `yaw`; the hero is at (x, z). */
  const place = (x: number, z: number, yaw: number): void => {
    const s = siege
    const time = dt
    // (a second look in the same frame, as a test hook takes, moves nothing on)
    dt = 0
    const p = ctx && s && ready && ctx.mode === 'siege' && (ctx.phase === 'play' || ctx.phase === 'ending') && !s.cutscene ? ctx.player() : null
    if (!plugin.enabled || !ctx || !s || !p || pinned || ctx.hook<number>('camOffset') > ROCK.filmed) return reset()
    solids(s)
    const { camera } = ctx
    const e = camera.position
    const feet = heightAt(x, z) + lift(p.y)
    const gx = e.x - x
    const gz = e.z - z
    const upright = portraitShare(camera.aspect)
    const side = CAMERA.shoulder * (1 - upright)
    step(eye, x, z, yaw, side, Math.sqrt(gx * gx + gz * gz), e.y - feet, all, hard, time)
    LINE.gone.value = eye.gone
    if (eye.own > 0) {
      const sin = Math.sin(yaw)
      const cos = Math.cos(yaw)
      const slant = Math.sqrt(eye.full * eye.full + side * side)
      mid.set(x + ((-sin * eye.full + cos * side) / slant) * eye.dist, 0, z + ((-cos * eye.full - sin * side) / slant) * eye.dist)
      mid.y = Math.max(feet + height(eye.dist, eye.tip), heightAt(mid.x, mid.z) + CAMERA.groundClear)
      // from the game's own aim over to ours, as far as the eye has been carried from where the game had it
      camera.getWorldDirection(aim)
      mine.set(x + sin * ROCK.ahead, feet + ROCK.aim, z + cos * ROCK.ahead)
      if (upright > 0) {
        hero.set(x, feet + 1, z)
        centreAim(mid, mine, hero, camera.fov, upright)
      }
      mine.sub(mid).normalize()
      e.lerp(mid, eye.own)
      camera.lookAt(aim.lerp(mine, eye.own).add(e))
      SEE.a.value.copy(e)
    }
    LINE.at.value.set(x, z, e.x, e.z)
  }

  const plugin = {
    id: 'siege-back-to-rock',
    label: 'The fight stays in sight with a boulder at your back',
    enabled: true,
    /** For checks. */
    eye,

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
            console.error('siege-back-to-rock: the usual camera from here on.', e)
          }
        }),
        around(Input.prototype, 'takeLook', (take, on) => function (this: Input) {
          const look = take.call(this)
          // (as the game tips its own view by it)
          if (on() && eye.own > 0) eye.owed -= look.dy * 0.0022
          return look
        }),
        around(Stage3.prototype, 'draw', (draw, on) => function (this: Stage3, ...a) {
          if (on()) {
            if (siege !== this) {
              siege = this
              ready = false
              key = NaN
              Object.assign(eye, newEye())
              reset()
            }
            // (before the fight only: a shader made in it is a freeze on a phone)
            if (!ready && (c.phase !== 'play' || this.cutscene)) ready = cutInto(c.scene)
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

export default createBackToRock()
