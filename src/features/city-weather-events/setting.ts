// The switch: kept on the device, and shown in both of the game's settings (the panel's Display tab and the city drawer's
// Graphics tab). Neither has a place for a feature's own setting, so its row is put in as they open.
export const SETTING_KEY = 'elemental-bases-city-weather-v1'
export const NAME = 'Weather in your city'
const LINE = 'Ashfall, snow, golden dust or a leaf gale passes over now and then.'
const FEATURE = 'city-weather-events'

type Store = Pick<Storage, 'getItem' | 'setItem'>

export class WeatherSetting {
  private now = true
  private readonly storage: () => Store
  private readonly tell: (on: boolean) => void

  constructor(tell: (on: boolean) => void, storage: () => Store = () => localStorage) {
    this.tell = tell
    this.storage = storage
    try {
      this.now = this.storage().getItem(SETTING_KEY) !== 'off'
    } catch {
      // (no storage: it lasts as long as the page)
    }
  }

  get on(): boolean {
    return this.now
  }

  set(on: boolean): void {
    if (on === this.now) return
    this.now = on
    try {
      this.storage().setItem(SETTING_KEY, on ? 'on' : 'off')
    } catch {
      // (as above)
    }
    this.tell(on)
  }
}

/** Puts the row into either settings as they open; returns what stops that and takes the rows out. */
export function showSetting(setting: WeatherSetting): () => void {
  let rows: HTMLElement[] = []
  const row = (className: string, html: string): HTMLElement => {
    const el = document.createElement('label')
    el.className = className
    el.dataset.feature = FEATURE
    el.innerHTML = html
    // (a thumb's height; the panel's own rows are lower on a phone held sideways)
    el.style.minHeight = '44px'
    const input = el.querySelector('input')!
    input.checked = setting.on
    input.setAttribute('aria-label', NAME)
    input.addEventListener('change', () => setting.set(input.checked))
    rows.push(el)
    return el
  }
  /** The settings' own Reset puts this back too, as long as it means this row. */
  const reset = (button: Element | null, meant: () => boolean): void => button?.addEventListener('click', () => {
    if (!meant() || !rows.some((r) => r.isConnected)) return
    setting.set(true)
    for (const r of rows) r.querySelector('input')!.checked = true
  })
  const meet = (opened: Node): void => {
    if (!(opened instanceof HTMLElement)) return
    const panel = opened.id === 'ebs-settings-overlay'
    if (!panel && !opened.classList.contains('ebgq-root')) return
    rows = rows.filter((r) => r.isConnected)
    if (panel) {
      opened.querySelector('[data-setting="cinematic"]')?.after(row('ebs-setting ebs-toggle', `<span>${NAME}</span><input type="checkbox">`))
      // (its Reset does nothing but the moves while their tab is open)
      const moves = opened.querySelector('.ebs-tab[data-tab="moves"]')
      reset(opened.querySelector('.ebs-reset'), () => moves?.getAttribute('aria-selected') !== 'true')
    } else {
      opened.querySelector('#ebgq-graphics')?.append(row('ebgq-row ebgq-toggle', `<span><span class="ebgq-name">${NAME}</span><small>${LINE}</small></span><input type="checkbox" role="switch">`))
      reset(opened.querySelector('[data-do="reset"]'), () => true)
    }
  }
  const watch = new MutationObserver((changes) => {
    for (const c of changes) c.addedNodes.forEach(meet)
  })
  // (both are put on the page as the body's own children)
  watch.observe(document.body, { childList: true })
  for (const el of [...document.body.children]) meet(el)
  return () => {
    watch.disconnect()
    for (const r of rows) r.remove()
    rows = []
  }
}
