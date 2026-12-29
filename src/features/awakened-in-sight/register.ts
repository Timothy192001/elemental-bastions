// Awakened in sight: while a fighter is awakened, the game stood them in a glowing bell. Stone's hero could not be seen in it at
// all. Here the element itself goes round the body (running water, broken rock, wind, fire behind the back), and the fighter is
// seen. Looks only; no button, no light. See README.md.
import type * as THREE from 'three'
import { AwakenRunner } from '../../game/awaken-run.ts'
import type { ElementId } from '../../game/elements.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeaturePlugin } from '../types.ts'
import { Looks, type Body } from './looks.ts'
import { BODIES, LOOK, dice } from './rules.ts'

/** What is read of the game's own four places for an awakened body (awaken-run.ts, private there; the test holds it to them). */
interface Slot {
  id: number
  el: ElementId
  shell: THREE.Object3D
  glyph: THREE.Object3D
  shellU: { uTime: { value: number }; uLevel: { value: number } }
}
interface Inside {
  slots: Slot[]
  fxs: { fx: { flame(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void; spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, ground: number): void } }
  particle(el: ElementId, c: { id: number; x: number; z: number }, feet: number, t: number): void
}

class Followed implements Body {
  id = -1
  el: ElementId = 'fire'
  x = 0
  y = 0
  ground = 0
  z = 0
  t = 0
  level = 0
  vx = 0
  vz = 0
  near = 1
  readonly tilt: THREE.Quaternion
  constructor(tilt: THREE.Quaternion) { this.tilt = tilt }

  read(s: Slot, dt: number): void {
    const { x, y, z } = s.shell.position
    if (s.id !== this.id) {
      this.id = s.id
      this.vx = this.vz = 0
    } else if (dt > 0) {
      const k = Math.min(1, dt * LOOK.lean.settle)
      const vx = (x - this.x) / dt
      const vz = (z - this.z) / dt
      // (put somewhere else at once, a body has no speed)
      if (vx * vx + vz * vz < 900) {
        this.vx += (vx - this.vx) * k
        this.vz += (vz - this.vz) * k
      }
    }
    this.el = s.el
    this.x = x
    this.y = y
    this.z = z
    this.ground = s.glyph.position.y - 0.07
    this.near = Math.max(0, 1 - (y - this.ground) / 3)
    this.t = s.shellU.uTime.value
    this.level = s.shellU.uLevel.value
  }
}

export function createAwakenedInSight(): FeaturePlugin {
  return {
    id: 'awakened-in-sight',
    label: 'Awakened fighters stay in sight',
    mount(ctx) {
      const looks = new Looks(ctx.scene)
      looks.calm = getSettings().reduceMotion
      const settings = onSettingsChange((s) => { looks.calm = s.reduceMotion })
      const bodies: Followed[] = []
      const update = swap(AwakenRunner.prototype, 'update', (own) => function (this: AwakenRunner, dt, list) {
        const { slots } = this as unknown as Inside
        own.call(this, dt, list)
        looks.begin(dt)
        for (let i = 0; i < slots.length && i < BODIES; i++) {
          const s = slots[i]
          const b = (bodies[i] ??= new Followed(s.glyph.quaternion))
          if (s.id < 0) {
            b.id = -1
            continue
          }
          b.read(s, dt)
          s.shell.visible = s.glyph.visible = false
          looks.body(b, (s.id * 0.618) % 1)
        }
        looks.end()
      })
      // what comes loose of Flame's body does so behind it, seen from the camera: before it, a few of them hid the fighter whole
      const rnd = dice(41)
      const loose = swap(AwakenRunner.prototype as unknown as Inside, 'particle', (own) => function (this: Inside, el, c, feet, t) {
        if (el !== 'fire') return own.call(this, el, c, feet, t)
        const { x, z } = ctx.camera.position
        const a = Math.atan2(c.z - z, c.x - x) + (rnd() - 0.5) * 2.4
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        const r = 0.45 + rnd() * 0.25
        const { fx } = this.fxs
        // (they go along with a running body, or it would run into them and they would be before it after all)
        let vx = 0
        let vz = 0
        for (let i = 0; i < bodies.length; i++) if (bodies[i].id === c.id) {
          vx = bodies[i].vx * LOOK.fire.along
          vz = bodies[i].vz * LOOK.fire.along
        }
        if (rnd() < 0.6) fx.flame(c.x + ca * r, feet + 0.1 + rnd() * 1.3, c.z + sa * r, vx + ca * 0.4, 1.8 + rnd() * 1.4, vz + sa * 0.4, 0.4 + rnd() * 0.25, (14 + rnd() * 12) * LOOK.fire.loose)
        else fx.spark(c.x + ca * r, feet + 0.3 + rnd() * 1.4, c.z + sa * r, vx + ca * 1.8, 2 + rnd() * 2, vz + sa * 1.8, feet)
      })
      const clear = swap(AwakenRunner.prototype, 'clear', (own) => function (this: AwakenRunner) {
        own.call(this)
        looks.begin(0)
        looks.end()
      })
      return () => {
        clear()
        loose()
        update()
        settings()
        looks.dispose()
      }
    },
  }
}

export default createAwakenedInSight()
