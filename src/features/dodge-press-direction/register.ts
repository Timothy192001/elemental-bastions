import { Input } from '../../game/input.ts'
import { moveVector } from '../../game/stick.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeaturePlugin } from '../types.ts'

// A thumb can leave the stick after pressing Dodge but before the next
// sample. Below this much movement the normal dodge goes to the right.
const DEAD = 0.2

const plugin: FeaturePlugin = {
  id: 'dodge-press-direction',
  label: 'Keep the dodge direction when the stick or keys lift between steps',

  mount(ctx) {
    let source: Input | null = null
    let current: MoveRunner['input'] | null = null
    let unwatch: (() => void) | undefined
    let x = 0
    let z = 0
    let ready = false
    let active = true

    // Read the same live controls as Input.sample without polling the pad
    // again or consuming any presses. This runs only on a Dodge press.
    function remember() {
      ready = false
      if (!source || source.script || current?.device() === 'pad' || ctx.phase !== 'play' || ctx.paused) return
      const keys = source['keys']
      const stick = source['stickVec']
      const [sx, sy] = moveVector(stick.x, stick.y)
      let forward = -sy
      let right = sx
      if (keys.has('KeyW') || keys.has('ArrowUp')) forward++
      if (keys.has('KeyS') || keys.has('ArrowDown')) forward--
      if (keys.has('KeyD') || keys.has('ArrowRight')) right++
      if (keys.has('KeyA') || keys.has('ArrowLeft')) right--
      if (forward * forward + right * right < DEAD * DEAD) return

      const yaw = ctx.hook<number>('camYaw')
      const sin = Math.sin(yaw)
      const cos = Math.cos(yaw)
      x = sin * forward - cos * right
      z = cos * forward + sin * right
      ready = true
    }

    const stopSample = swap(Input.prototype, 'sample', sample => function (this: Input) {
      if (active) source = this
      sample.call(this)
    })

    // Take the game's choice after it resolves competing presses, stale
    // input and escape moves. Only the press vector may change. Walking,
    // sprinting and any new direction still use the current sample.
    const proto = MoveRunner.prototype as unknown as { wishPlayer: MoveRunner['wishPlayer'] }
    const stopWish = swap(proto, 'wishPlayer', wish => function (this: MoveRunner, w, state, body, stick, live, dt) {
      wish.call(this, w, state, body, stick, live, dt)
      if (!active) return
      if (current !== this.input) {
        unwatch?.()
        ready = false
        current = this.input
        unwatch = swap(current, 'push', push => function (this: MoveRunner['input'], id) {
          if (active && current === this && id === 'dodge') remember()
          push.call(this, id)
        })
      }
      if (!ready) return
      ready = false
      if (live && body.live && !source?.script && w.press === 'dodge' && w.pressX * w.pressX + w.pressZ * w.pressZ < DEAD * DEAD) {
        w.pressX = x
        w.pressZ = z
      }
    })

    return () => {
      active = false
      unwatch?.()
      stopWish()
      stopSample()
      source = current = null
    }
  },
}

export default plugin
