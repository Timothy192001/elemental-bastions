// The Duel's camera keeps up with the footwork: it makes room for spacing and for two or three foes, comes down to the
// shoulders toe to toe, trails a dash and leans in on a charged blow, on springs and never into a wall. See README.md.
//
// On a phone it also gives what stands round the two fighters a place of its own (phone-hud.ts).
//
// A plugin runs before the game places its camera. The last thing the game does there is tell the sound where the ear is
// (`AudioBus.setListener`), so that is where this comes in: after the walls and the filmed moments, before the shake.
import { AudioBus } from '../../game/audio.ts'
import { SEE } from '../../game/see-through.ts'
import { getSettings } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Fight, listen } from './fight.ts'
import { FootworkLayer, type Scene } from './layer.ts'
import { PhoneHud } from './phone-hud.ts'

type Pin = (from: unknown, to?: unknown) => unknown

export function createFootworkCamera(): FeaturePlugin & { readonly layer: FootworkLayer; readonly fight: Fight | null; enabled: boolean } {
  const layer = new FootworkLayer()
  const me = { x: 0, y: 0, z: 0 }
  let fight: Fight | null = null
  let ctx: FeatureContext | null = null
  let dt = 0
  let pinned = false
  let scene: Scene | null = null
  let hud: PhoneHud | null = null

  const place = (): void => {
    const step = dt
    // (a second look in the same frame, as a test hook takes, moves nothing on)
    dt = 0
    const p = ctx?.player()
    if (!plugin.enabled || !ctx || !fight || !scene || !p || ctx.mode !== 'duel' || (ctx.phase !== 'play' && ctx.phase !== 'ending')) return
    // photo mode, a victory's closing picture: whoever has pinned the camera has all of it
    if (pinned) return
    me.x = p.x
    me.y = p.y
    me.z = p.z
    fight.step(step)
    scene.dt = step
    scene.live = ctx.phase === 'play' && p.hp > 0
    scene.off = ctx.hook<number>('camOffset')
    scene.charge = fight.charge
    scene.threat = fight.threat
    scene.posts = fight.posts
    scene.calm = getSettings().reduceMotion
    if (layer.place(ctx.camera, scene)) SEE.a.value.copy(ctx.camera.position)
  }

  const plugin = {
    id: 'duel-footwork-camera',
    label: 'Duel footwork camera',
    enabled: true,

    mount(c: FeatureContext) {
      ctx = c
      fight = new Fight()
      hud = new PhoneHud()
      scene = { dt: 0, live: false, off: 0, me, foes: fight.foes, charge: 0, threat: -1, posts: fight.posts, calm: false, solid: fight.solid, ground: heightAt }
      let broken = false
      const unhear = listen(AudioBus.prototype, 'setListener', () => {
        if (broken) return
        try {
          place()
        } catch (e) {
          // (this runs inside the game's own frame: the usual camera is better than no picture)
          broken = true
          console.error('The footwork camera is switched off:', e)
        }
      })
      const hooks = (window as unknown as { __bastions?: { pinCamera?: Pin } }).__bastions
      const pin = hooks?.pinCamera
      const mine: Pin = function (this: unknown, from, to) {
        pinned = !!from && !!to
        return pin?.call(this, from, to)
      }
      if (hooks && pin) hooks.pinCamera = mine
      return () => {
        unhear()
        if (hooks && hooks.pinCamera === mine) hooks.pinCamera = pin
        fight?.dispose()
        hud?.dispose()
        fight = ctx = scene = hud = null
        pinned = false
        layer.reset()
      }
    },

    update(c: FeatureContext, step: number) {
      dt = c.paused ? 0 : step
      if (c.mode === 'duel') hud?.update(step)
      // (a rematch is no change of mode)
      if (c.phase !== 'play' && c.phase !== 'ending' && layer.on > 0) layer.reset()
    },

    onModeChange() {
      layer.reset()
      fight?.clear()
      hud?.leave()
    },

    /** For checks. */
    layer,
    get fight() {
      return fight
    },
  }
  return plugin
}

export default createFootworkCamera()
