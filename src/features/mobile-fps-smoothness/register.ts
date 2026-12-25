// Smooth frames on phones: an even pace on fast screens, one draw for see-through surfaces, and far-off bodies that move a
// little less often when the processor falls behind. Nothing on the screen, nothing on a computer. See README.md.
import type * as THREE from 'three'
import { PEOPLE } from '../../bases/city-details/living-citizens/view.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { frameGate } from '../../game/frame-gate.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { FAR_BODIES } from '../../game/smooth.ts'
import type { FeaturePlugin } from '../types.ts'
import { LOAD, newLoad, stepLoad, sweepWait, type Load } from './rules.ts'
import { SinglePass } from './single-pass.ts'

let live = false
let auto = false
let load: Load = newLoad()
let pass = new SinglePass()
/** the walkable city's scene (a visit's too), while one stands */
let city: THREE.Scene | null = null
let sinceMode = 0
let wait = 0

const isCity = (mode: string): boolean => mode === 'city' || mode === 'visit'

function obey(step: number): void {
  FAR_BODIES.ease = LOAD.steps[step].ease
  PEOPLE.every = LOAD.steps[step].every
}

/** Seconds a new screen has to settle before its frames count. */
const SETTLE = 3

const plugin: FeaturePlugin & { info(): { on: boolean; step: number; slowMs: number; every: number; skipped: number; singlePass: number } } = {
  id: 'mobile-fps-smoothness',
  label: 'Smooth frames on phones',

  mount(ctx) {
    if (typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches) return
    live = true
    load = newLoad()
    pass = new SinglePass()
    frameGate.on = true
    auto = getSettings().quality === 'auto'
    // (a quality picked by hand is the player's wish: every body as often as ever)
    const off = onSettingsChange((s) => {
      auto = s.quality === 'auto'
      if (auto) return
      load = newLoad()
      obey(0)
    })
    // no hook hands out the city's scene
    const { update } = CityWorld.prototype
    const mine = (CityWorld.prototype.update = function (this: CityWorld, ...args): void {
      if (live) city = this.scene
      update.apply(this, args)
    })
    // before the menu's warm-up compiles them
    pass.sweep(ctx.scene)
    return () => {
      live = false
      off()
      if (CityWorld.prototype.update === mine) CityWorld.prototype.update = update
      pass.undo(ctx.scene)
      if (city) pass.undo(city)
      city = null
      frameGate.on = false
      load = newLoad()
      obey(0)
    }
  },

  onModeChange(_ctx, mode) {
    sinceMode = wait = 0
    if (!isCity(mode)) city = null
  },

  update(ctx, dt) {
    if (!live) return
    const { mode } = ctx
    const walking = isCity(mode)
    sinceMode += dt
    if ((wait -= dt) <= 0) {
      wait = sweepWait(sinceMode)
      if (!walking) pass.sweep(ctx.scene)
      else if (city) pass.sweep(city)
    }
    if (auto && sinceMode > SETTLE && (walking || (ctx.phase === 'play' && !ctx.paused)) && stepLoad(load, dt)) obey(load.step)
  },

  /** For checks. */
  info: () => ({ on: live, step: load.step, slowMs: load.slowT * 1000, every: frameGate.every, skipped: frameGate.skipped, singlePass: pass.changed }),
}

export default plugin
