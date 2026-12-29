// Layered weathered stone for the arenas: the columns, temple wall and canyon stacks, the Trial's lanterns and posts, and
// the ruins' masonry get a carved stone tile (colour, relief, roughness, occlusion) laid on in world space, with worn
// rims, moss and dust in the joints, and wet, frost and snow or soot over it by arena, weather and hour (README.md).
// No button, no light, no draw call: the stone is dressed as the world is built, before its shaders compile.
import type { FeaturePlugin } from '../types.ts'
import { StoneWeathering } from './stone.ts'

let stone: StoneWeathering | null = null

/** The running feature, for its lab's pictures (lab/shots.cjs); null before `mount`. */
export function weatheringNow(): StoneWeathering | null {
  return stone
}

const plugin: FeaturePlugin = {
  id: 'astra-layered-pbr-stone-weathering',
  label: 'Layered weathered arena stone',
  mount(ctx) {
    stone = new StoneWeathering({
      get scene() { return ctx.scene },
      get renderer() { return (ctx.renderer as typeof ctx.renderer | undefined) ?? null },
      get mode() { return ctx.mode },
      get phase() { return ctx.phase },
      hook: (name: string) => ctx.hook(name),
    } as ConstructorParameters<typeof StoneWeathering>[0])
    return () => {
      stone?.dispose()
      stone = null
    }
  },
  update(_ctx, dt) {
    stone?.frame(dt)
  },
}

export default plugin
