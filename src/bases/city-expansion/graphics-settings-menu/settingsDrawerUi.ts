// The settings drawer: slides in from the right over the walkable base or the pause menu. Everything it shows is the
// store's; every touch goes to the store at once and what the store says is what is shown.
import { CONTROLS, type GuideDevice, type GuidePlace } from './controlsGuide.ts'
import { SENSITIVITY, type DrawerSettings, type ParticleDensity, type QualityPreset, type SettingsStore } from './settingsStore.ts'
import { addDrawerStyles } from './styles.ts'

export type DrawerTab = 'graphics' | 'sound' | 'controls'

export interface DrawerOpen {
  /** which controls are shown first: those of the walkable base (the usual) or of a match */
  place?: GuidePlace
  /** a CSS colour */
  accent?: string
  tab?: DrawerTab
  /** one line above the buttons, such as when a change takes effect */
  note?: string
  /** adds "All settings", which closes the drawer and calls this in place of `onClose` */
  onMore?: () => void
  onClose?: () => void
}

export interface SettingsDrawer {
  /** false if it was open already */
  open(o?: DrawerOpen): boolean
  close(): void
  readonly isOpen: boolean
}

const TABS: readonly (readonly [DrawerTab, string])[] = [['graphics', 'Graphics'], ['sound', 'Sound'], ['controls', 'Controls']]
const QUALITY: Readonly<Record<QualityPreset, readonly [name: string, line: string]>> = {
  auto: ['Auto', 'Picks what suits this device, and lowers it if the game runs slowly.'],
  mobile: ['Mobile', 'Lightest and smoothest. Simple shadows only.'],
  medium: ['Medium', 'Shadows and effects at a moderate resolution.'],
  high: ['High', 'Sharpest picture and every effect. For a strong computer.'],
}
const PARTICLES: Readonly<Record<ParticleDensity, string>> = { few: 'Few', some: 'Some', full: 'Full' }

const HTML = `<section class="ebgq-panel" role="dialog" aria-modal="true" aria-labelledby="ebgq-title">
<div class="ebgq-head"><h2 id="ebgq-title">Settings</h2><button type="button" data-do="close" aria-label="Close settings">✕</button></div>
<div class="ebgq-tabs" role="tablist">${TABS.map(([id, name]) => `<button type="button" role="tab" id="ebgq-tab-${id}" aria-controls="ebgq-${id}" data-tab="${id}">${name}</button>`).join('')}</div>
<div class="ebgq-body">
<div id="ebgq-graphics" role="tabpanel" aria-labelledby="ebgq-tab-graphics">
${pick('quality', 'Quality', Object.entries(QUALITY).map(([id, [name]]) => [id, name]), '<small data-line="quality"></small>')}
${toggle('shadows', 'Shadows', '')}
${pick('particles', 'Particles', Object.entries(PARTICLES), '<small>Sparks, dust and spray in a fight.</small>')}
${toggle('reduceMotion', 'Reduce motion', 'Less camera shake and movement.')}
</div>
<div id="ebgq-sound" role="tabpanel" aria-labelledby="ebgq-tab-sound">
${slider('master', 'Master', 0, 1, 0.05)}${slider('music', 'Music', 0, 1, 0.05)}${slider('sfx', 'Effects', 0, 1, 0.05)}
</div>
<div id="ebgq-controls" role="tabpanel" aria-labelledby="ebgq-tab-controls">
${slider('sensitivity', 'Camera sensitivity', SENSITIVITY.min, SENSITIVITY.max, SENSITIVITY.step)}
<div class="ebgq-row">
<div class="ebgq-pick" role="group" aria-label="Where">${option('place', 'base', 'In your base')}${option('place', 'match', 'In a match')}</div>
<div class="ebgq-pick" role="group" aria-label="Device">${option('device', 'desktop', 'Desktop')}${option('device', 'mobile', 'Mobile')}</div>
<dl class="ebgq-keys"></dl></div>
</div>
</div>
<p class="ebgq-note" role="status"></p>
<div class="ebgq-foot"><button type="button" data-do="reset">Reset to defaults</button><button type="button" data-do="more">All settings</button><button type="button" class="ebgq-done" data-do="close">Done</button></div>
</section>`

function option(key: string, value: string, name: string): string {
  return `<button type="button" data-pick="${key}" data-value="${value}">${name}</button>`
}
function pick(key: keyof DrawerSettings, name: string, options: string[][], more: string): string {
  return `<div class="ebgq-row"><h3>${name}</h3><div class="ebgq-pick" role="group" aria-label="${name}">${options.map(([v, n]) => option(key, v, n)).join('')}</div>${more}</div>`
}
function toggle(key: keyof DrawerSettings, name: string, line: string): string {
  return `<label class="ebgq-row ebgq-toggle"><span><span class="ebgq-name">${name}</span><small data-line="${key}">${line}</small></span><input type="checkbox" role="switch" data-key="${key}" aria-label="${name}"></label>`
}
function slider(key: keyof DrawerSettings, name: string, min: number, max: number, step: number): string {
  return `<label class="ebgq-row" style="display:block"><span class="ebgq-name">${name}<output data-out="${key}"></output></span><input type="range" data-key="${key}" aria-label="${name}" min="${min}" max="${max}" step="${step}"></label>`
}

/** Makes nothing until it is opened. */
export function createSettingsDrawer(store: SettingsStore): SettingsDrawer {
  let root: HTMLElement | null = null
  let shut: ((then?: () => void) => void) | null = null
  let lastTab: DrawerTab = 'graphics'

  function open(o: DrawerOpen = {}): boolean {
    if (root) return false
    addDrawerStyles()
    const focusWas = document.activeElement
    const el = (root = document.createElement('div'))
    let tab = o.tab ?? lastTab
    let place: GuidePlace = o.place ?? 'base'
    let device: GuideDevice = matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop'
    el.className = 'ebgq-root'
    el.classList.toggle('still', store.get().reduceMotion)
    el.style.setProperty('--c', o.accent ?? '#e2b84a')
    el.innerHTML = HTML
    const q = <T extends HTMLElement>(s: string): T => el.querySelector<T>(s)!
    q('[data-do="more"]').hidden = !o.onMore

    const paint = (): void => {
      const s = store.get()
      const on: Record<string, string> = { quality: s.quality, particles: s.particles, place, device }
      for (const b of el.querySelectorAll<HTMLElement>('[data-pick]')) b.setAttribute('aria-pressed', String(on[b.dataset.pick!] === b.dataset.value))
      for (const b of el.querySelectorAll<HTMLInputElement>('[data-key]')) {
        const v = s[b.dataset.key as keyof DrawerSettings]
        if (typeof v === 'boolean') b.checked = v
        else b.value = String(v)
      }
      for (const out of el.querySelectorAll<HTMLOutputElement>('[data-out]')) {
        const key = out.dataset.out as 'master' | 'music' | 'sfx' | 'sensitivity'
        const text = key === 'sensitivity' ? `${s[key].toFixed(1)}×` : s[key] ? `${Math.round(s[key] * 100)}%` : 'Off'
        out.textContent = text
        q(`[data-key="${key}"]`).setAttribute('aria-valuetext', text)
      }
      q('[data-line="quality"]').textContent = QUALITY[s.quality][1]
      // Mobile has no real shadows to switch: the choice is kept for the other presets
      const none = s.quality === 'mobile'
      const shadows = q<HTMLInputElement>('[data-key="shadows"]')
      shadows.disabled = none
      if (none) shadows.checked = false
      shadows.parentElement!.classList.toggle('off', none)
      q('[data-line="shadows"]').textContent = none ? 'Not part of the Mobile preset.' : 'Cast by the sun. Off is faster.'
      const note = store.kept ? (o.note ?? '') : 'This device is not saving settings. They last until you close the page.'
      const line = q('.ebgq-note')
      if (line.textContent !== note) line.textContent = note
      line.hidden = !note
    }
    const paintKeys = (): void => {
      q('.ebgq-keys').replaceChildren(...CONTROLS[place][device].flatMap(([does, how]) => {
        const dt = document.createElement('dt')
        const dd = document.createElement('dd')
        dt.textContent = does
        dd.textContent = how
        return [dt, dd]
      }))
    }
    const show = (to: DrawerTab): void => {
      tab = lastTab = to
      for (const [id] of TABS) {
        q(`#ebgq-${id}`).hidden = id !== tab
        q(`[data-tab="${id}"]`).setAttribute('aria-selected', String(id === tab))
      }
      q('.ebgq-body').scrollTop = 0
    }

    el.addEventListener('input', (e) => {
      const b = e.target as HTMLInputElement
      const key = b.dataset.key
      if (key) store.set({ [key]: b.type === 'checkbox' ? b.checked : Number(b.value) })
    })
    el.addEventListener('click', (e) => {
      if (e.target === el) return close()
      const b = (e.target as Element).closest<HTMLElement>('button')
      if (!b) return
      const { tab: to, pick: key, value, do: what } = b.dataset
      if (to) show(to as DrawerTab)
      else if (what === 'close') close()
      else if (what === 'more') shut?.(o.onMore)
      else if (what === 'reset') store.reset()
      else if (key === 'place' || key === 'device') {
        if (key === 'place') place = value as GuidePlace
        else device = value as GuideDevice
        paintKeys()
        paint()
      } else if (key) store.set({ [key]: value })
    })
    // the game under it hears nothing of all this
    for (const name of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'mousedown', 'mouseup', 'mousemove', 'touchstart', 'touchend', 'touchmove', 'touchcancel', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      el.addEventListener(name, (e) => e.stopPropagation(), { passive: true })
    }
    // (keys keep what they do to a button or a slider; key-ups go on, or a key held on the way in would stay down)
    const keys = (e: KeyboardEvent): void => {
      e.stopImmediatePropagation()
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!e.repeat) close()
      } else if (e.key === 'Tab') {
        const all = [...el.querySelectorAll<HTMLElement>('button,input')].filter((b) => b.getClientRects().length && !(b as HTMLButtonElement).disabled)
        const at = all.indexOf(document.activeElement as HTMLElement)
        if (at < 0 || at === (e.shiftKey ? 0 : all.length - 1)) {
          e.preventDefault()
          all[e.shiftKey ? all.length - 1 : 0].focus()
        }
      }
    }
    window.addEventListener('keydown', keys, true)
    const off = store.onChange(paint)
    shut = (then = o.onClose) => {
      root = shut = null
      off()
      window.removeEventListener('keydown', keys, true)
      el.remove()
      if (focusWas instanceof HTMLElement && focusWas.isConnected) focusWas.focus({ preventScroll: true })
      then?.()
    }

    show(tab)
    paintKeys()
    paint()
    document.body.append(el)
    if (document.pointerLockElement) document.exitPointerLock()
    q(`[data-tab="${tab}"]`).focus({ preventScroll: true })
    return true
  }

  function close(): void {
    shut?.()
  }

  return {
    open,
    close,
    get isOpen() {
      return !!root
    },
  }
}
