import { Color, DirectionalLight, FogExp2, HemisphereLight, Scene } from 'three'

// Enclose only the scene draw. The city clock, weather and exposure
// controllers must always read back the values they wrote.
export function lightScene(scene: Scene, city: boolean, active: () => boolean): () => void {
  const sun = city ? scene.getObjectByName('city-sun') : scene.children.find(o => o instanceof DirectionalLight)
  const hemi = city ? scene.getObjectByName('city-atmosphere')?.getObjectByName('city-sky')
    : scene.children.find(o => o instanceof HemisphereLight)
  if (!(sun instanceof DirectionalLight && hemi instanceof HemisphereLight)) return () => {}
  const rim = scene.getObjectByName('city-rim')
  const sky = new Color(), key = new Color()
  const before = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
  const after = Object.hasOwn(scene, 'onAfterRender') ? scene.onAfterRender : null
  let live = true, applied = false
  let main = 0, fill = 0, edge = 0, env = 0, air = 0, exposure = 0
  const draw: Scene['onBeforeRender'] = function (r, s, c, g, m, group) {
    ;(before ?? Scene.prototype.onBeforeRender).call(scene, r, s, c, g, m, group)
    if (!live || !active()) return
    applied = true
    main = sun.intensity
    fill = hemi.intensity
    env = scene.environmentIntensity
    sky.copy(hemi.color)
    key.copy(sun.color)
    const day = Math.min(1, main / 2.2)
    sun.intensity *= 1 + (city ? 0.13 : 0.24) * day
    sun.color.g *= 1 - 0.046 * day
    sun.color.b *= 1 - 0.12 * day
    hemi.intensity *= 1 - 0.26 * day
    hemi.color.r *= 1 - 0.16 * day
    hemi.color.b *= 1 + 0.18 * day
    scene.environmentIntensity *= 1 - 0.17 * day
    if (rim instanceof DirectionalLight) {
      edge = rim.intensity
      rim.intensity *= 1 + 0.42 * day
    }
    if (scene.fog instanceof FogExp2) {
      air = scene.fog.density
      scene.fog.density *= 1.28
    }
    if (city) {
      exposure = r.toneMappingExposure
      r.toneMappingExposure *= 1 - 0.055 * day
    }
  }
  const restore: Scene['onAfterRender'] = function (r, s, c, g, m, group) {
    if (applied) {
      applied = false
      sun.color.copy(key)
      hemi.color.copy(sky)
      sun.intensity = main
      hemi.intensity = fill
      scene.environmentIntensity = env
      if (rim instanceof DirectionalLight) rim.intensity = edge
      if (scene.fog instanceof FogExp2) scene.fog.density = air
      if (city) r.toneMappingExposure = exposure
    }
    ;(after ?? Scene.prototype.onAfterRender).call(scene, r, s, c, g, m, group)
  }
  scene.onBeforeRender = draw
  scene.onAfterRender = restore
  return () => {
    live = false
    if (scene.onBeforeRender === draw) {
      if (before) scene.onBeforeRender = before
      else delete (scene as Partial<Scene>).onBeforeRender
    }
    if (scene.onAfterRender === restore) {
      if (after) scene.onAfterRender = after
      else delete (scene as Partial<Scene>).onAfterRender
    }
  }
}
