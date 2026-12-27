// The over-the-shoulder camera of every match, with more of a film's eye: the view opens up at a sprint, swings out and banks
// a little in a strafe, and settles on the hero as a move is held or thrown. No button, nothing on the page. See README.md.
//
// A plugin's `update` runs before the game places its camera. The last thing the game does there is tell the sound where the
// ear is (`AudioBus.setListener`): that is where the shift goes on, so what is drawn, culled and marked in this frame all sees
// the same picture. The lean waits for the end of the frame (`GameFeel.apply`, where the shake goes on), for the Duel's
// footwork camera aims anew in between. The game puts its camera back every frame, so nothing adds up.
import * as THREE from 'three'
import { AudioBus } from '../../game/audio.ts'
import { GameFeel } from '../../game/feel.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { portraitShare } from '../../game/portrait-cam.ts'
import { SEE } from '../../game/see-through.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ActionFrame, newFrame } from './rules.ts'

/** Buttons of the same strip that throw nothing: the feet have those. */
const NO_CAST: ReadonlySet<string> = new Set(['dodge', 'break-free', 'stone-ride'])
const UP = new THREE.Vector3(0, 1, 0)

type Pin = (from: unknown, to?: unknown) => unknown

export function createActionCamera(): FeaturePlugin & { readonly frame: ActionFrame; enabled: boolean } {
  const frame = new ActionFrame()
  const now = newFrame()
  let ctx: FeatureContext | null = null
  let calm = false
  let pinned = false
  let broken = false
  /** this frame's camera has the shift on it and waits for its lean */
  let leans = false
  /** the view the game had asked for, and what we made of it: it only sets its own again when the two are apart */
  let own = 0
  let made = -1

  const widen = (camera: THREE.PerspectiveCamera, by: number): void => {
    if (camera.fov !== made) own = camera.fov
    made = own + by
    if (camera.fov === made) return
    camera.fov = made
    camera.updateProjectionMatrix()
  }

  /** The game's picture again, as when a match is left in the middle of a sprint. */
  const letGo = (): void => {
    if (ctx && made >= 0 && ctx.camera.fov === made && made !== own) widen(ctx.camera, 0)
    made = -1
    leans = false
    frame.reset()
  }

  /** The camera stands where the game wants it, looking along `yaw`; the hero is at (x, z). */
  const place = (x: number, z: number, yaw: number): void => {
    if (!ctx || !plugin.enabled || pinned || !playing(ctx)) {
      if (made >= 0) letGo()
      return
    }
    const { camera } = ctx
    const e = camera.position
    const dx = e.x - x
    const dz = e.z - z
    now.x = x
    now.z = z
    now.yaw = yaw
    now.dist = Math.sqrt(dx * dx + dz * dz)
    now.fov = camera.fov === made ? own : camera.fov
    now.aspect = camera.aspect
    now.near = camera.near
    now.upright = portraitShare(camera.aspect)
    now.charge = chargeNow.match.on ? chargeNow.match.level : -1
    now.off = ctx.hook<number>('camOffset')
    frame.step(now)
    // (a second look in the same frame, as a test hook takes, moves nothing on)
    now.dt = 0
    widen(camera, frame.fov)
    e.x += frame.eyeX
    e.z += frame.eyeZ
    if (frame.turn !== 0) camera.rotateOnWorldAxis(UP, frame.turn)
    SEE.a.value.copy(e)
    leans = true
  }

  /** (These run inside the game's own frame: the usual camera is better than no picture.) */
  const fail = (e: unknown): void => {
    broken = true
    letGo()
    console.error('The action camera is switched off:', e)
  }

  const plugin = {
    id: 'claude-ref-action-camera',
    label: 'Action camera',
    enabled: true,
    /** For checks. */
    frame,

    mount(c: FeatureContext) {
      ctx = c
      broken = pinned = false
      calm = getSettings().reduceMotion
      const offs = [
        onSettingsChange((s) => void (calm = s.reduceMotion)),
        around(AudioBus.prototype, 'setListener', (hear, on) => function (this: AudioBus, x, y, z, yaw) {
          hear.call(this, x, y, z, yaw)
          if (!on() || broken) return
          try {
            place(x, z, yaw)
          } catch (e) {
            fail(e)
          }
        }),
        around(GameFeel.prototype, 'apply', (shake, on) => function (this: GameFeel, dt) {
          if (leans && on() && ctx && frame.roll !== 0) ctx.camera.rotateZ(frame.roll)
          leans = false
          shake.call(this, dt)
        }),
        around(MoveRunner.prototype, 'drive', (drive, on) => function (this: MoveRunner, who, stick, live, dt) {
          const out = drive.call(this, who, stick, live, dt)
          // (only the player has a stick)
          if (stick && out.started && on() && !NO_CAST.has(out.started)) frame.cast()
          return out
        }),
      ]
      // photo mode, a victory's closing picture: whoever has pinned the camera has all of it
      const hooks = (globalThis as unknown as { __bastions?: { pinCamera?: Pin } }).__bastions
      const pin = hooks?.pinCamera
      const mine: Pin = function (this: unknown, from, to) {
        pinned = !!from && !!to
        return pin?.call(this, from, to)
      }
      if (hooks && pin) hooks.pinCamera = mine
      return () => {
        for (const off of offs) off()
        if (hooks && hooks.pinCamera === mine) hooks.pinCamera = pin
        letGo()
        ctx = null
      }
    },

    update(c: FeatureContext, dt: number) {
      if (!playing(c)) {
        if (made >= 0) letGo()
        now.dt = 0
        return
      }
      const p = c.player()
      now.dt = c.paused ? 0 : dt
      now.y = p?.y ?? 0
      now.live = !calm && c.phase === 'play' && !!p && p.hp > 0
    },

    onModeChange: letGo,
  }
  return plugin
}

const playing = (c: FeatureContext): boolean => (c.phase === 'play' || c.phase === 'ending') && c.mode !== 'city' && c.mode !== 'base' && c.mode !== 'visit'

export default createActionCamera()
