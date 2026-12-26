// Graphics and audio settings, one tap inside the walkable base's Menu drawer: quality, shadows, reduced motion and three
// volumes. Nothing new on the HUD. See README.md.
import type * as THREE from 'three'
import type { SettingsStore } from '../../bases/city-expansion/graphics-settings-menu/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { GameSettingsWriter } from './game-settings.ts'
import { SettingsPanel } from './panel.ts'
import { CityShadows } from './shadows.ts'
import { addStyles } from './styles.ts'

type Module = typeof import('../../bases/city-expansion/graphics-settings-menu/index.ts')

/** Seconds between two looks for the base's page. */
const BEAT = 0.4

class GraphicsAudio {
  private readonly ctx: FeatureContext
  private readonly shadows = new CityShadows()
  private readonly undo: (() => void)[] = []
  private readonly opener = document.createElement('button')
  private module: Module | null = null
  private root: HTMLElement | null = null
  private panel: SettingsPanel | null = null
  private unlink: (() => void) | null = null
  private gone = false
  private wait = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    const { opener } = this
    opener.type = 'button'
    opener.className = 'ebgv-open'
    opener.textContent = 'Graphics & audio'
    opener.addEventListener('click', this.open)
    // (on the window and from the start: the base listens there too, and Escape would leave it if it had been first)
    addEventListener('keydown', this.key, true)
    this.undo.push(addStyles(), () => removeEventListener('keydown', this.key, true), this.watchCities())
    // (the store that other features hear the Shadows switch from; it comes in a download of its own)
    import('../../bases/city-expansion/graphics-settings-menu/index.ts').then((m) => {
      if (this.gone) return
      this.module = m
      const tell = (): void => this.shadows.set(m.baseSettings.get().shadows)
      this.undo.push(m.baseSettings.onChange(tell))
      tell()
    }).catch((e) => console.error('graphics and audio: no settings', e))
  }

  /** Every city as it is finished, still behind its loading page: a visit's too. */
  private watchCities(): () => void {
    const proto = CityWorld.prototype
    const { build } = proto
    const mine = this
    const built: CityWorld['build'] = async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      if (whole && !mine.gone) mine.shadows.show(this.scene as THREE.Scene)
      return whole
    }
    proto.build = built
    return () => {
      if (proto.build === built) proto.build = build
    }
  }

  private readonly key = (e: KeyboardEvent): void => this.panel?.key(e)

  private readonly open = (): void => {
    const { module, root } = this
    if (!module || !root || this.panel) return
    this.unlink = joinGame(module, this.ctx)
    this.panel = new SettingsPanel(root, module.baseSettings, () => this.ctx.hook<{ muted: boolean }>('audioDebug').muted, (back) => {
      this.close()
      const menu = root.querySelector<HTMLElement>('.eb-hud-menu-btn')
      menu?.focus({ preventScroll: true })
      if (back) menu?.click()
    })
  }

  private close(): void {
    this.panel?.dispose()
    this.unlink?.()
    this.panel = this.unlink = null
  }

  /** Every frame in the base: nothing to do while its page stands. */
  update(dt: number): void {
    if (this.root?.isConnected || (this.wait -= dt) > 0) return
    this.wait = BEAT
    this.close()
    this.root = document.querySelector<HTMLElement>('.ebct-root')
    this.root?.append(this.opener)
  }

  enter(mode: string): void {
    if (mode !== 'city') {
      this.close()
      this.opener.remove()
      this.root = null
      this.wait = 0
    }
    if (mode !== 'city' && mode !== 'visit') this.shadows.show(null)
  }

  dispose(): void {
    this.gone = true
    this.enter('')
    for (const off of this.undo) off()
  }
}

/** What the game keeps itself (`eb_settings`) is read and written there, so this page and Settings always agree. */
export function joinGame({ baseSettings, gameLink }: { baseSettings: SettingsStore; gameLink: Module['gameLink'] }, ctx: Pick<FeatureContext, 'hook'>): () => void {
  const { write } = new GameSettingsWriter((name) => ctx.hook(name))
  return baseSettings.link(gameLink({ read: getSettings, watch: onSettingsChange, write }))
}

let live: GraphicsAudio | null = null

const plugin: FeaturePlugin = {
  id: 'graphics-audio-settings',
  label: 'Graphics and audio settings',
  modes: ['city'],

  mount(ctx) {
    const mine = (live = new GraphicsAudio(ctx))
    return () => {
      mine.dispose()
      if (live === mine) live = null
    }
  },

  update(_ctx, dt) {
    live?.update(dt)
  },

  onModeChange(_ctx, mode) {
    live?.enter(mode)
  },
}

export default plugin
