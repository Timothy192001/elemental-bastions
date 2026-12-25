import { Color, DirectionalLight, HemisphereLight, type Scene } from 'three'
import { toFaction } from '../../bases/core/types.ts'
import { RIM } from '../../game/captain.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import type { FeaturePlugin } from '../types.ts'
import { accents } from './materials.ts'

// Bring the field's daylight closer to the courtyard's warm stone and blue
// skylight. Borrow only the colours, after weather and before drawing.
function daylight(scene: Scene, active: () => boolean) {
  const sun = scene.children.find(o => o instanceof DirectionalLight)
  const sky = scene.children.find(o => o instanceof HemisphereLight)
  if (!sun || !sky) return () => {}
  const key = new Color(0xffe4c0), fill = new Color(0x9cb8dc)
  const a = new Color(), b = new Color()
  const before = scene.onBeforeRender, after = scene.onAfterRender
  let live = true, applied = false
  const draw: Scene['onBeforeRender'] = function (r, s, c, g, m, h) {
    before.call(scene, r, s, c, g, m, h)
    if (!live || !active()) return
    const k = Math.min(1, Math.max(0, sun.intensity - 1))
    if (!k || sun.color.b > sun.color.r) return
    applied = true
    a.copy(sun.color)
    b.copy(sky.color)
    sun.color.lerp(key, 0.24 * k)
    sky.color.lerp(fill, 0.28 * k)
  }
  const restore: Scene['onAfterRender'] = function (r, s, c, g, m, h) {
    if (applied) {
      sun.color.copy(a)
      sky.color.copy(b)
      applied = false
    }
    after.call(scene, r, s, c, g, m, h)
  }
  scene.onBeforeRender = draw
  scene.onAfterRender = restore
  return () => {
    live = false
    if (scene.onBeforeRender === draw) scene.onBeforeRender = before
    if (scene.onAfterRender === restore) scene.onAfterRender = after
  }
}

const plugin: FeaturePlugin = {
  id: 'astra-visual-unity-v5',
  label: 'Daylight and fighter finishes',
  mount(ctx) {
    const detach = daylight(ctx.scene, () => ctx.phase !== 'menu')
    const { player, playerK, flashTime } = RIM
    RIM.player = [...player]
    RIM.flashTime = 0.17
    return () => {
      detach()
      RIM.player = player
      RIM.playerK = playerK
      RIM.flashTime = flashTime
    }
  },
  update(ctx) {
    const charge = chargeNow.match
    const held = ctx.phase === 'play' && charge.on
    const tint = accents[held ? charge.el : toFaction(ctx.element)]
    const k = held ? charge.level : 0
    // The existing hit flash takes priority at normal strike weight.
    RIM.playerK = 0.16 + 0.26 * k
    RIM.player[0] = tint[0]
    RIM.player[1] = tint[1]
    RIM.player[2] = tint[2]
  },
}
export default plugin
