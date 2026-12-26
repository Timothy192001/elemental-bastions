// The main menu: the player's fighter, live, and the four modes. It lies over the classic menu inside #menu and steps
// aside for the match setup; "All modes" shows the classic menu with everything else. game.ts calls `mountHub` once and
// asks `hubUp` each frame. The modes are modes.ts, the fighter showcase.ts, the shop src/shop.

import { ELEMENTS, type ElementId } from '../game/elements.ts'
import { loadingUp } from '../game/loading-screen.ts'
import type { MatchSetup, ModeId } from '../game/modes.ts'
import type { MotionStage } from '../game/motion-stage.ts'
import { duelServer } from '../net/config.ts'
import { FAMILY } from '../shop/catalog.ts'
import { openShopPanel, type ShopPanel } from '../shop/panel.ts'
import { getShop, onShop } from '../shop/store.ts'
import { HUB_ORDER, hubMode, launchOf, pickElement, pickMode, pickWay, readChoice, saveChoice, type HubChoice, type HubModeId, type HubWay } from './modes.ts'
import { Showcase } from './showcase.ts'

/** What the hub needs of the game. */
export interface HubHost {
  stage: MotionStage
  /** the side the setup panel stands on */
  side(): ElementId
  /** the last match setup */
  setup(): unknown
  /** open a mode's setup with these choices */
  open(mode: ModeId, side: ElementId, setup: Partial<MatchSetup>): void
  /** open the character designer; `back` once it is closed */
  design(side: ElementId, back: () => void): void
}

const ELS: readonly ElementId[] = ['fire', 'water', 'earth', 'air']
const CSS = `
#menu.ebhub-on:not(.ebq-open) .panel,#menu.ebhub-on:not(.ebq-open) #fieldnote,#menu:not(.ebhub-on) .ebhub,#menu.ebq-open .ebhub{display:none}
.ebhub{position:absolute;inset:0;z-index:1;pointer-events:auto;display:grid;grid-template-columns:minmax(0,1fr) minmax(330px,410px);grid-template-rows:auto minmax(0,1fr) auto;grid-template-areas:"head wallet" "stage side" "foot side";gap:8px 18px;padding:max(14px,env(safe-area-inset-top)) max(18px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(22px,env(safe-area-inset-left));color:#f3e6c8;font-family:system-ui,sans-serif;background:radial-gradient(circle at 31% 48%,color-mix(in srgb,var(--c) 12%,#262933),#12100d 62%);transition:background .3s}
.ebhub button{min-height:44px;border:1px solid rgba(243,230,200,.24);border-radius:10px;background:rgba(18,15,12,.62);color:#f3e6c8;font:600 14px/1.15 system-ui,sans-serif;padding:6px 12px;cursor:pointer;touch-action:manipulation}
.ebhub button:hover,.ebhub button:focus-visible{border-color:var(--c)}
.ebhub-head{grid-area:head;pointer-events:none;z-index:1}
.ebhub-head h1{margin:0;font-size:clamp(28px,4.2vw,50px)}
.ebhub-stage{grid-area:stage;position:relative;min-width:0;min-height:0;margin:-60px 0 -8px;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
.ebhub-stage:active{cursor:grabbing}
.ebhub-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block;-webkit-mask-image:linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent),linear-gradient(transparent,#000 5%);-webkit-mask-composite:source-in;mask-image:linear-gradient(90deg,transparent,#000 9%,#000 91%,transparent),linear-gradient(transparent,#000 5%);mask-composite:intersect}
.ebhub-wait{position:absolute;left:0;right:0;bottom:14%;margin:0;text-align:center;color:#e7d7b4;font-size:14px;pointer-events:none}
.ebhub-foot{grid-area:foot;display:flex;flex-wrap:wrap;gap:6px;z-index:1}
.ebhub-els{display:flex;gap:6px;margin-right:auto}
.ebhub-els button{border-left:4px solid var(--e)}
.ebhub-els button[aria-checked="true"]{background:color-mix(in srgb,var(--e) 34%,rgba(18,15,12,.7));border-color:var(--e);color:#fff}
.ebhub-wallet{grid-area:wallet;justify-self:end;display:flex;gap:6px;align-items:center;min-height:44px;margin-right:108px;font-size:14px}
.ebhub-wallet span{display:flex;align-items:center;gap:6px;padding:7px 11px;border-radius:99px;background:rgba(18,15,12,.62);white-space:nowrap}
.ebhub-wallet i{width:11px;height:11px;border-radius:50%;background:#e2b84a}
.ebhub-wallet span+span i{border-radius:2px;transform:rotate(45deg);background:#a6c8ff}
.ebhub-side{grid-area:side;min-height:0;display:flex;flex-direction:column;gap:8px}
.ebhub-side.shop>:not(.ebshop){display:none}
.ebhub-modes{flex:1;min-height:0;display:grid;grid-auto-rows:minmax(0,1fr);gap:8px;max-height:480px}
.ebhub .ebhub-mode:hover,.ebhub .ebhub-mode:focus-visible{border-color:var(--m)}
.ebhub .ebhub-mode{display:grid;align-content:center;gap:3px;padding:8px 16px;text-align:left;border-left:4px solid var(--m)}
.ebhub-mode small{color:var(--m);font-size:11px;letter-spacing:.08em;text-transform:uppercase}
.ebhub-mode b{font:600 21px/1.1 var(--serif)}
.ebhub-mode span{color:#d9c9a6;font-weight:400;font-size:13px;line-height:1.3}
.ebhub-mode[aria-checked="true"]{background:color-mix(in srgb,var(--m) 24%,rgba(18,15,12,.72));border-color:var(--m)}
.ebhub-go{display:flex;gap:8px;margin-top:auto}
.ebhub-ways{display:flex;gap:6px}
.ebhub-ways[hidden]{display:none}
.ebhub-ways button[aria-checked="true"]{border-color:#e2b84a;background:rgba(226,184,74,.24)}
.ebhub button:disabled{opacity:.55;cursor:default;border-style:dashed}
.ebhub .ebhub-play{flex:1;min-height:54px;border-color:#f0cf74;background:linear-gradient(#e9c25a,#c4922c);color:#1b1408;font-size:19px;font-weight:800}
.ebhub-say{margin:0;min-height:2.6em;color:#d9c9a6;font-size:12.5px;line-height:1.3}
.ebhub-back{width:100%;min-height:44px;margin:0 0 10px;border:1px solid #e2b84a;border-radius:10px;background:rgba(226,184,74,.16);color:#f3e6c8;font:700 15px system-ui,sans-serif;cursor:pointer}
#menu.ebq-open .ebhub-back{display:none}
@media (max-height:500px){
.ebhub{grid-template-columns:minmax(0,1fr) minmax(330px,43%);gap:4px 12px;padding-top:max(8px,env(safe-area-inset-top));padding-bottom:max(8px,env(safe-area-inset-bottom))}
.ebhub-head .kicker{display:none}.ebhub-head h1{font-size:24px}
.ebhub-stage{margin:-40px 0 -4px}
.ebhub-foot{position:relative}
.ebhub-els{position:absolute;left:0;bottom:calc(100% + 6px);display:grid;grid-template-columns:1fr 1fr}.ebhub-els button{padding:6px 9px;text-align:left}
.ebhub-foot>button{flex:1;padding:6px 9px;font-size:13px}
.ebhub-side{gap:5px}
.ebhub-modes{grid-template-columns:1fr 1fr;gap:6px}
.ebhub .ebhub-mode{padding:5px 10px}
.ebhub-mode b{font-size:16px}.ebhub-mode span{display:none}
.ebhub .ebhub-play{min-height:46px}
.ebhub-say{font-size:12px}
}
@media (max-width:700px) and (min-height:501px){
.ebhub{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(150px,1fr) auto minmax(300px,46%);grid-template-areas:"wallet" "head" "stage" "foot" "side";gap:6px;padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));background:radial-gradient(circle at 50% 28%,color-mix(in srgb,var(--c) 12%,#262933),#12100d 60%)}
.ebhub-wallet{justify-self:start;margin:0}
.ebhub-head .kicker{display:none}.ebhub-head h1{font-size:26px}
.ebhub-stage{margin:-24px 0 -6px}
.ebhub-els{width:100%;margin:0}.ebhub-foot button{flex:1;padding:6px 4px;font-size:13px}
.ebhub-modes{grid-template-columns:1fr 1fr;gap:6px}
.ebhub .ebhub-mode{padding:6px 10px}.ebhub-mode b{font-size:16px}.ebhub-mode span{display:none}
}
`

let root: HTMLElement | null = null
let menu: HTMLElement | null = null
let show: Showcase | null = null

/** Is the hub on the screen with a picture of its own? Then the game has nothing to draw. */
export const hubUp = (): boolean => up() && !!show?.ok
const up = (): boolean => !!menu && document.body.dataset.state === 'menu' && !menu.hidden && menu.classList.contains('ebhub-on') && !menu.classList.contains('ebq-open')
/** Something lies over it that draws by itself (the character designer, an online duel), or that hides all of it (the Faction Picker, the base and its screens). */
const covered = (): boolean => !!document.querySelector('#ebcd-overlay, .ebi, :is(.ebfp-root, .ebtr-root, .ebbs-root, .ebag-root, .ebwg-root, .ebst-root, .ebmq-root):not([hidden])')
/** (the pause menu and others wait in the page unseen) */
const dialogOpen = (): boolean => [...document.querySelectorAll('[aria-modal="true"]')].some((d) => d.getClientRects().length > 0)

export function mountHub(into: HTMLElement, host: HubHost): void {
  if (root) return
  const style = document.createElement('style')
  style.id = 'ebhub-css'
  style.textContent = CSS
  document.head.append(style)
  menu = into
  let pick: HubChoice = readChoice()
  let shop: ShopPanel | null = null
  const online = duelServer() !== ''

  const el = (root = document.createElement('div'))
  el.className = 'ebhub'
  el.id = 'ebhub'
  el.innerHTML = `
    <header class="ebhub-head"><p class="kicker">Choose your fight</p><h1>Elemental Bastions</h1></header>
    <div class="ebhub-wallet" aria-live="polite"><span title="Coins"><i></i><b data-coins></b> Coins</span><span title="Shards"><i></i><b data-shards></b> Shards</span></div>
    <div class="ebhub-stage"><canvas aria-label="Your fighter. Drag to turn, tap for a move."></canvas><p class="ebhub-wait" role="status"></p></div>
    <div class="ebhub-foot"><div class="ebhub-els" role="radiogroup" aria-label="Your element"></div><button type="button" data-do="design">Customize</button><button type="button" data-do="shop">Shop</button><button type="button" data-do="all">All modes</button></div>
    <div class="ebhub-side">
      <div class="ebhub-modes" role="radiogroup" aria-label="Game mode"></div>
      <p class="ebhub-say" role="status"></p>
      <div class="ebhub-go"><div class="ebhub-ways" role="radiogroup" aria-label="Opponent"></div><button type="button" class="ebhub-play" data-do="play">Play</button></div>
    </div>`
  const q = <T extends HTMLElement>(s: string): T => el.querySelector<T>(s)!
  const button = (row: HTMLElement, key: string, id: string, text: string): HTMLButtonElement => {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset[key] = id
    b.setAttribute('role', 'radio')
    b.textContent = text
    row.append(b)
    return b
  }
  for (const e of ELS) button(q('.ebhub-els'), 'el', e, FAMILY[e]).style.setProperty('--e', css(ELEMENTS[e].accent))
  for (const id of HUB_ORDER) {
    const m = hubMode(id)
    const b = button(q('.ebhub-modes'), 'mode', id, '')
    b.className = 'ebhub-mode'
    b.style.setProperty('--m', m.color)
    b.innerHTML = '<small></small><b></b><span></span>'
    b.querySelector('b')!.textContent = m.name
    b.querySelector('span')!.textContent = m.line
  }
  button(q('.ebhub-ways'), 'way', 'ai', 'v AI')
  const net = button(q('.ebhub-ways'), 'way', 'online', 'Online')
  net.disabled = !online

  function paint(): void {
    const m = hubMode(pick.mode)
    el.style.setProperty('--c', css(ELEMENTS[pick.el].accent))
    const on = (key: string, is: string): void => {
      for (const b of el.querySelectorAll<HTMLElement>(`[data-${key}]`)) b.setAttribute('aria-checked', String(b.dataset[key] === is))
    }
    on('el', pick.el)
    on('mode', pick.mode)
    on('way', online ? pick.way : 'ai')
    for (const b of el.querySelectorAll<HTMLElement>('[data-mode]')) {
      const x = hubMode(b.dataset.mode as HubModeId)
      b.querySelector('small')!.textContent = x.preview ? `${x.tag} · Preview` : x.tag
    }
    q('.ebhub-ways').hidden = m.ways.length < 2
    q('.ebhub-say').textContent = m.preview ?? (m.ways.includes('online') && !online ? 'Online duels open when the duel server is up. Until then, the computer is waiting.' : '')
    money()
  }
  function money(): void {
    const s = getShop()
    q('[data-coins]').textContent = String(s.coins)
    q('[data-shards]').textContent = String(s.shards)
  }
  function choose(c: HubChoice): void {
    const was = pick
    pick = c
    saveChoice(c)
    paint()
    if (was.el === c.el) return
    shop?.show(c.el)
    void show?.show(c.el)
  }
  function play(): void {
    const go = launchOf(pick, host.setup(), online)
    if (go.kind === 'online') document.getElementById('ebi-open')?.click()
    else host.open(go.mode, go.el, go.setup)
  }
  function openShop(): void {
    if (shop) return
    q('.ebhub-side').classList.add('shop')
    shop = openShopPanel(q('.ebhub-side'), pick.el, (i) => void show?.restyle(i), () => {
      shop = null
      q('.ebhub-side').classList.remove('shop')
      void show?.restyle(null)
      if (up()) q('[data-do="shop"]').focus({ preventScroll: true })
    })
    shop.root.querySelector<HTMLElement>('.ebshop-item')?.focus({ preventScroll: true })
  }

  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b || b.closest('.ebshop')) return
    if (b.dataset.el) choose(pickElement(pick, b.dataset.el as ElementId))
    else if (b.dataset.mode) choose(pickMode(pick, b.dataset.mode as HubModeId))
    else if (b.dataset.way) choose(pickWay(pick, b.dataset.way as HubWay))
    else if (b.dataset.do === 'play') play()
    else if (b.dataset.do === 'shop') shop ? shop.close() : openShop()
    else if (b.dataset.do === 'design') {
      host.design(pick.el, () => {
        void show?.show(pick.el)
        b.focus({ preventScroll: true })
      })
    } else if (b.dataset.do === 'all') {
      shop?.close()
      into.classList.remove('ebhub-on')
      back.focus({ preventScroll: true })
    }
  })
  // the classic menu's way back
  const back = document.createElement('button')
  back.type = 'button'
  back.className = 'ebhub-back'
  back.textContent = '‹ Main menu'
  back.addEventListener('click', () => {
    into.classList.add('ebhub-on')
    q('[data-do="all"]').focus({ preventScroll: true })
  })
  into.querySelector('.panel')?.prepend(back)

  // the menu's keys: 1-4 a mode, Enter plays (before the classic menu's own number keys hear them)
  window.addEventListener('keydown', (e) => {
    if (!up() || covered() || e.repeat || e.ctrlKey || e.metaKey || e.altKey || dialogOpen()) return
    const n = /^Digit([1-9])$/.exec(e.code)
    if (n) {
      const m = HUB_ORDER[Number(n[1]) - 1]
      if (m && !shop) choose(pickMode(pick, m))
    } else if (e.key === 'Escape' && shop) shop.close()
    else if (e.key === 'Enter' && document.activeElement === document.body && !shop) play()
    else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }, true)

  // turning the fighter, and a tap for a move
  const stage = q('.ebhub-stage')
  let held: { id: number; x: number; moved: number } | null = null
  stage.addEventListener('pointerdown', (e) => {
    if (held) return
    held = { id: e.pointerId, x: e.clientX, moved: 0 }
    try {
      stage.setPointerCapture(e.pointerId)
    } catch {
      /* a scripted press */
    }
  })
  stage.addEventListener('pointermove', (e) => {
    if (held?.id !== e.pointerId) return
    const dx = e.clientX - held.x
    held.x = e.clientX
    held.moved += Math.abs(dx)
    show?.rotate(dx * 0.0105)
  })
  const letGo = (e: PointerEvent): void => {
    if (held?.id !== e.pointerId) return
    if (e.type === 'pointerup' && held.moved < 8) show?.tap()
    held = null
  }
  stage.addEventListener('pointerup', letGo)
  stage.addEventListener('pointercancel', letGo)

  // the picture lives as long as the menu shows; a match gets the device to itself
  let last = 0
  let running = false
  let away = 0
  const frame = (now: number): void => {
    if (document.body.dataset.state !== 'menu') {
      running = false
      show?.dispose()
      show = null
      return
    }
    requestAnimationFrame(frame)
    const took = (now - last) / 1000
    last = now
    if (!up() || covered() || loadingUp()) return
    if (!show) begin()
    show?.frame(took, !!held)
    // taken by the phone and not given back: the fighter gets a new one
    away = show?.taken ? away + Math.min(0.1, took) : 0
    if (away < 3) return
    away = 0
    show?.dispose()
    show = null
  }
  /** (a canvas whose drawing context was given back cannot have another: each picture gets a new one) */
  function begin(): void {
    const old = q<HTMLCanvasElement>('canvas')
    const canvas = old.cloneNode() as HTMLCanvasElement
    old.replaceWith(canvas)
    show = new Showcase(canvas, host.stage, (text) => (q('.ebhub-wait').textContent = text))
    void show.show(pick.el)
  }
  const wake = (): void => {
    if (running || document.body.dataset.state !== 'menu') return
    running = true
    last = performance.now()
    requestAnimationFrame(frame)
  }
  let title = into.classList.contains('ebmn-on')
  let wasOpen = false
  const watch = new MutationObserver(() => {
    const open = into.classList.contains('ebq-open')
    const onTitle = into.classList.contains('ebmn-on')
    if (title !== onTitle) {
      title = onTitle
      void show?.show(pick.el)
    }
    // (another side may have been picked in the setup)
    if (wasOpen && !open && pick.el !== host.side()) choose(pickElement(pick, host.side()))
    wasOpen = open
    if (document.body.dataset.state !== 'menu') shop?.close()
    wake()
  })
  watch.observe(document.body, { attributes: true, attributeFilter: ['data-state'] })
  watch.observe(into, { attributes: true, attributeFilter: ['class'] })

  onShop(money)
  into.prepend(el)
  into.classList.add('ebhub-on')
  paint()
  wake()
}

/** For the test hook and tools/shots/hub.cjs. */
export const hubInfo = () => ({ up: up(), draws: hubUp(), fighter: show?.info() ?? null })

const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
