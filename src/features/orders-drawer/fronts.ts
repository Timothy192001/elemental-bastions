// The drawer laid over one battle. Orders go through the buttons that were there before, out of sight: so their cool-downs,
// the captain's voice, horns and banners stay as they are, and nothing about the fight is decided here.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'
import { PROBLEM_TEXT, type CommandId } from '../../bases/siege/commands/index.ts'
import { ORDERS } from '../../bases/siege/hud/index.ts'
import { OrdersDrawer, type Chip } from './drawer.ts'
import { DRAWER, NOT_YET, TILES, attackCommand, defendTile, giveDefend, giveRaid, raidTile, type TileId } from './rules.ts'

export interface Laid {
  /** the raid or the siege it lies over */
  readonly of: object
  readonly drawer: OrdersDrawer
  update(dt: number): void
  /** True: the key was for the drawer. */
  key(code: string): boolean
  dispose(): void
}

const digitOf = (code: string): number => Number(/^Digit([1-5])$/.exec(code)?.[1] ?? 0)

// ---- the raid on the base ----

/** The buttons the raid's drawer keeps, by where they are on the page. `phone`: a wide page still shows its own. */
const KEPT: readonly { id: string; at: string; label?: string; phone?: boolean }[] = [
  { id: 'portcullis', at: '.ebcw-gate [data-act=portcullis]', label: 'Portcullis' },
  { id: 'brace', at: '.ebcw-gate [data-act=brace]', label: 'Brace gate' },
  { id: 'drop', at: '.ebcw-gate [data-act=drop]' },
  { id: 'mend', at: '.ebrc-pill', label: 'Mend wall' },
  { id: 'own', at: '.ebga-own', label: 'My cannon' },
  { id: 'trap', at: '.ebsx-row [data-act=trap]', label: 'Lay a trap' },
  { id: 'shop', at: '.ebtx-open', label: 'Traps', phone: true },
  { id: 'sound', at: '.ebmx-open', label: 'Sound', phone: true },
  { id: 'outpost', at: '.ebct-views [data-do=outpost]', label: 'End raid', phone: true },
]

export function overRaid(raid: CityDefense): Laid | null {
  const theirs = raid.walls.hud?.root
  const page = theirs?.closest<HTMLElement>('.ebct-root')
  if (!theirs || !page) return null
  const find = (at: string): HTMLButtonElement | null => page.querySelector<HTMLButtonElement>(at)

  const send = (order: SoldierOrder): void => {
    const b = order === 'forward-sally' ? find('[data-army=charge]') : order === 'man-cannons' ? find('[data-army=hold]') : null
    const button = b ?? find(`.ebtc-pill[data-order=${order}]`)
    if (button) button.click()
    else raid.order(order)
    // (told no, the older bar opens to show how long: it is not seen)
    const bar = find('.ebtc-open[aria-expanded=true]')
    bar?.click()
  }
  const chips = (): Chip[] => {
    const phone = document.body.classList.contains('eb-phone')
    const out: Chip[] = []
    for (const k of KEPT) {
      const b = (!k.phone || phone) && find(k.at)
      // (the crew's button is hidden with the older bar's drawer, but it is always there to be pressed)
      if (!b || (b.hidden && k.id !== 'mend')) continue
      out.push({
        id: k.id, label: k.label ?? b.querySelector('span')?.textContent ?? '',
        pressed: b.hasAttribute('aria-pressed') && k.id !== 'outpost' ? b.getAttribute('aria-pressed') === 'true' : undefined,
        off: k.id === 'drop' && b.getAttribute('aria-disabled') === 'true',
      })
    }
    return out
  }
  const drawer = new OrdersDrawer('ebod-raid', {
    tiles: TILES.raid,
    standing: () => raidTile(raid.walls.order),
    give: (id) => giveRaid(raid, id, send),
    chips,
    press: (id) => find(KEPT.find((k) => k.id === id)!.at)?.click(),
    opened: (on) => page.classList.toggle('ebod-out', on),
  })
  page.append(drawer.root)
  page.classList.add('ebod-on')
  const clear = (): boolean => !theirs.hasAttribute('data-off') && !document.querySelector('.ebst-root:not([hidden])')
  const live = (): boolean => !raid.raid.over && clear()
  let seen = true
  let wait = 0
  return {
    of: raid,
    drawer,
    update(dt) {
      // (the page is searched a few times a second, not every frame)
      if ((wait -= dt) <= 0) {
        wait = DRAWER.every
        seen = clear()
      }
      const on = seen && !raid.raid.over
      if (drawer.root.hidden === on) {
        drawer.root.hidden = !on
        if (!on) drawer.toggle(false)
      }
      if (on) drawer.update(dt)
    },
    key(code) {
      if (!live()) return false
      const n = digitOf(code)
      if (n) return drawer.digit(n)
      if (code === 'KeyQ') drawer.button()
      else if (code === 'Escape' && drawer.isOpen) drawer.toggle(false)
      else return false
      return true
    },
    dispose() {
      page.classList.remove('ebod-on', 'ebod-out')
      drawer.dispose()
    },
  }
}

// ---- a base siege ----

/** The keys of the siege HUD's own squads and roads: they bring that view with them. */
const FULL_KEYS = ['KeyI', 'BracketLeft', 'BracketRight', 'Backslash']

export function overSiege(match: SiegeMatch): Laid | null {
  const page = document.querySelector<HTMLElement>('.ebsg-root')
  const column = page?.querySelector<HTMLElement>('.ebsg-left')
  if (!page || !column) return null
  const attack = match.o.player !== 'defender'
  let last: TileId | null = null

  const command = (id: CommandId): string | null => {
    // inside the walls an order is a place to go; the siege HUD's wheel has only two of them there
    if (match.stage === 'inner' && !ORDERS[id].inside) {
      const r = match.command({ command: id })
      return r.ok ? null : PROBLEM_TEXT[r.reason]
    }
    const opener = page.querySelector<HTMLButtonElement>('.ebsg-order')
    const wheel = page.querySelector<HTMLElement>('.ebsg-wheel')
    const spoke = page.querySelector<HTMLButtonElement>(`.ebsg-ring [aria-label="${ORDERS[id].name}"]`)
    if (!opener || !wheel || !spoke) return 'Not now.'
    if (wheel.hidden) opener.click()
    if (wheel.hidden) return 'Not now.'
    spoke.click()
    if (wheel.hidden) return null
    const why = wheel.querySelector('.ebsg-mid')?.textContent || NOT_YET
    opener.click()
    return why
  }
  const full = (on: boolean): void => {
    // (whoever was picked there is let go: the drawer's orders are for everybody)
    if (!on) for (const b of page.querySelectorAll<HTMLButtonElement>(':is(.ebsg-card,.ebsg-trap)[aria-pressed=true]')) b.click()
    page.classList.toggle('ebod-full', on)
  }
  const drawer = new OrdersDrawer('ebod-siege', {
    tiles: attack ? TILES.attack : TILES.defend,
    standing: () => (attack ? last : defendTile(match)),
    give(id) {
      if (!attack) return giveDefend(match, id)
      // (inside, there is no side road left: they spread out over what is still to be taken)
      const no = command(match.stage === 'inner' && id === 'flank' ? 'scatter' : attackCommand(id, match))
      if (no === null) last = id
      return no
    },
    chips: () => FULL_CHIP,
    press: () => full(true),
    other: { on: () => page.classList.contains('ebod-full'), close: () => full(false) },
  })
  column.prepend(drawer.root)
  page.classList.add('ebod-on')
  return {
    of: match,
    drawer,
    update(dt) {
      if (page.hidden) drawer.toggle(false)
      else drawer.update(dt)
    },
    key(code) {
      if (page.hidden) return false
      const other = page.classList.contains('ebod-full')
      if (FULL_KEYS.includes(code) && !other) {
        drawer.toggle(false)
        full(true)
        return false
      }
      if (drawer.isOpen && digitOf(code)) return drawer.digit(digitOf(code))
      if (code === 'KeyO' && !other) drawer.button()
      else if (code === 'Escape' && drawer.isOpen) drawer.toggle(false)
      else if (code === 'Escape' && other && page.querySelector<HTMLElement>('.ebsg-wheel')?.hidden) full(false)
      else return false
      return true
    },
    dispose() {
      page.classList.remove('ebod-on', 'ebod-full')
      drawer.dispose()
    },
  }
}

const FULL_CHIP: readonly Chip[] = [{ id: 'full', label: 'Squad by squad', wide: true }]
