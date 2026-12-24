// The Training Yard's panel (prefix `ebty-`): a sheet at the side (at the bottom on an upright phone) that leaves the yard
// in view, so the drill you pay for is the one you watch. It holds no state of its own beyond which tab is open.
import { FACTION_COLORS, FACTION_NAMES, type Resources } from '../../core/index.ts'
import { MASTERY, levelProgress, skillPoints, xpToNext } from '../../progression/mastery/index.ts'
import {
  TRAINING, cancelTraining, roomQueued, roomUsed, soldiersOf, timesLeft, trainBlock, trainShare, troopCount,
  type SoldierDef, type SoldierId, type TrainBlock,
} from '../../training/index.ts'
import {
  DRILLS, DRILL_IDS, YARD, drillBlock, drillCost, drillLeft, drillPay, drillRank, drillShare, recruitSquad, squadCost, toNextRank, troopsReady,
  type DrillBlock, type DrillId, type DrillReport, type YardBook,
} from './rules.ts'

export type YardTab = 'drills' | 'recruit'

export interface YardPanelProps {
  /** The book now; asked a few times a second while open. */
  read: () => YardBook
  /** Orders go through the yard, so the soldiers outside hear them too. */
  onDrill: (id: DrillId) => void
  onStop: () => void
  onRecruit: (id: SoldierId, size: number) => void
  onCancel: (book: YardBook) => void
  onClose: () => void
  parent: HTMLElement
}

const CSS = `
.ebty-root{position:fixed;z-index:40;inset:0 0 0 auto;width:min(440px,56vw);box-sizing:border-box;display:flex;flex-direction:column;color:#f1e8d6;
  background:linear-gradient(90deg,rgba(17,15,13,.9),rgba(17,15,13,.97) 14%);border-left:2px solid var(--ebty-c);
  font:14px/1.35 "Avenir Next","Segoe UI",system-ui,sans-serif;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
  padding:max(10px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) 16px}
.ebty-root *{box-sizing:border-box}
.ebty-root[hidden],.ebty-root [hidden]{display:none!important}
.ebty-root h2,.ebty-root h3{margin:0;font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:600}
.ebty-root h2{font-size:21px;line-height:1.15}
.ebty-root h3{font-size:17px;line-height:1.2}
.ebty-root p{margin:0;color:#cdc2ab}
.ebty-num{font-variant-numeric:tabular-nums;font-weight:600}
.ebty-head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;align-items:center}
.ebty-purse{grid-column:1;display:flex;flex-wrap:wrap;gap:0 14px}
.ebty-purse span:first-child{color:#f0cd72}
.ebty-purse span:nth-child(2){color:#b9d4f4}
.ebty-root button{min-height:44px;border-radius:9px;font:600 14px/1.15 "Avenir Next","Segoe UI",system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.ebty-root button:focus-visible{outline:2px solid #fff3d6;outline-offset:2px}
.ebty-quiet{padding:0 14px;border:1px solid rgba(241,232,214,.34);background:transparent;color:inherit}
.ebty-head .ebty-quiet{grid-column:2;grid-row:1/3}
.ebty-go{padding:0 10px;border:0;background:var(--ebty-c);color:#14110e}
.ebty-go[aria-disabled=true]{background:rgba(241,232,214,.13);color:#b3a88f;cursor:default}
.ebty-hero{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:3px 10px;align-items:center;margin-top:8px}
.ebty-track{height:7px;border-radius:4px;overflow:hidden;background:rgba(241,232,214,.15)}
.ebty-fill{height:100%;background:var(--ebty-c);transform-origin:0 50%}
.ebty-now{margin-top:8px;padding:9px 11px;border-radius:9px;background:rgba(241,232,214,.09);display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:center}
.ebty-now .ebty-track{grid-column:1/3}
.ebty-now p{grid-column:1/3;color:#f1e8d6}
.ebty-tabs{display:grid;grid-template-columns:1fr 1fr;margin-top:8px;border-bottom:1px solid rgba(241,232,214,.2)}
.ebty-tabs button{border:0;border-radius:0;background:transparent;color:#b9ae96;border-bottom:3px solid transparent}
.ebty-tabs button[aria-selected=true]{color:#fff6e2;border-color:var(--ebty-c)}
.ebty-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin}
.ebty-row{display:grid;grid-template-columns:minmax(0,1fr) 112px;gap:2px 12px;align-items:center;padding:10px 0;border-bottom:1px solid rgba(241,232,214,.13)}
.ebty-row>.ebty-side{grid-column:2;grid-row:1/5;display:grid;gap:4px;text-align:center}
.ebty-row h3 span{margin-left:8px;font:600 12px/1 "Avenir Next","Segoe UI",system-ui,sans-serif;color:#cdc2ab}
.ebty-why{min-height:1.2em;font-size:12px;line-height:1.2;color:#d8b98f}
.ebty-price{font-size:13px;color:#e8dcc2!important}
.ebty-queue{margin:0;padding:0;list-style:none}
.ebty-queue li{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:4px 12px;align-items:center;padding:6px 0}
.ebty-queue .ebty-track{grid-column:1/3}
.ebty-queue .ebty-quiet{grid-column:3;grid-row:1/3}
.ebty-line{display:flex;justify-content:space-between;gap:12px;padding:10px 0 2px}
@media (max-height:440px){
  .ebty-root{width:min(430px,54vw)}
  .ebty-root h2{font-size:18px}
  .ebty-hero,.ebty-now,.ebty-tabs{margin-top:4px}
  .ebty-now{padding:5px 10px}
  .ebty-row{padding:7px 0}
}
@media (orientation:portrait) and (max-width:760px){
  .ebty-root{inset:auto 0 0 0;width:auto;height:62vh;height:62dvh;border-left:0;border-top:2px solid var(--ebty-c);border-radius:14px 14px 0 0;
    background:rgba(17,15,13,.96);padding:12px max(14px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left))}
}
`

const DRILL_WHY: Readonly<Record<DrillBlock, (id: DrillId) => string>> = {
  busy: () => 'Yard in use',
  soldiers: (id) => `Needs ${DRILLS[id].min} soldiers`,
  gold: () => 'Not enough gold',
  essence: () => 'Not enough essence',
}
const TRAIN_WHY: Readonly<Record<TrainBlock, string>> = {
  faction: 'Not your faction', queue: 'Queue is full', cap: 'No room in camp', gold: 'Not enough gold', essence: 'Not enough essence',
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`
const price = ({ gold, essence }: Readonly<Resources>): string => (essence ? `${gold} gold, ${essence} essence` : `${gold} gold`)
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

export function clockText(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

/** One line for a finished drill. */
export function reportText(r: DrillReport): string {
  const parts = [`${DRILLS[r.program].name} done: +${r.gain.xp} XP`]
  if (r.gain.skillPoints) parts.push(`+${plural(r.gain.skillPoints, 'Skill Point')}`)
  if (r.gain.levels) parts.push(`${r.gain.levels === 1 ? 'a level' : `${r.gain.levels} levels`} gained`)
  if (r.rankUp) parts.push(`rank ${r.rank} reached`)
  return `${parts.join(', ')}.`
}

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
function say(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text
}
// not `disabled`: that would throw the focus off a button the moment the gold runs out
const allow = (b: HTMLButtonElement, ok: boolean): void => b.setAttribute('aria-disabled', String(!ok))
function bar(name: string): { track: HTMLElement; set: (share: number) => void } {
  const track = make('div', 'ebty-track')
  const fill = make('div', 'ebty-fill')
  track.append(fill)
  track.setAttribute('role', 'progressbar')
  track.setAttribute('aria-label', name)
  let was = -1
  return {
    track,
    set(share) {
      if (Math.abs(share - was) < 0.002) return
      was = share
      fill.style.transform = `scaleX(${share.toFixed(3)})`
      track.setAttribute('aria-valuenow', String(Math.round(share * 100)))
    },
  }
}

let styles = 0
let sheet: HTMLStyleElement | null = null

export class YardPanel {
  isOpen = false
  private readonly props: YardPanelProps
  private readonly root = make('div', 'ebty-root')
  private readonly title = make('h2')
  private readonly gold = make('span', 'ebty-num')
  private readonly essence = make('span', 'ebty-num')
  private readonly camp = make('span', 'ebty-num')
  private readonly level = make('span', 'ebty-num')
  private readonly points = make('span', 'ebty-num')
  private readonly xp = bar('Mastery')
  private readonly now = make('div', 'ebty-now')
  private readonly nowName = make('strong')
  private readonly nowLeft = make('span', 'ebty-num')
  private readonly nowBar = bar('Drill')
  private readonly news = make('div', 'ebty-now')
  private readonly newsText = make('p')
  private readonly stop: HTMLButtonElement
  private readonly shutButton: HTMLButtonElement
  private readonly tabs: Record<YardTab, HTMLButtonElement>
  private readonly pages: Record<YardTab, HTMLElement> = { drills: make('div'), recruit: make('div') }
  private readonly body = make('div', 'ebty-body')
  private readonly queueCount = make('span', 'ebty-num')
  private readonly queue = make('ul', 'ebty-queue')
  private readonly empty = make('p', '', 'Nobody in training.')
  private readonly drills = new Map<DrillId, { rank: HTMLElement; cost: HTMLElement; pay: HTMLElement; go: HTMLButtonElement; why: HTMLElement }>()
  private soldiers: { def: Readonly<SoldierDef>; have: HTMLElement; one: HTMLButtonElement; squad: HTMLButtonElement; why: HTMLElement }[] = []
  private readonly rows = new Map<number, { box: HTMLElement; when: HTMLElement; bar: ReturnType<typeof bar>; cancel: HTMLButtonElement }>()
  private returnFocus: HTMLElement | null = null
  private wait = 0

  constructor(props: YardPanelProps) {
    this.props = props
    if (styles++ === 0) document.head.append((sheet = make('style', '', CSS)))
    const { root } = this
    const book = props.read()
    const f = book.ground.faction
    root.hidden = true
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-label', 'Training yard')
    root.style.setProperty('--ebty-c', hex(FACTION_COLORS[f].accent))
    this.title.textContent = `${FACTION_NAMES[f]} training yard`
    this.shutButton = button('ebty-quiet', 'Close', () => this.close())

    const head = make('div', 'ebty-head')
    const purse = make('div', 'ebty-purse')
    purse.append(this.gold, this.essence, this.camp)
    head.append(this.title, this.shutButton, purse)

    const hero = make('div', 'ebty-hero')
    hero.append(this.level, this.xp.track, this.points)
    this.stop = button('ebty-quiet', 'Call off', () => {
      props.onStop()
      this.refresh()
      this.shutButton.focus({ preventScroll: true })
    })
    const nowTop = make('div')
    nowTop.append(this.nowName, ' ', this.nowLeft)
    this.now.append(nowTop, this.stop, this.nowBar.track)
    this.news.append(this.newsText)
    this.news.setAttribute('role', 'status')
    this.news.hidden = true

    const tabs = make('div', 'ebty-tabs')
    tabs.setAttribute('role', 'tablist')
    const tab = (id: YardTab, text: string): HTMLButtonElement => {
      const b = button('', text, () => this.show(id))
      b.setAttribute('role', 'tab')
      tabs.append(b)
      return b
    }
    this.tabs = { drills: tab('drills', 'Drills'), recruit: tab('recruit', 'Recruit') }

    for (const id of DRILL_IDS) this.pages.drills.append(this.drillRow(id))
    for (const def of soldiersOf(f)) this.pages.recruit.append(this.soldierRow(def))
    const line = make('div', 'ebty-line')
    line.append(make('strong', '', 'In training'), this.queueCount)
    this.pages.recruit.append(line, this.empty, this.queue)
    this.body.append(this.pages.drills, this.pages.recruit)
    root.append(head, hero, this.now, this.news, tabs, this.body)
    this.show('drills')
    // nothing done on the sheet reaches the game underneath
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu']) {
      root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
    }
    props.parent.append(root)
  }

  private drillRow(id: DrillId): HTMLElement {
    const box = make('section', 'ebty-row')
    const name = make('h3', '', DRILLS[id].name)
    const rank = make('span')
    name.append(rank)
    const side = make('div', 'ebty-side')
    const go = button('ebty-go', 'Start drill', () => {
      if (go.getAttribute('aria-disabled') === 'true') return
      this.news.hidden = true
      this.props.onDrill(id)
      this.refresh()
    })
    go.setAttribute('aria-label', `Start ${DRILLS[id].name}`)
    const why = make('span', 'ebty-why')
    side.append(go, why)
    const cost = make('p', 'ebty-num ebty-price')
    const pay = make('p', 'ebty-price')
    box.append(name, make('p', '', DRILLS[id].blurb), cost, pay, side)
    this.drills.set(id, { rank, cost, pay, go, why })
    return box
  }

  private soldierRow(def: Readonly<SoldierDef>): HTMLElement {
    const box = make('section', 'ebty-row')
    const name = make('h3', '', def.name)
    const have = make('span')
    name.append(have)
    const side = make('div', 'ebty-side')
    const order = (size: number, text: string): HTMLButtonElement => {
      const b = button(size > 1 ? 'ebty-go' : 'ebty-quiet', text, () => {
        if (b.getAttribute('aria-disabled') === 'true') return
        this.props.onRecruit(def.id, size)
        this.refresh()
      })
      b.setAttribute('aria-label', size > 1 ? `Recruit a squad of ${size} ${def.name}s` : `Recruit one ${def.name}`)
      return b
    }
    const squad = order(YARD.squad, `Squad of ${YARD.squad}`)
    const one = order(1, 'Just one')
    const why = make('span', 'ebty-why')
    side.append(squad, one, why)
    const places = def.room === 1 ? '1 place' : `${def.room} places`
    box.append(
      name, make('p', '', def.blurb),
      make('p', 'ebty-num ebty-price', `Each: ${price(def.cost)}, ${clockText(def.time)}, ${places}`),
      make('p', 'ebty-num ebty-price', `Squad: ${price(squadCost(def.id))}`), side,
    )
    this.soldiers.push({ def, have, one, squad, why })
    return box
  }

  show(tab: YardTab): void {
    for (const id of ['drills', 'recruit'] as const) {
      this.pages[id].hidden = id !== tab
      this.tabs[id].setAttribute('aria-selected', String(id === tab))
    }
    this.body.scrollTop = 0
  }

  /** A drill has just finished. */
  report(r: DrillReport): void {
    this.newsText.textContent = reportText(r)
    this.news.hidden = false
    if (this.isOpen) this.refresh()
  }

  refresh(): void {
    const book = this.props.read()
    const { ground: g, resources, mastery, yard } = book
    say(this.gold, `${Math.floor(resources.gold)} gold`)
    say(this.essence, `${Math.floor(resources.essence)} essence`)
    const coming = roomQueued(g)
    say(this.camp, `Camp ${roomUsed(g)}${coming ? ` + ${coming}` : ''} / ${g.cap}`)
    const top = mastery.level >= MASTERY.maxLevel
    say(this.level, `Mastery ${mastery.level}`)
    this.xp.set(top ? 1 : levelProgress(mastery))
    this.xp.track.title = top ? 'Top level' : `${mastery.xp} / ${xpToNext(mastery.level)} XP`
    say(this.points, plural(skillPoints(mastery), 'Skill Point'))

    const d = yard.drill
    if (this.now.hidden === (d !== null)) this.now.hidden = d === null
    if (d) {
      say(this.nowName, DRILLS[d.program].name)
      say(this.nowLeft, `${clockText(drillLeft(d))} left, ${plural(d.soldiers, 'soldier')}`)
      this.nowBar.set(drillShare(d))
    }

    const at = Date.now()
    for (const [id, r] of this.drills) {
      const block = drillBlock(book, id)
      const rank = drillRank(yard, id)
      const next = toNextRank(yard, id)
      say(r.rank, next ? `Rank ${rank}, next in ${next}` : `Rank ${rank}`)
      say(r.cost, `${price(drillCost(yard, id))}, ${clockText(DRILLS[id].seconds)}`)
      const pay = drillPay(book, id, at)
      const n = Math.min(DRILLS[id].full, troopsReady(g))
      say(r.pay, `Pays ${pay.xp} XP${pay.freshness < 0.995 ? ' (less for back-to-back drills)' : n < DRILLS[id].full ? `, more with ${DRILLS[id].full} soldiers` : ''}`)
      allow(r.go, block === null)
      say(r.go, d?.program === id ? 'Drilling' : 'Start drill')
      say(r.why, block && d?.program !== id ? DRILL_WHY[block](id) : '')
    }
    if (!this.pages.recruit.hidden) this.refreshRecruit(book)
  }

  private refreshRecruit(book: YardBook): void {
    const { ground: g, resources } = book
    for (const s of this.soldiers) {
      const block = trainBlock(g, s.def.id, resources)
      const squad = recruitSquad(book, s.def.id)
      say(s.have, `${troopCount(g, s.def.id)} trained`)
      allow(s.one, block === null)
      allow(s.squad, squad.ok)
      say(s.why, block ? TRAIN_WHY[block] : squad.ok ? '' : `Squad: ${TRAIN_WHY[squad.reason].toLowerCase()}`)
    }
    say(this.queueCount, `${g.queue.length} / ${TRAINING.queue}`)
    this.empty.hidden = g.queue.length > 0
    const live = new Set(g.queue.map((o) => o.id))
    let lost = false
    for (const [id, row] of this.rows) {
      if (live.has(id)) continue
      lost ||= row.box.contains(document.activeElement)
      row.box.remove()
      this.rows.delete(id)
    }
    const ends = timesLeft(g)
    g.queue.forEach((o, i) => {
      let row = this.rows.get(o.id)
      if (!row) {
        const def = soldiersOf(g.faction).find((s) => s.id === o.soldier)
        const name = def?.name ?? 'Soldier'
        const made = bar(name)
        const cancel = button('ebty-quiet', 'Cancel', () => {
          const now = this.props.read()
          const r = cancelTraining(now.ground, o.id, now.resources)
          if (r) this.props.onCancel({ ...now, ground: r.ground, resources: r.resources })
          this.refresh()
        })
        cancel.setAttribute('aria-label', `Cancel this ${name}`)
        row = { box: make('li'), when: make('span', 'ebty-num'), bar: made, cancel }
        row.box.append(make('span', '', name), row.when, made.track, cancel)
        this.rows.set(o.id, row)
        this.queue.append(row.box)
      }
      say(row.when, i === 0 ? clockText(ends[i]) : `ready in ${clockText(ends[i])}`)
      row.bar.set(i === 0 ? trainShare(g) : 0)
    })
    if (lost) (g.queue.length ? this.rows.get(g.queue[0].id)!.cancel : this.shutButton).focus({ preventScroll: true })
  }

  /** Once a frame while open; the page itself is looked at ten times a second. */
  update(dt: number): void {
    if (!this.isOpen || (this.wait -= dt) > 0) return
    this.wait = 0.1
    this.refresh()
  }

  // On window, before the game's own listeners; only there while open, so the game gets its keys back.
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      this.close()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const stops = [...this.root.querySelectorAll('button')].filter((b) => b.offsetParent !== null)
      const at = stops.indexOf(document.activeElement as HTMLButtonElement)
      stops[at < 0 ? 0 : (at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus()
    } else if (e.key === 'Enter' && e.repeat) e.preventDefault() // a held key must not spend the whole purse
  }

  open(tab?: YardTab): void {
    if (tab) this.show(tab)
    if (this.isOpen) return
    this.isOpen = true
    if (document.pointerLockElement) document.exitPointerLock()
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    this.root.hidden = false
    window.addEventListener('keydown', this.onKey, true)
    this.refresh()
    this.shutButton.focus({ preventScroll: true })
  }

  private shut(): void {
    this.isOpen = false
    window.removeEventListener('keydown', this.onKey, true)
    this.root.hidden = true
    this.news.hidden = true
    if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true })
    this.returnFocus = null
  }

  close(): void {
    if (!this.isOpen) return
    this.shut()
    this.props.onClose()
  }

  dispose(): void {
    if (this.isOpen) this.shut()
    this.root.remove()
    if (--styles === 0) {
      sheet?.remove()
      sheet = null
    }
  }
}
