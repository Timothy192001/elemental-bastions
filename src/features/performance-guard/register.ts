// Performance guard: a city that draws too slowly gives up pixels, shadow redraws and particles, and gets them back when
// frames are good again. A match has had the same since `perf.ts` and is left to it. With `?qa=1` the QA bar shows what
// either of them does. See README.md.
import { plumes } from '../../game/plumes.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityGuard } from './city-guard.ts'
import { readout, type Reading } from './rules.ts'
import { CityWatch, type CityView } from './watch.ts'

/** Seconds between two readings on the bar. */
const READ = 0.5
// (folded, the bar lies beside the HUD: there the readout is away, and the badge turns amber while something is given up)
const CSS = `
.ebpr-read{box-sizing:border-box;height:44px;padding:9px 4px 0;border-radius:9px;background:#08110fe0;color:#dffcf3;font-size:10.5px;white-space:pre;font-variant-numeric:tabular-nums;pointer-events:none}
.ebpr-read:empty,.ebqa.small .ebpr-read{display:none}
.ebqa.ebpr-down .ebqa-badge{border-color:#ffc861}
`

const watch = new CityWatch()
let live = false
let auto = false
let qa = false
let guard: CityGuard | null = null
let view: CityView | null = null
/** the match's own pool of cards: any other while a city is open is its raid's */
let ofMatch: Plumes | null = null
let bar: Element | null = null
let line: HTMLElement | null = null
let style: HTMLElement | null = null
let wait = 0
/** what the bar says now */
let said = ''
let down = false

const isCity = (mode: string): boolean => mode === 'city' || mode === 'visit'

function release(): void {
  guard?.dispose()
  guard = null
}

function leave(): void {
  release()
  watch.stop()
  view = null
}

interface PerfInfo {
  tier: string
  mode: string
  pixelRatio: number
  frames: { step: number; steps: number; shadowEvery: number; share: number; capped: number }
}

function reading(ctx: FeatureContext): Reading | null {
  if (guard) return guard.reading()
  if (ctx.mode === 'menu' || ctx.mode === 'base' || isCity(ctx.mode)) {
    return view ? { by: 'set', tier: ctx.hook<{ quality: string } | null>('cityInfo')?.quality ?? 'visit', step: 0, steps: 1, pixels: view.renderer.getPixelRatio(), shadowEvery: view.sun.castShadow ? 1 : 0, particles: 1, capped: false } : null
  }
  const { mode, tier, pixelRatio, frames: f } = ctx.hook<PerfInfo>('perfInfo')
  const { shadows } = ctx.hook<{ shadows: { drawn: boolean } }>('lookInfo')
  // (`drawn` is also false between two of the governor's every-other-frame shadows)
  return { by: mode === 'auto' ? 'match' : 'set', tier, step: f.step, steps: f.steps, pixels: pixelRatio, shadowEvery: shadows.drawn || f.shadowEvery > 1 ? f.shadowEvery : 0, particles: f.share, capped: f.capped > 0 }
}

/** On the QA bar, where there is one. */
function show(ctx: FeatureContext): void {
  if (!bar || !line) {
    bar = document.querySelector('.ebqa')
    if (!bar) return
    line = document.createElement('div')
    line.className = 'ebpr-read'
    style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    bar.append(line)
  }
  const r = reading(ctx)
  const text = r ? readout(r) : ''
  if (text !== said) line.textContent = said = text
  const less = !!r && (r.step > 0 || r.capped)
  if (less !== down) bar.classList.toggle('ebpr-down', (down = less))
}

const plugin: FeaturePlugin & { readonly guard: CityGuard | null; readonly watching: boolean } = {
  id: 'performance-guard',
  label: 'Performance guard',

  mount() {
    live = true
    auto = getSettings().quality === 'auto'
    qa = new URLSearchParams(location.search).get('qa') === '1'
    // (a quality picked by hand is the player's wish)
    const off = onSettingsChange((s) => {
      auto = s.quality === 'auto'
      if (!auto) release()
    })
    return () => {
      live = false
      off()
      leave()
      line?.remove()
      style?.remove()
      bar?.classList.remove('ebpr-down')
      bar = line = style = null
      said = ''
      down = false
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (isCity(ctx.mode)) {
      // (closed and opened again between two frames)
      if (view && !view.renderer.domElement.isConnected) leave()
      if (!view) watch.start((v) => (view = v))
      else if (auto && !guard) guard = new CityGuard(view, ctx.mode === 'city' ? ctx.hook<{ quality: 'low' | 'medium' | 'high' }>('cityInfo').quality : view.sun.castShadow ? 'medium' : 'low')
      const pool = plumes()
      guard?.frame(dt, pool === ofMatch ? null : pool)
    }
    if (!qa || (wait -= dt) > 0) return
    wait = READ
    show(ctx)
  },

  onModeChange(_ctx, mode) {
    leave()
    if (!isCity(mode)) ofMatch = plumes()
  },

  /** For checks. */
  get guard() {
    return guard
  },
  get watching() {
    return watch.listening
  },
}

export default plugin
