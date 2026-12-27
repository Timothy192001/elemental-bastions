// One tap fortifies the whole yard: Inner Keep, Bastion Ring or Outer Citadel, as a row inside the walkable base's Build
// panel. It comes and goes with that panel; nothing is on the HUD and nothing runs in a frame. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import { BuildHud } from '../../bases/integration/city-details/build-hud.ts'
import type { Settlement } from '../../bases/integration/city-details/construction.ts'
import type { FeaturePlugin } from '../types.ts'
import { GAP, PRESETS, REST, alike, copy, layoutOf, presetOf, same, saying, steps, wish, wordsOf, type Preset, type Trail } from './rules.ts'

/** The panel's private side, as this feature uses it. */
interface Panel {
  paint(this: BuildHud, status?: string): void
}

/** A ring on its way up, or on its way back. */
interface Run {
  hud: BuildHud
  preset: Preset
  button: HTMLElement
  to: Settlement
  before: Settlement
  back: boolean
  /** the plots still to come */
  queue: number[]
  /** those where somebody was in the way */
  left: number[]
  timer: ReturnType<typeof setTimeout> | undefined
}

// `data-do="place"`: to the city it is a press that builds, so afterwards it lays out its map anew and gives the keys back
// to the walk. (No `small` or `select` in here: the panel finds its own by their tags.)
export const ROW = `<div class="ebri-row" role="group" aria-label="Fortification rings">${PRESETS.map((p) =>
  `<button type="button" data-do="place" data-ebri="${p.id}" aria-pressed="false" aria-label="${p.name}: ${wordsOf(p)}">${p.name}<em>${layoutOf(p).filter(Boolean).length} plots · Lv ${p.tier}</em></button>`).join('')}</div>`

const CSS = `
.ebri-row{display:flex;gap:5px;margin-bottom:8px}
.ebct-root .ebct-builder .ebri-row button{flex:1 1 0;min-width:0;min-height:44px;padding:3px 2px;font-size:12px;line-height:1.2}
.ebct-root .ebct-builder .ebri-row button:not([aria-pressed=true]){color:var(--hud-ivory,#f3e6c8);background:var(--hud-brush,none),var(--hud-glass,#302a22);border-color:#b89666a6;box-shadow:var(--hud-rim,none)}
.ebri-row em{display:block;font:500 11px/1.25 system-ui;opacity:.85}
@media(max-height:460px){.ebri-row{margin-bottom:4px}}
`

const plugin: FeaturePlugin = {
  id: 'ov73-city-tier-ring-presets',
  label: 'Fortification ring presets',

  mount() {
    let live = true
    const trails = new Map<FactionId, Trail>()
    /** the ring that is going up; the panel builds nothing else meanwhile */
    let run: Run | null = null
    let rested = -Infinity
    let echo = false
    let style: HTMLStyleElement | null = null

    const say = (hud: BuildHud, words: string): void => (hud as unknown as Panel).paint.call(hud, words)

    const step = (r: Run): void => {
      const i = r.queue.shift()
      const world = r.hud['world']
      if (i !== undefined) {
        world.place(i, r.to[i], r.hud['walker'].state)
        if (!alike(world.settlement.buildings[i], r.to[i])) r.left.push(i)
      }
      if (r.queue.length) return
      // done
      run = null
      rested = performance.now() / 1000 + REST
      const { faction } = world.plan
      const { buildings } = world.settlement
      if (r.back && !r.left.length) trails.delete(faction)
      else trails.set(faction, { id: r.preset.id, before: r.before, after: copy(buildings), back: r.back })
      say(r.hud, world.settlement.save() ? saying(r.preset.name, r.back, r.left) : 'Local storage unavailable. Changes last for this visit.')
      // the city lays out its map after a press that builds: one more of those, now that all of it stands
      echo = true
      try {
        r.button.click()
      } finally {
        echo = false
      }
    }
    const next = (): void => {
      const r = run
      if (!r) return
      step(r)
      if (run !== r) return
      say(r.hud, r.back ? 'Putting your layout back.' : `Raising ${r.preset.name}.`)
      r.timer = setTimeout(next, GAP)
    }
    /** All that is left of it at once. */
    const finish = (): void => {
      const r = run
      if (!r) return
      clearTimeout(r.timer)
      while (run === r) step(r)
    }

    const press = (hud: BuildHud, preset: Preset, button: HTMLElement): void => {
      if (run || performance.now() / 1000 < rested) return
      const { plan: { faction }, settlement: { buildings } } = hud['world']
      const what = wish(preset, buildings, trails.get(faction))
      if (!what) return say(hud, `${preset.name} stands already.`)
      run = { hud, preset, button, ...what, queue: steps(buildings, what.to), left: [], timer: undefined }
      next()
    }

    const panel = BuildHud.prototype as unknown as Panel
    const { paint } = panel
    const { click, show, dispose } = BuildHud.prototype
    // (the panel paints itself whenever it opens, another plot is chosen or something was built)
    const painted: Panel['paint'] = function (status) {
      paint.call(this, status)
      if (!live) return
      const box = this['panel']
      if (!box.querySelector('.ebri-row')) {
        if (!style) {
          style = document.createElement('style')
          style.textContent = CSS
          document.head.append(style)
        }
        box.querySelector('small')!.insertAdjacentHTML('beforebegin', ROW)
      }
      const { buildings } = this['world'].settlement
      for (const b of box.querySelectorAll<HTMLElement>('[data-ebri]')) {
        b.setAttribute('aria-pressed', String(same(buildings, layoutOf(presetOf(b.dataset.ebri)!))))
      }
    }
    const clicked: BuildHud['click'] = function (this: BuildHud, button) {
      if (echo) return
      const p = live ? presetOf(button.dataset.ebri) : undefined
      if (p) {
        if (this.open) press(this, p, button)
      } else if (run?.hud !== this || (button.dataset.do !== 'place' && button.dataset.do !== 'remove')) click.call(this, button)
    }
    // (the panel shuts before the view changes or the walls are manned, and nothing can be built after that)
    const shown: BuildHud['show'] = function (this: BuildHud, on) {
      if (!on && run?.hud === this) finish()
      show.call(this, on)
    }
    // The base is being left: what was still to come is only written down, and stands there on the next visit.
    const gone: BuildHud['dispose'] = function (this: BuildHud) {
      if (run?.hud === this) {
        const { settlement } = this['world']
        clearTimeout(run.timer)
        for (const i of run.queue) settlement.buildings[i] = run.to[i]
        settlement.save()
        run = null
      }
      dispose.call(this)
    }
    panel.paint = painted
    Object.assign(BuildHud.prototype, { click: clicked, show: shown, dispose: gone })

    return () => {
      finish()
      live = false
      // (somebody may have wrapped them again since: then theirs stays, and ours only passes on)
      if (panel.paint === painted) panel.paint = paint
      if (BuildHud.prototype.click === clicked) BuildHud.prototype.click = click
      if (BuildHud.prototype.show === shown) BuildHud.prototype.show = show
      if (BuildHud.prototype.dispose === gone) BuildHud.prototype.dispose = dispose
      if (!style) return // (the panel was never opened)
      style.remove()
      document.querySelector('.ebri-row')?.remove()
    }
  },
}

export default plugin
