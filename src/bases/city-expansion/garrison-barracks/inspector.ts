// The Squad Inspector (prefix `ebgb-`): a sheet at the side (at the bottom on an upright phone) that leaves the courtyard in
// view, so the squad you look at is the one standing there. It keeps nothing but which squad and which page is open; every
// change goes out through a callback and comes back with the next `read`.
import { FACTION_COLORS, FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { clothAt, emblemAt, paintBanner, patternAt } from './colors.ts'
import {
  BANNER_CUTS, BANNER_EMBLEMS, BANNER_PATTERNS, DYES, GEAR_SLOTS, KINDS, MAX_GEAR_TIER, POSTS, POST_NAMES, SQUAD_STATS,
  bannerReads, deployment, gearCost, squadStats, squadsOf, upgradeBlock,
  type BannerCut, type BannerDesign, type BannerEmblem, type BannerPattern, type GarrisonBook, type GearSlot, type GearTier, type Post, type Squad, type SquadId, type SquadStat, type UpgradeBlock,
} from './rules.ts'

export type InspectorPage = 'gear' | 'banner' | 'orders'
const PAGES: readonly (readonly [InspectorPage, string])[] = [['gear', 'Gear'], ['banner', 'Banner'], ['orders', 'Orders']]

export interface SquadInspectorOptions {
  /** The book now; asked a few times a second while open. */
  read: () => GarrisonBook
  onUpgrade: (id: SquadId, slot: GearSlot) => void
  onBanner: (id: SquadId, part: Partial<BannerDesign>) => void
  onAssign: (id: SquadId, post: Post) => void
  /** Another squad is looked at. */
  onSelect?: (id: SquadId) => void
  onClose?: () => void
  /** Where the sheet goes; the page's body by default. */
  parent?: HTMLElement
}

export interface SquadInspectorUI {
  readonly isOpen: boolean
  /** The squad being looked at. */
  readonly selected: SquadId | null
  open(id?: SquadId | null, page?: InspectorPage): void
  close(): void
  /** Once a frame while open: notices what changed in the book. */
  update(dt: number): void
  dispose(): void
}

const CSS = `
.ebgb-root{position:fixed;z-index:40;inset:0 0 0 auto;width:min(430px,56vw);box-sizing:border-box;display:flex;flex-direction:column;color:#efe7d6;
  background:linear-gradient(90deg,rgba(18,17,16,.88),rgba(18,17,16,.97) 12%);border-left:2px solid var(--ebgb-c);
  font:14px/1.35 "Avenir Next","Segoe UI",system-ui,sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  padding:max(10px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) 16px}
.ebgb-root *{box-sizing:border-box}
.ebgb-root[hidden],.ebgb-root [hidden]{display:none!important}
.ebgb-root h2,.ebgb-root h3{margin:0;font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600;line-height:1.15}
.ebgb-root h2{font-size:20px}
.ebgb-root h3{font-size:16px}
.ebgb-root p{margin:0;color:#c9bfa9}
.ebgb-root button{min-height:44px;border-radius:8px;font:600 14px/1.15 "Avenir Next","Segoe UI",system-ui,sans-serif;color:inherit;cursor:pointer;touch-action:manipulation}
.ebgb-root button:focus-visible{outline:2px solid #fff3d6;outline-offset:2px}
.ebgb-num{font-variant-numeric:tabular-nums;font-weight:600}
.ebgb-head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 12px;align-items:center}
.ebgb-purse{display:flex;gap:14px}
.ebgb-purse span:first-child{color:#f0cd72}
.ebgb-purse span:last-child{color:#b9d4f4}
.ebgb-quiet{padding:0 14px;border:1px solid rgba(239,231,214,.34);background:transparent;grid-column:2;grid-row:1/3}
.ebgb-squads{display:flex;gap:6px;margin:8px -4px 0;padding:4px;overflow-x:auto;scrollbar-width:none;flex:none;overscroll-behavior:contain}
.ebgb-squads::-webkit-scrollbar{display:none}
.ebgb-squads button{flex:1 0 auto;min-width:86px;display:grid;grid-template-columns:auto 1fr;gap:0 8px;align-items:center;text-align:left;padding:5px 9px 5px 6px;
  border:1px solid rgba(239,231,214,.2);background:rgba(239,231,214,.05);font-size:12.5px}
.ebgb-squads button[aria-pressed=true]{border-color:var(--ebgb-c);background:rgba(239,231,214,.15)}
.ebgb-squads canvas{grid-row:1/3;width:17px;height:34px}
.ebgb-squads small{font-weight:500;font-size:11.5px;color:#c9bfa9}
.ebgb-who{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:1px 12px;align-items:baseline;margin-top:8px}
.ebgb-who p{grid-column:1/3;font-size:13px}
.ebgb-tabs{display:grid;grid-template-columns:repeat(3,1fr);margin-top:4px;border-bottom:1px solid rgba(239,231,214,.2);flex:none}
.ebgb-tabs button{border:0;border-radius:0;background:transparent;color:#b9ae98;border-bottom:3px solid transparent}
.ebgb-tabs button[aria-selected=true]{color:#fff6e2;border-color:var(--ebgb-c)}
.ebgb-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;padding:0 2px 6px}
.ebgb-stats{display:grid;grid-template-columns:1fr 1fr;gap:5px 16px;padding:9px 0 3px}
.ebgb-stat{display:grid;grid-template-columns:62px 1fr 24px;gap:7px;align-items:center;font-size:12.5px;color:#c9bfa9}
.ebgb-stat b{text-align:right;color:#efe7d6;font-variant-numeric:tabular-nums}
.ebgb-track{position:relative;height:6px;border-radius:3px;overflow:hidden;background:rgba(239,231,214,.14)}
.ebgb-track i{position:absolute;inset:0;transform-origin:0 50%;background:var(--ebgb-c)}
.ebgb-track i:first-child{background:#fff3d6;opacity:.75}
.ebgb-gear{display:grid;grid-template-columns:minmax(0,1fr) 116px;gap:1px 12px;align-items:center;padding:9px 0;border-top:1px solid rgba(239,231,214,.13)}
.ebgb-gear button{grid-column:2;grid-row:1/4;padding:5px 8px;border:0;background:var(--ebgb-c);color:#14110e;min-height:50px}
.ebgb-gear button small{display:block;font-weight:600;font-size:12px}
.ebgb-gear button[aria-disabled=true]{background:rgba(239,231,214,.13);color:#b8ad96;cursor:default}
.ebgb-pips{display:flex;gap:4px;margin:3px 0}
.ebgb-pips i{width:20px;height:5px;border-radius:2px;background:rgba(239,231,214,.17)}
.ebgb-pips i.on{background:var(--ebgb-c)}
.ebgb-gear p{font-size:12.5px;line-height:1.25}
.ebgb-dress{display:grid;grid-template-columns:auto minmax(0,1fr);gap:0 14px;padding-top:9px}
.ebgb-dress>canvas{width:92px;height:184px;position:sticky;top:0;filter:drop-shadow(0 3px 7px rgba(0,0,0,.5))}
.ebgb-pick{margin-bottom:8px}
.ebgb-pick>span{display:block;font-size:12.5px;color:#c9bfa9;margin-bottom:2px}
.ebgb-pick>div{display:flex;flex-wrap:wrap;gap:2px}
.ebgb-root .ebgb-dye{width:44px;min-height:44px;padding:5px;border:0;background:transparent}
.ebgb-dye i{display:block;width:100%;height:34px;border-radius:7px;border:1px solid rgba(255,255,255,.22)}
.ebgb-dye[aria-pressed=true] i{box-shadow:0 0 0 2px #181716,0 0 0 4px #fff3d6}
.ebgb-root .ebgb-shape{width:44px;padding:0;display:grid;place-items:center;border:1px solid rgba(239,231,214,.17);background:rgba(239,231,214,.05)}
.ebgb-shape canvas{width:30px;height:30px}
.ebgb-shape.tall canvas{width:19px;height:38px}
.ebgb-shape[aria-pressed=true]{border-color:#fff3d6;background:rgba(239,231,214,.2)}
.ebgb-orders{display:grid;gap:7px;padding-top:9px}
.ebgb-root .ebgb-post{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:0 9px;align-items:center;text-align:left;padding:7px 12px;border:1px solid rgba(239,231,214,.2);background:rgba(239,231,214,.05)}
.ebgb-post[aria-checked=true]{border-color:var(--ebgb-c);background:rgba(239,231,214,.14)}
.ebgb-post u{grid-row:1/3;width:18px;height:18px;border-radius:50%;border:2px solid rgba(239,231,214,.5)}
.ebgb-post[aria-checked=true] u{border-color:var(--ebgb-c);background:radial-gradient(circle,var(--ebgb-c) 0 45%,transparent 52%)}
.ebgb-post small{font-weight:500;font-size:12.5px;color:#c9bfa9}
.ebgb-post b{grid-row:1/3;grid-column:3;text-align:right;font-variant-numeric:tabular-nums}
.ebgb-say{min-height:1.35em;font-size:13px;color:#e4cf9f!important}
@media (max-height:440px){
  .ebgb-root{width:min(424px,53vw)}
  .ebgb-root h2{font-size:17px}
  .ebgb-squads{margin-top:3px}
  .ebgb-squads button{min-width:0;padding:3px 7px 3px 5px}
  .ebgb-who{margin-top:3px}
  .ebgb-who p{display:none}
  .ebgb-tabs{margin-top:0}
  .ebgb-gear{padding:7px 0}
  .ebgb-dress>canvas{width:78px;height:156px}
  .ebgb-orders{gap:5px;padding-top:6px}
}
@media (orientation:portrait) and (max-width:760px){
  .ebgb-root{inset:auto 0 0 0;width:auto;height:60vh;height:60dvh;border-left:0;border-top:2px solid var(--ebgb-c);border-radius:14px 14px 0 0;
    background:rgba(18,17,16,.96);padding:12px max(14px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))}
}
`

const SLOT_NAMES: Readonly<Record<GearSlot, string>> = { weapon: 'Weapons', armor: 'Armor' }
const STAT_NAMES: Readonly<Record<SquadStat, string>> = { attack: 'Attack', defense: 'Defense', siege: 'Siege', pace: 'Pace' }
const PATTERN_NAMES: Readonly<Record<BannerPattern, string>> = { plain: 'Bordered', halves: 'Halves', band: 'Band', chevron: 'Chevron', quarters: 'Quarters', stripes: 'Stripes' }
const EMBLEM_NAMES: Readonly<Record<BannerEmblem, string>> = { sigil: 'Faction sign', spear: 'Crossed spears', focus: 'Focus stone', tower: 'Tower', maul: 'Maul', star: 'Star', moon: 'Moon', feather: 'Feather' }
const CUT_NAMES: Readonly<Record<BannerCut, string>> = { straight: 'Straight hem', swallow: 'Swallowtail', point: 'Pointed hem' }
const POST_BRIEF: Readonly<Record<Post, string>> = {
  reserve: 'Ready for either.',
  wall: 'Meets the next assault.',
  attack: 'Marches on the next siege.',
}
const WHY: Readonly<Record<UpgradeBlock, string>> = {
  squad: '', empty: 'Nobody to wear it', best: 'Finest made', smithy: 'Needs a better smithy', gold: 'Not enough gold', essence: 'Not enough essence',
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}
function button(cls: string, text: string, act: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', act)
  return b
}
/** Only touches the page when the words change: this runs while a game is being drawn. */
const say = (e: HTMLElement, text: string): void => void (e.textContent !== text && (e.textContent = text))
const set = (e: HTMLElement, name: string, v: string): void => void (e.getAttribute(name) !== v && e.setAttribute(name, v))

/** Draw a design on a canvas (again only when it changed). */
function drawBanner(c: HTMLCanvasElement, d: BannerDesign, faction: FactionId, width: number): void {
  const key = JSON.stringify([d, faction])
  if (c.dataset.key === key) return
  c.dataset.key = key
  const p = paintBanner(d, faction, width)
  c.width = p.width
  c.height = p.height
  const image = new ImageData(p.width, p.height)
  for (let y = 0; y < p.height; y++) image.data.set(p.color.subarray(y * p.width * 4, (y + 1) * p.width * 4), (p.height - 1 - y) * p.width * 4)
  c.getContext('2d')?.putImageData(image, 0, 0)
}
function drawEmblem(c: HTMLCanvasElement, id: BannerEmblem, faction: FactionId): void {
  const n = 60
  c.width = c.height = n
  const image = new ImageData(n, n)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) image.data.set([239, 231, 214, Math.round(255 * emblemAt(id, faction, ((x + 0.5) / n) * 2.2 - 1.1, 1.1 - ((y + 0.5) / n) * 2.2))], (y * n + x) * 4)
  c.getContext('2d')?.putImageData(image, 0, 0)
}

function drawCut(c: HTMLCanvasElement, d: BannerDesign, solid: boolean): void {
  const w = (c.width = 38)
  const h = (c.height = 76)
  const image = new ImageData(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w
    const v = 1 - (y + 0.5) / h
    const k = solid ? 1 : 0.3 + 0.7 * patternAt(d, u, v)
    image.data.set([239, 231, 214, Math.round(235 * k * clothAt(d, u, v))], (y * w + x) * 4)
  }
  c.getContext('2d')?.putImageData(image, 0, 0)
}

export function createSquadInspectorUI(options: SquadInspectorOptions): SquadInspectorUI {
  const { read } = options
  const faction = read().garrison.faction
  let selected: SquadId | null = null
  let page: InspectorPage = 'gear'
  let shown = false
  let since = 0
  let back: Element | null = null

  const style = make('style')
  style.textContent = CSS
  document.head.append(style)
  const root = make('section', 'ebgb-root')
  root.hidden = true
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Squad Inspector')
  root.style.setProperty('--ebgb-c', hex(faction === 'stone' ? 0x86c46f : faction === 'flame' ? 0xf0703c : faction === 'tide' ? 0x6cbbe8 : FACTION_COLORS.gale.main))

  // ---- head ----
  const head = make('div', 'ebgb-head')
  const purse = make('div', 'ebgb-purse ebgb-num')
  const gold = make('span')
  const essence = make('span')
  purse.append(gold, essence)
  head.append(make('h2', '', `${FACTION_NAMES[faction]} Barracks`), button('ebgb-quiet', 'Close', () => close()), purse)

  const strip = make('div', 'ebgb-squads')
  strip.setAttribute('role', 'group')
  strip.setAttribute('aria-label', 'Squads')
  const chips = new Map<SquadId, { button: HTMLButtonElement; flag: HTMLCanvasElement; name: HTMLElement; note: HTMLElement }>()

  const who = make('div', 'ebgb-who')
  const name = make('h3')
  const power = make('span', 'ebgb-num')
  const brief = make('p')
  who.append(name, power, brief)

  const tabs = make('div', 'ebgb-tabs')
  tabs.setAttribute('role', 'tablist')
  const pages = {} as Record<InspectorPage, { tab: HTMLButtonElement; body: HTMLElement }>
  const body = make('div', 'ebgb-body')
  for (const [id, label] of PAGES) {
    const tab = button('', label, () => turnTo(id))
    tab.setAttribute('role', 'tab')
    const panel = make('div')
    panel.setAttribute('role', 'tabpanel')
    panel.setAttribute('aria-label', label)
    pages[id] = { tab, body: panel }
    tabs.append(tab)
    body.append(panel)
  }
  const status = make('p', 'ebgb-say')
  status.setAttribute('role', 'status')

  // ---- gear ----
  const stats = make('div', 'ebgb-stats')
  const bars = {} as Record<SquadStat, { now: HTMLElement; next: HTMLElement; value: HTMLElement }>
  for (const s of SQUAD_STATS) {
    const row = make('div', 'ebgb-stat')
    const track = make('div', 'ebgb-track')
    const next = make('i')
    const now = make('i')
    track.append(next, now)
    const value = make('b')
    row.append(make('span', '', STAT_NAMES[s]), track, value)
    stats.append(row)
    bars[s] = { now, next, value }
  }
  pages.gear.body.append(stats)
  let looking: GearSlot | null = null
  const slots = {} as Record<GearSlot, { name: HTMLElement; pips: HTMLElement[]; next: HTMLElement; buy: HTMLButtonElement; label: HTMLElement; price: HTMLElement }>
  for (const slot of GEAR_SLOTS) {
    const row = make('div', 'ebgb-gear')
    const title = make('h3')
    const pipRow = make('div', 'ebgb-pips')
    const pips = Array.from({ length: MAX_GEAR_TIER }, () => make('i'))
    pipRow.append(...pips)
    const next = make('p')
    const buy = button('', '', () => upgrade(slot))
    const label = make('span')
    const price = make('small', 'ebgb-num')
    buy.append(label, price)
    // what it would give shows on the bars while the button is under the hand
    for (const e of ['pointerenter', 'focus']) buy.addEventListener(e, () => { looking = slot; refresh() })
    for (const e of ['pointerleave', 'blur']) buy.addEventListener(e, () => { looking = null; refresh() })
    row.append(title, buy, pipRow, next)
    pages.gear.body.append(row)
    slots[slot] = { name: title, pips, next, buy, label, price }
  }

  // ---- banner ----
  const dress = make('div', 'ebgb-dress')
  const preview = make('canvas')
  preview.setAttribute('role', 'img')
  const picks = make('div')
  dress.append(preview, picks)
  pages.banner.body.append(dress)
  const marks: (() => void)[] = []
  const picker = (label: string): HTMLElement => {
    const box = make('div', 'ebgb-pick')
    const row = make('div')
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', label)
    box.append(make('span', '', label), row)
    picks.append(box)
    return row
  }
  const now = (): Squad | null => squadsOf(read()).find((s) => s.id === selected) ?? null
  const choice = (row: HTMLElement, cls: string, label: string, part: Partial<BannerDesign>, face: HTMLElement): void => {
    const b = button(cls, '', () => {
      if (!selected) return
      options.onBanner(selected, part)
      refresh()
      const s = now()
      say(status, s && !bannerReads(s.banner) ? 'The emblem is the colour of the cloth: it will not be seen.' : '')
    })
    b.setAttribute('aria-label', label)
    b.title = label
    b.append(face)
    row.append(b)
    const [key, value] = Object.entries(part)[0]
    marks.push(() => set(b, 'aria-pressed', String(current?.banner[key as keyof BannerDesign] === value)))
  }
  for (const [label, key] of [['Cloth', 'field'], ['Second colour', 'second'], ['Emblem colour', 'mark']] as const) {
    const row = picker(label)
    DYES.forEach((dye, i) => {
      const face = make('i')
      face.style.background = hex(dye.color)
      choice(row, 'ebgb-dye', dye.name, { [key]: i }, face)
    })
  }
  const emblems = picker('Emblem')
  for (const id of BANNER_EMBLEMS) {
    const c = make('canvas')
    drawEmblem(c, id, faction)
    choice(emblems, 'ebgb-shape', EMBLEM_NAMES[id], { emblem: id }, c)
  }
  // (only the shapes: what colours they come in is chosen above)
  const plainFace = (d: Partial<BannerDesign>): HTMLCanvasElement => {
    const c = make('canvas')
    drawCut(c, { field: 0, second: 0, mark: 0, pattern: 'plain', emblem: 'sigil', cut: 'straight', ...d }, !d.pattern)
    return c
  }
  const patterns = picker('Pattern')
  for (const id of BANNER_PATTERNS) choice(patterns, 'ebgb-shape tall', PATTERN_NAMES[id], { pattern: id }, plainFace({ pattern: id }))
  const cuts = picker('Hem')
  for (const id of BANNER_CUTS) choice(cuts, 'ebgb-shape tall', CUT_NAMES[id], { cut: id }, plainFace({ cut: id }))

  // ---- orders ----
  const orders = make('div', 'ebgb-orders')
  orders.setAttribute('role', 'radiogroup')
  orders.setAttribute('aria-label', 'Where this squad is posted')
  const posts = {} as Record<Post, { button: HTMLButtonElement; note: HTMLElement; total: HTMLElement }>
  for (const post of ['wall', 'attack', 'reserve'] as const) {
    const b = button('ebgb-post', '', () => {
      if (!selected) return
      options.onAssign(selected, post)
      refresh()
      const s = now()
      if (s) say(status, post === 'reserve' ? `${s.name} stand down.` : `${s.name} go to the ${POST_NAMES[post]}.`)
    })
    b.setAttribute('role', 'radio')
    const note = make('small')
    const total = make('b')
    b.append(make('u'), make('span', '', POST_NAMES[post]), total, note)
    orders.append(b)
    posts[post] = { button: b, note, total }
  }
  // (a radio group: the arrows go through it)
  orders.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    const list = [...orders.querySelectorAll('button')]
    list[(list.indexOf(document.activeElement as HTMLButtonElement) + step + list.length) % list.length]?.focus()
    e.preventDefault()
  })
  pages.orders.body.append(orders)

  root.append(head, strip, who, tabs, body, status)
  ;(options.parent ?? document.body).append(root)
  // nothing done here reaches the yard behind
  for (const e of ['pointerdown', 'mousedown', 'touchstart', 'wheel', 'click'] as const) root.addEventListener(e, (x) => x.stopPropagation(), { passive: true })

  let current: Squad | null = null

  function chipFor(s: Squad): void {
    if (chips.has(s.id)) return
    const b = button('', '', () => select(s.id))
    const flag = make('canvas')
    const label = make('span')
    const note = make('small')
    b.append(flag, label, note)
    chips.set(s.id, { button: b, flag, name: label, note })
  }

  function refresh(): void {
    const book = read()
    const all = squadsOf(book)
    if (!all.some((s) => s.id === selected)) selected = all[0].id
    current = all.find((s) => s.id === selected)!
    const s = current
    say(gold, `${Math.floor(book.resources.gold)} gold`)
    say(essence, `${Math.floor(book.resources.essence)} essence`)

    for (const [id, c] of chips) if (!all.some((x) => x.id === id)) {
      c.button.remove()
      chips.delete(id)
    }
    all.forEach((x, i) => {
      chipFor(x)
      const c = chips.get(x.id)!
      if (strip.children[i] !== c.button) strip.insertBefore(c.button, strip.children[i] ?? null)
      const { one } = KINDS[x.kind]
      const several = all.filter((y) => y.kind === x.kind).length > 1
      say(c.name, `${one.split(' ')[0]}${several ? ` ${x.index + 1}` : ''}`)
      say(c.note, x.size ? `${x.size} ${x.post === 'wall' ? 'on wall' : x.post === 'attack' ? 'to attack' : 'ready'}` : 'empty')
      set(c.button, 'aria-pressed', String(x.id === selected))
      set(c.button, 'aria-label', `${x.name}, ${plural(x.size, 'soldier')}, ${POST_NAMES[x.post]}`)
      drawBanner(c.flag, x.banner, faction, 34)
    })

    say(name, s.name)
    say(power, s.size ? `${plural(s.size, 'soldier')}, power ${s.power}` : 'No soldiers yet')
    say(brief, KINDS[s.kind].brief)
    for (const [id] of PAGES) {
      set(pages[id].tab, 'aria-selected', String(id === page))
      pages[id].body.hidden = id !== page
    }
    if (page === 'gear') gearPage(book, s)
    else if (page === 'banner') {
      drawBanner(preview, s.banner, faction, 184)
      set(preview, 'aria-label', `Banner of the ${s.name}: ${DYES[s.banner.field].name}, ${EMBLEM_NAMES[s.banner.emblem]}`)
      for (const m of marks) m()
    } else ordersPage(book, s)
  }

  function gearPage(book: GarrisonBook, s: Squad): void {
    const up = looking && s[looking] < MAX_GEAR_TIER ? squadStats(s.kind, (s.weapon + (looking === 'weapon' ? 1 : 0)) as GearTier, (s.armor + (looking === 'armor' ? 1 : 0)) as GearTier) : s.stats
    for (const k of SQUAD_STATS) {
      const b = bars[k]
      b.now.style.transform = `scaleX(${Math.min(s.stats[k], up[k]) / 100})`
      b.next.style.transform = `scaleX(${Math.max(s.stats[k], up[k]) / 100})`
      say(b.value, String(up[k]))
    }
    for (const slot of GEAR_SLOTS) {
      const row = slots[slot]
      const def = KINDS[s.kind]
      const tier = s[slot]
      say(row.name, def.gear[slot][tier - 1])
      row.pips.forEach((p, i) => p.classList.toggle('on', i < tier))
      const why = upgradeBlock(book, s.id, slot)
      if (tier >= MAX_GEAR_TIER) {
        say(row.next, `${SLOT_NAMES[slot]}, tier ${tier}.`)
        say(row.label, WHY.best)
        say(row.price, '')
      } else {
        const gain = Object.entries(def.gain[slot]).map(([k, n]) => `${STAT_NAMES[k as SquadStat]} ${n > 0 ? '+' : '\u2212'}${Math.abs(n)}`).join(', ')
        say(row.next, `Next: ${(def.gear[slot] as readonly string[])[tier]}. ${gain}`)
        const cost = gearCost(slot, tier + 1)
        say(row.label, why && why !== 'squad' ? WHY[why] : 'Upgrade')
        say(row.price, `${cost.gold} gold, ${cost.essence} ess.`)
      }
      // not `disabled`: that would throw the focus off a button the moment the gold runs out
      set(row.buy, 'aria-disabled', String(why !== null))
      set(row.buy, 'aria-label', `${SLOT_NAMES[slot]}: ${row.label.textContent}${row.price.textContent ? `, ${row.price.textContent}` : ''}`)
    }
  }

  function ordersPage(book: GarrisonBook, s: Squad): void {
    const all = deployment(book)
    for (const post of POSTS) {
      const p = posts[post]
      const on = s.post === post
      set(p.button, 'aria-checked', String(on))
      p.button.tabIndex = on ? 0 : -1
      say(p.note, KINDS[s.kind].best === post ? `${POST_BRIEF[post]} Best here.` : POST_BRIEF[post])
      say(p.total, all[post].soldiers ? `${all[post].soldiers} there, power ${all[post].power}` : 'Nobody')
    }
  }

  function upgrade(slot: GearSlot): void {
    if (!selected) return
    const why = upgradeBlock(read(), selected, slot)
    if (why) {
      say(status, WHY[why])
      return
    }
    options.onUpgrade(selected, slot)
    refresh()
    const s = now()
    if (s) say(status, `${s.name} now carry the ${KINDS[s.kind].gear[slot][s[slot] - 1]}.`.replace('carry', slot === 'armor' ? 'wear' : 'carry'))
  }

  function select(id: SquadId): void {
    if (selected !== id) {
      selected = id
      say(status, '')
      options.onSelect?.(id)
    }
    refresh()
    const chip = chips.get(id)?.button
    // (not scrollIntoView: that would move the page behind as well)
    if (chip) strip.scrollLeft = chip.offsetLeft - strip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2
  }

  function turnTo(to: InspectorPage): void {
    page = to
    body.scrollTop = 0
    say(status, '')
    refresh()
  }

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      close()
      return
    }
    // keys meant for a button here do not also walk the player about
    if (root.contains(document.activeElement) && e.key !== 'Tab') {
      const at = document.activeElement
      if (e.key.startsWith('Arrow') && at && !orders.contains(at)) e.stopImmediatePropagation()
    }
  }

  function open(id?: SquadId | null, at?: InspectorPage): void {
    if (at) page = at
    if (!shown) {
      shown = true
      back = document.activeElement
      root.hidden = false
      document.addEventListener('keydown', onKey, true)
      say(status, '')
    }
    const want = id ?? selected ?? squadsOf(read())[0].id
    selected = null
    select(want)
    chips.get(want)?.button.focus({ preventScroll: true })
  }

  function close(): void {
    if (!shown) return
    shown = false
    looking = null
    root.hidden = true
    document.removeEventListener('keydown', onKey, true)
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true })
    options.onClose?.()
  }

  return {
    get isOpen() { return shown },
    get selected() { return selected },
    open,
    close,
    update(dt) {
      if (!shown) return
      since += dt
      if (since < 0.25) return
      since = 0
      refresh()
    },
    dispose() {
      close()
      root.remove()
      style.remove()
    },
  }
}
