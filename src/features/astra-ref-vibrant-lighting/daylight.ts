import * as THREE from 'three'
import { RIM } from '../../game/captain.ts'
import { BLADE_GLOW } from '../../game/nature.ts'
import type { skyUniforms } from '../../game/sky-dome.ts'

type Sky = ReturnType<typeof skyUniforms>

function dome(scene: THREE.Scene): Sky | undefined {
  for (const o of scene.children) {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.ShaderMaterial)) continue
    const u = o.material.uniforms
    if (u.uClimate && u.uMid && u.uZenith && u.uHaze && u.uCover) return u as Sky
  }
}

/** Only borrow the field's uniforms during its draw. The sky clock and the environment capture
 * must see their own colours, even when other features bracket the same draw. */
export function daylight(scene: THREE.Scene, active: () => boolean): () => void {
  const sun = scene.children.find(o => o instanceof THREE.DirectionalLight)
  if (!sun) return () => {}
  const sky = dome(scene)
  const key = new THREE.Color()
  const rim = new THREE.Color()
  const mid = new THREE.Vector3()
  const zenith = new THREE.Vector3()
  const blue = new THREE.Vector3(0.39, 0.67, 0.96)
  const deep = new THREE.Vector3(0.12, 0.37, 0.79)
  const before = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
  const after = Object.hasOwn(scene, 'onAfterRender') ? scene.onAfterRender : null
  let live = true, applied = false
  let power = 0, shade = 0, fill = 0, grass = 0, haze = 0

  const restore = () => {
    if (!applied) return
    applied = false
    sun.color.copy(key)
    sun.intensity = power
    sun.shadow.intensity = shade
    RIM.color.value.copy(rim)
    RIM.viewFill.value = fill
    BLADE_GLOW.value = grass
    if (sky) {
      sky.uMid.value.copy(mid)
      sky.uZenith.value.copy(zenith)
      sky.uHaze.value = haze
    }
  }

  const start: THREE.Scene['onBeforeRender'] = function (r, s, c, g, m, group) {
    ;(before ?? THREE.Scene.prototype.onBeforeRender).call(scene, r, s, c, g, m, group)
    if (!live || !active()) return
    const day = Math.min(1, (sun.intensity - 3) * 0.8, sky ? (0.82 - sky.uCover.value) * 4 : 1)
    if (day <= 0 || sun.color.b > sun.color.r || sky && sky.uClimate.value.y > 0) return
    applied = true
    key.copy(sun.color)
    power = sun.intensity
    shade = sun.shadow.intensity
    rim.copy(RIM.color.value)
    fill = RIM.viewFill.value
    grass = BLADE_GLOW.value
    // The field already has a strong warm key. Recover green and blue especially at low sun.
    sun.color.g += (0.87 - key.g) * 0.28 * day
    sun.color.b += (0.68 - key.b) * 0.22 * day
    sun.intensity *= 1 + 0.045 * day
    // Keep the renderer's soft PCF filter and the user's shadow switch.
    sun.shadow.intensity *= 1 - 0.055 * day
    BLADE_GLOW.value += 0.09 * day
    RIM.color.value.multiplyScalar(1 + 0.22 * day)
    RIM.viewFill.value += Math.max(0, 0.22 - fill) * day
    if (sky) {
      mid.copy(sky.uMid.value)
      zenith.copy(sky.uZenith.value)
      haze = sky.uHaze.value
      sky.uMid.value.lerp(blue, 0.26 * day)
      sky.uZenith.value.lerp(deep, 0.23 * day)
      sky.uHaze.value *= 1 - 0.18 * day
    }
  }
  const end: THREE.Scene['onAfterRender'] = function (r, s, c, g, m, group) {
    restore()
    ;(after ?? THREE.Scene.prototype.onAfterRender).call(scene, r, s, c, g, m, group)
  }
  scene.onBeforeRender = start
  scene.onAfterRender = end
  return () => {
    live = false
    restore()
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
