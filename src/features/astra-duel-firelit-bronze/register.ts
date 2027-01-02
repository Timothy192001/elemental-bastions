// The duel ring's twelve fire bowls catch their own fire: a warm reflection on the bronze inside each bowl and a narrow amber
// glint along its rolled rim, each bowl breathing with its own fire, while collar, stem and foot keep their cool shade. To look
// at only; nothing on the page, no light, no pass. README.md.
import type * as THREE from 'three'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { FIRELIT, addFirelight, removeFirelight } from './bronze.ts'
import { look } from './rules.ts'

/** The bowls and their fires, by the names `astra-combat-realism` gives them. */
export const BOWLS = 'combat-braziers'
export const FIRES = 'combat-sparks'

type Clock = { value: number }

class Firelit {
  /** the bowls' material while a duel has them */
  material: THREE.Material | null = null
  /** the fires' own clock (`Effects.time`), so the bronze breathes with its sprite; null: our own */
  clock: Clock | null = null
  private settings: Settings = getSettings()
  /** the tier the game's frame budget runs at ('auto' quality follows it), read now and then */
  private tier = 'high'
  private since = 0

  apply(s: Settings): void {
    this.settings = s
    const v = look(s.quality === 'auto' && this.tier === 'low' ? 'low' : s.quality, s.reduceMotion)
    FIRELIT.look.value.y = v.detail
    FIRELIT.look.value.z = v.amount
  }

  private read(ctx: FeatureContext): void {
    let tier = this.tier
    try {
      tier = ctx.hook<{ tier?: string } | null>('perfInfo')?.tier ?? tier
    } catch {
      // (a page without the game's hooks: the setting alone)
    }
    if (tier === this.tier) return
    this.tier = tier
    this.apply(this.settings)
  }

  start(ctx: FeatureContext): void {
    const scene = ctx.scene
    this.read(ctx)
    const bowls = scene.getObjectByName(BOWLS) as THREE.InstancedMesh | undefined
    const m = bowls && (bowls as { isInstancedMesh?: boolean }).isInstancedMesh ? bowls.material : null
    if (!m || Array.isArray(m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return
    addFirelight(m)
    this.material = m
    const fires = scene.getObjectByName(FIRES) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined
    const time = fires?.material?.uniforms?.acTime as Clock | undefined
    this.clock = time && typeof time.value === 'number' ? time : null
    this.apply(this.settings)
    FIRELIT.look.value.x = 1
  }

  stop(): void {
    if (this.material) removeFirelight(this.material)
    this.material = null
    this.clock = null
    FIRELIT.look.value.x = 0
  }

  frame(ctx: FeatureContext, dt: number): void {
    if (!this.material) return
    if (this.clock) FIRELIT.clock.value = this.clock.value
    else if (!ctx.paused) FIRELIT.clock.value += dt
    // the frame budget may step the tier down (or up) in the fight: a uniform follows, nothing is built
    this.since += dt
    if (this.since < 2) return
    this.since = 0
    this.read(ctx)
  }
}

let live: Firelit | null = null

const plugin: FeaturePlugin = {
  id: 'astra-duel-firelit-bronze',
  label: 'Firelight on the duel ring’s bronze bowls',
  modes: ['duel'],

  mount() {
    const view = new Firelit()
    live = view
    const off = onSettingsChange((s) => view.apply(s))
    return () => {
      off()
      view.stop()
      if (live === view) live = null
    }
  },

  // (after `astra-combat-realism` has set up the ring, before `fire-bowls-aside` adds its cut and before the bowls are drawn)
  onModeChange(ctx, mode) {
    if (!live) return
    live.stop()
    if (mode === 'duel') live.start(ctx)
  },

  update(ctx, dt) {
    live?.frame(ctx, dt)
  },
}

export default plugin
