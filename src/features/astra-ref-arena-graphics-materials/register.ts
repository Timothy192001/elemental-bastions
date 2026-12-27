import { Color, DirectionalLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, type Scene } from 'three'
import { RIM } from '../../game/captain.ts'
import { currentMap } from '../../game/maps.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Court } from './court.ts'

const modes = ['duel', 'trial', 'trial2']
const grass = new Color(0.95, 1.24, 1.08)
const leaves = new Color(0.94, 1.16, 1.05)
// The sky part of the existing grazing-angle light, in linear space. The sun
// supplies the warm edge. Charge colour and hit flashes have separate uniforms.
const skyEdge = new Color(1.22, 1.29, 1.34)

class Arena {
  private readonly scene: Scene
  private readonly plants = new Map<MeshStandardMaterial, { base: Color; tint: Color }>()
  private readonly rim = new Color()
  private court: Court | null = null
  private shadow: MeshBasicMaterial | null = null
  private opacity = 1
  private softened = false
  private sun: DirectionalLight | null = null
  private intensity = -1
  private phase = ''
  private mode = ''
  private clear = false
  private active = false
  private settings = getSettings()
  private readonly stop = onSettingsChange((s: Settings) => { this.settings = s })

  constructor(scene: Scene) {
    this.scene = scene
    for (const child of scene.children) this.inspect(child)
    scene.addEventListener('childadded', this.added)
  }

  private readonly added = (event: { child: Object3D }): void => this.inspect(event.child)

  private inspect(o: Object3D): void {
    if (o.name === 'ground') {
      this.court?.dispose()
      const stone = currentMap().court?.stone
      const first = o.children[0]
      this.court = stone && first instanceof Mesh && first.material instanceof MeshStandardMaterial
        && first.material.customProgramCacheKey().startsWith('eb-ground-court')
        ? new Court(o, first.material, stone) : null
      this.court?.set(this.active)
    } else if (o instanceof DirectionalLight) {
      this.sun ??= o
    } else if (o instanceof Mesh) {
      const m = o.material
      if (o instanceof InstancedMesh && m instanceof MeshBasicMaterial && o.geometry.hasAttribute('aBlob')) {
        this.shadow = m
        this.softened = false
      }
      if (!(m instanceof MeshStandardMaterial) || this.plants.has(m)) return
      // The wind-driven grass and leaf cards share a material across terrain cells.
      if (m.name !== 'vibrant-turf' && !(o instanceof InstancedMesh && o.userData.onTerrain && m.map && m.alphaTest > 0)) return
      const tint = o.geometry.hasAttribute('aBroad') ? leaves : grass
      this.plants.set(m, { base: m.color.clone(), tint })
      m.addEventListener('dispose', this.forget)
      if (this.active) m.color.multiply(tint)
    }
  }

  private readonly forget = (event: { target: MeshStandardMaterial }): void => {
    event.target.removeEventListener('dispose', this.forget)
    this.plants.delete(event.target)
  }

  private readonly paint = (plant: { base: Color; tint: Color }, m: MeshStandardMaterial): void => {
    m.color.copy(plant.base)
    if (this.active) m.color.multiply(plant.tint)
  }

  private set(on: boolean): void {
    if (on === this.active) return
    this.active = on
    this.court?.set(on)
    this.plants.forEach(this.paint)
    if (!on && RIM.color.value.equals(skyEdge)) RIM.color.value.copy(this.rim)
  }

  frame(ctx: FeatureContext): void {
    const mode = ctx.mode
    const phase = ctx.phase
    const arena = modes.includes(mode) && phase !== 'menu'
    // Setting the weather applies the sky again. Read the hook only on a transition.
    const intensity = this.sun?.intensity ?? 0
    if (mode !== this.mode || phase !== this.phase || intensity !== this.intensity) {
      this.mode = mode
      this.phase = phase
      this.intensity = intensity
      this.clear = arena && ctx.hook('weather') === 'clear'
    }
    const hour = this.settings.timeOfDay
    this.set(arena && this.clear && hour !== 'dusk' && hour !== 'night' && hour !== 'dawn')
    if (this.active && !RIM.color.value.equals(skyEdge)) {
      this.rim.copy(RIM.color.value)
      RIM.color.value.copy(skyEdge)
    }
    // Ease only the broad contact underneath the heel/toe shadows. Its existing
    // instanced pass follows height and the shadow governor applies its own scale.
    if (this.shadow && this.active && this.sun?.shadow.intensity) {
      if (!this.softened) this.opacity = this.shadow.opacity
      this.softened = true
      this.shadow.opacity = this.opacity * (this.settings.quality === 'low' ? 0.72 : 0.82)
    } else this.restoreShadow()
  }

  private restoreShadow(): void {
    if (this.shadow && this.softened) this.shadow.opacity = this.opacity
    this.softened = false
  }

  dispose(): void {
    this.stop()
    this.set(false)
    this.court?.dispose()
    this.restoreShadow()
    for (const m of this.plants.keys()) m.removeEventListener('dispose', this.forget)
    this.scene.removeEventListener('childadded', this.added)
  }
}

let arena: Arena | null = null
const plugin: FeaturePlugin = {
  id: 'astra-ref-arena-graphics-materials',
  label: 'Sunlit arena materials',
  modes,
  mount(ctx) {
    arena = new Arena(ctx.scene)
    return () => {
      arena?.dispose()
      arena = null
    }
  },
  update(ctx) {
    arena?.frame(ctx)
  },
}
export default plugin
