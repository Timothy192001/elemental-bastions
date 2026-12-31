// Your hero, seen through the fire: flames, smoke and dust between the camera and the player's fighter thin out where they would
// hide them, in every match. Looks only: no button, nothing on the page, nothing that runs in a frame. README.md.
import type { Mesh, Object3D, ShaderMaterial } from 'three'
import type { FeaturePlugin } from '../types.ts'
import { makeWay } from './sight.ts'

/** The game's pools of soft cards by their shader's name, and whether its colour already holds its share. */
export const CARDS: Readonly<Record<string, boolean>> = { 'eb-plume': true, 'eb-earth-dust': false }

/** Every pool of cards on the field makes way; returns what undoes it, and says which were found. */
export function clearSight(scene: Object3D): { found: string[]; undo: () => void } {
  const found: string[] = []
  const undo: (() => void)[] = []
  scene.traverse((o) => {
    const mat = (o as Mesh).material as ShaderMaterial | undefined
    if (!mat?.isShaderMaterial) return
    const key = mat.customProgramCacheKey()
    if (!(key in CARDS)) return
    const back = makeWay(mat, CARDS[key])
    if (!back) return
    found.push(key)
    undo.push(back)
  })
  return { found, undo: () => undo.splice(0).forEach((f) => f()) }
}

const plugin: FeaturePlugin = {
  id: 'hero-through-fire',
  label: 'Your hero, seen through fire and smoke',

  // (behind the loading screen, so the two shaders are made with everybody else's and none in a fight)
  mount(ctx) {
    const { found, undo } = clearSight(ctx.scene)
    for (const key of Object.keys(CARDS)) if (!found.includes(key)) console.warn(`hero-through-fire: no ${key} on the field; it stays as it was`)
    return undo
  },
}

export default plugin
