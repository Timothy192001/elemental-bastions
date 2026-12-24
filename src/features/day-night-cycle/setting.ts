// The switch: kept on the device, and shown in both of the game's settings (the panel's Display tab and the city drawer's
// Graphics tab). Neither has a place for a feature's own setting, so its row is put in as they open.
export const SETTING_KEY = 'elemental-bases-day-cycle-v1'
export const NAME = 'Day and night in your city'
const LINE = 'The hours pass as you walk. Torches and windows light up at dusk.'

type Store = Pick<Storage, 'getItem' | 'setItem'>

export class DaySetting {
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
export function showSetting(setting: DaySetting): () => void {
  let rows: HTMLElement[] = []
  let gone = false
  const paint = (): void => {
    rows = rows.filter((r) => r.isConnected)
    for (const r of rows) r.querySelector('input')!.checked = setting.on
  }
  const choose = (on: boolean): void => {
    if (gone) return
    setting.set(on)
    paint()
  }
  /** `reset`: that settings' own button, and whether it means this row now. */
  const row = (className: string, html: string, reset: Element | null, meant: () => boolean): HTMLElement => {
    const el = document.createElement('label')
    el.className = className
    el.dataset.feature = 'day-night-cycle'
    el.innerHTML = html
    // (a thumb's height; the panel's own rows are lower on a phone held sideways)
    el.style.minHeight = '44px'
    const input = el.querySelector('input')!
    input.checked = setting.on
    input.setAttribute('aria-label', NAME)
    input.addEventListener('change', () => choose(input.checked))
    reset?.addEventListener('click', () => {
      if (meant()) choose(true)
    })
    rows.push(el)
    return el
  }
  const meet = (opened: Node): void => {
    if (!(opened instanceof HTMLElement)) return
    if (opened.id === 'ebs-settings-overlay') {
      // (its Reset does nothing but the moves while their tab is open)
      const moves = opened.querySelector('.ebs-tab[data-tab="moves"]')
      opened.querySelector('[data-setting="cinematic"]')?.after(row('ebs-setting ebs-toggle', `<span>${NAME}</span><input type="checkbox">`,
        opened.querySelector('.ebs-reset'), () => moves?.getAttribute('aria-selected') !== 'true'))
    } else if (opened.classList.contains('ebgq-root')) {
      opened.querySelector('#ebgq-graphics')?.append(row('ebgq-row ebgq-toggle', `<span><span class="ebgq-name">${NAME}</span><small>${LINE}</small></span><input type="checkbox" role="switch">`,
        opened.querySelector('[data-do="reset"]'), () => true))
    }
  }
  const watch = new MutationObserver((changes) => {
    for (const c of changes) c.addedNodes.forEach(meet)
  })
  // (both are put on the page as the body's own children)
  watch.observe(document.body, { childList: true })
  for (const el of document.body.children) meet(el)
  return () => {
    gone = true
    watch.disconnect()
    for (const r of rows) r.remove()
  }
}
