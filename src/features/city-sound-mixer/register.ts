// A sound mixer in the walkable city: master, war drums, city, combat and voices on five sliders, and mute. See README.md.
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { MixerDrawer, type MixerHost } from './drawer.ts'
import { WarDrums } from './drums.ts'
import { Knobs } from './knobs.ts'
import { CHANNELS, DEFAULTS, levelOf, type ChannelId, type Knob } from './rules.ts'
import { addStyles } from './styles.ts'

/** Seconds between two looks at the page. */
const BEAT = 0.4

class Mixer implements MixerHost {
  readonly channels: ReadonlySet<ChannelId>
  private readonly ctx: FeatureContext
  private readonly drums = new WarDrums()
  private readonly undo: (() => void)[]
  private knobs: Knobs | null = null
  private drawer: MixerDrawer | null = null
  private wait = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.channels = new Set(CHANNELS.filter((c) => c.id !== 'drums' || this.drums.here).map((c) => c.id))
    // (on the window and from the start: the city listens there too, and Escape would leave it if it had been first)
    addEventListener('keydown', this.key, true)
    addEventListener('resize', this.soon)
    this.undo = [
      addStyles(),
      onSettingsChange(() => this.drawer?.paint()),
      () => this.drums.dispose(),
      () => removeEventListener('keydown', this.key, true),
      () => removeEventListener('resize', this.soon),
    ]
  }

  private readonly key = (e: KeyboardEvent): void => {
    if (this.drawer?.key(e)) e.stopImmediatePropagation()
  }

  private readonly soon = (): void => {
    this.wait = 0
  }

  level(id: ChannelId): number {
    return levelOf(id, getSettings(), this.drums.level)
  }

  set(id: ChannelId, level: number): void {
    const { knob } = CHANNELS.find((c) => c.id === id)!
    if (knob) this.turn(knob, level)
    else this.drums.set(level)
    this.drawer?.paint()
  }

  private turn(knob: Knob, level: number): void {
    this.knobs ??= new Knobs((name) => this.ctx.hook(name))
    this.knobs.set(knob, level)
  }

  settled(id: ChannelId): void {
    if (id === 'drums' || id === 'combat') this.drums.sample(id)
  }

  get muted(): boolean {
    return this.ctx.hook<{ muted: boolean }>('audioDebug').muted
  }

  /** The game's own mute, by its own button: it stops the music too, wakes the sound, and is kept with it. */
  mute(): void {
    document.getElementById('mute')?.click()
    this.drawer?.paint()
  }

  reset(): void {
    this.drums.set(null)
    for (const [knob, level] of Object.entries(DEFAULTS)) this.turn(knob as Knob, level)
    this.drawer?.paint()
  }

  update(dt: number): void {
    if (this.ctx.mode !== 'city' || (this.wait -= dt) > 0) return
    this.wait = BEAT
    const root = document.querySelector<HTMLElement>('.ebct-root')
    if (root !== this.drawer?.root) {
      this.leave()
      if (root) this.drawer = new MixerDrawer(root, this)
    }
    this.drawer?.survey()
  }

  leave(): void {
    this.drawer?.dispose()
    this.drawer = this.knobs = null
    this.wait = 0
  }

  info() {
    return { open: !!this.drawer?.open, muted: this.muted, drums: this.drums.level, levels: Object.fromEntries([...this.channels].map((id) => [id, this.level(id)])) }
  }

  dispose(): void {
    this.leave()
    for (const f of this.undo) f()
  }
}

let mixer: Mixer | null = null

const plugin: FeaturePlugin = {
  id: 'city-sound-mixer',
  label: 'City sound mixer',

  mount(ctx) {
    const mine = (mixer = new Mixer(ctx))
    return () => {
      mine.dispose()
      if (mixer === mine) mixer = null
    }
  },

  update(_ctx, dt) {
    mixer?.update(dt)
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'city') mixer?.leave()
  },
}

/** What it is doing (for checks). */
export const mixerInfo = () => mixer?.info() ?? null

export default plugin
