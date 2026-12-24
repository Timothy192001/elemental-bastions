// The controls guide (30 seconds, three steps): a small bar offered on a player's first visit, and again from
// Settings, "Controls & Tips". It never holds the game up: only its two buttons take a touch, everything else goes
// through to the field. In a match each tip is ticked off as it is tried and a step moves on by itself; on the menu it
// waits for Next. What it says and when a tip counts as tried is steps.ts; this file is the page. `ebon-` CSS.

import { GUIDE, STEPS, TRY, newTries, parts, stepDone, tried, type Act, type Device, type TipId } from './steps.ts'

const CSS = `
#ebon{position:fixed;z-index:19;left:50%;transform:translateX(-50%);width:min(560px,calc(100vw - 20px));box-sizing:border-box;padding:7px 10px 10px;
  border:1px solid rgba(226,184,74,.55);border-radius:13px;background:rgba(18,15,12,.88);color:#f9f1dd;box-shadow:0 6px 22px rgba(0,0,0,.35);
  font:500 12.5px/1.25 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;pointer-events:none;-webkit-user-select:none;user-select:none;overflow:hidden;transition:opacity .2s}
#ebon[hidden]{display:none}
#ebon.bye{opacity:0}
.ebon-top{display:flex;align-items:center;gap:8px;height:34px}
.ebon-top b{flex:1;min-width:0;font-size:15px;color:#ffe3a6;white-space:nowrap}
.ebon-top b small{margin-left:7px;font-size:12px;font-weight:600;color:#cbbd9c;font-variant-numeric:tabular-nums}
#ebon button{position:relative;height:32px;padding:0 13px;border:1px solid rgba(243,230,200,.4);border-radius:9px;background:transparent;color:#f9f1dd;font-family:inherit;font-size:13px;font-weight:600;line-height:1;pointer-events:auto;touch-action:manipulation;cursor:pointer;-webkit-tap-highlight-color:transparent}
/* a thumb a little off the button still counts */
#ebon button::after{content:'';position:absolute;inset:-7px -4px}
#ebon .ebon-next{border-color:#e2b84a;background:rgba(226,184,74,.24)}
#ebon button:focus-visible{outline:2px solid #e2b84a;outline-offset:2px}
.ebon-tips{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:6px;margin:5px 0 0;padding:0;list-style:none}
.ebon-tips li{padding:5px 7px 6px;border-radius:8px;background:rgba(255,246,224,.07);box-shadow:inset 0 0 0 1px transparent}
.ebon-tips strong{display:block;margin-bottom:2px;font-size:13px;font-weight:700}
.ebon-tips li.ok{background:rgba(134,204,85,.16);box-shadow:inset 0 0 0 1px rgba(134,204,85,.65)}
.ebon-tips li.ok strong::after{content:' \\2713';color:#a9e67c}
#ebon kbd{display:inline-block;min-width:9px;margin:0 1px;padding:1px 4px;border-radius:4px;background:#f4ead2;color:#1a140d;font-family:inherit;font-size:11px;font-weight:700;line-height:1.25;text-align:center}
.ebon-top kbd{margin-left:6px!important;font-size:10px!important;opacity:.85}
#ebon:not(.play.keys) .ebon-top kbd{display:none}
.ebon-time{position:absolute;left:0;right:0;bottom:0;height:3px;transform-origin:0 50%;transform:scaleX(0);background:#e2b84a}
/* the menu: beside its list; on an upright phone over it */
#ebon.menu{left:auto;right:max(20px,env(safe-area-inset-right));bottom:64px;transform:none;width:min(560px,calc(100vw - 440px))}
/* the hub (src/hub) fills the menu: on its fighter's side, over the element buttons */
#ebon.menu.hub{left:max(22px,env(safe-area-inset-left));right:auto;bottom:calc(max(14px,env(safe-area-inset-bottom)) + 58px);width:min(560px,calc(100vw - 470px))}
/* a match: under the clock and the note about catching the mouse */
#ebon.play{top:150px}
#ebon.paused{top:max(8px,env(safe-area-inset-top))}
@media (max-height:500px) and (orientation:landscape){
  #ebon{width:min(520px,calc(100vw - 20px))}
  #ebon.menu{right:max(10px,env(safe-area-inset-right));bottom:max(10px,env(safe-area-inset-bottom));width:calc(100vw - 400px - max(10px,env(safe-area-inset-right)))}
  #ebon.menu.hub{top:max(4px,env(safe-area-inset-top));bottom:auto;padding:4px 10px 7px;width:calc(57vw - 26px - max(22px,env(safe-area-inset-left)))}
  #ebon.menu.hub .ebon-top{height:32px}
  #ebon.menu.hub .ebon-tips{margin-top:3px}
  /* clear of the move buttons, which reach up beside it (226 of bending-input.ts PHONE_PAD) */
  #ebon.play:not(.paused){top:calc(max(8px,env(safe-area-inset-top)) + 57px);left:auto;right:calc(max(4px,env(safe-area-inset-right)) + 6px + 226*var(--ebe-u,1px));transform:none;width:min(500px,calc(100vw - 20px - max(4px,env(safe-area-inset-right)) - 226*var(--ebe-u,1px)))}
}
@media (orientation:portrait) and (max-width:760px){
  #ebon.menu,#ebon.menu.hub{left:50%;right:auto;top:calc(max(12px,env(safe-area-inset-top)) + 54px);bottom:auto;transform:translateX(-50%);width:calc(100vw - 20px)}
  #ebon.play:not(.paused){top:calc(max(8px,env(safe-area-inset-top)) + 118px)}
  .ebon-tips.four{grid-auto-flow:row;grid-template-columns:1fr 1fr}
}
@media (prefers-reduced-motion:reduce){#ebon{transition:none}}
`

/** The same rule as style.css `#touch`: whoever sees the on-screen buttons is told of them. */
const TOUCH = '(pointer: coarse), (max-width: 760px)'
/** Whatever covers the page: the bar makes way. */
const COVERS = '#menu.ebq-open, .ebi, [aria-modal="true"]'
const covered = (): boolean => [...document.querySelectorAll(COVERS)].some((el) => el.getClientRects().length > 0 && !el.closest('#ebf-pause'))

interface Bar {
  el: HTMLElement
  title: HTMLElement
  tips: HTMLElement
  next: HTMLElement
  time: HTMLElement
  at: number
  device: Device
  /** seconds this step has been up in a match, and since it was all tried (-1: not yet) */
  t: number
  okT: number
  /** seconds of the match still to pass before it shows */
  wait: number
  inPlay: boolean
  tries: ReturnType<typeof newTries>
  timer: number
  seen: number
}

let bar: Bar | null = null
let listening = false

const now = (): number => performance.now() / 1000
const media = (): MediaQueryList => window.matchMedia(TOUCH)
const deviceNow = (): Device => (media().matches ? 'touch' : 'keys')
const paused = (): boolean => document.body.classList.contains('ebf-paused')
/** the player has the field: what is pressed now is played */
const playing = (): boolean => !!bar && !bar.el.hidden && bar.inPlay && !paused()

function isDone(): boolean {
  try {
    return localStorage.getItem(GUIDE.key) !== null
  } catch {
    return false // (no storage: offered on every visit, and gone at a tap)
  }
}

/** Once, as the game starts: listens for what is tried, and offers the guide on a first visit. */
export function startOnboarding(): void {
  listen()
  if (!isDone()) show(false)
}

/** From Settings: from the first step, at once. */
export function openOnboarding(): void {
  listen()
  show(true)
}

function show(asked: boolean): void {
  bar?.el.remove()
  if (bar) clearInterval(bar.timer)
  if (!document.getElementById('ebon-css')) {
    const st = document.createElement('style')
    st.id = 'ebon-css'
    st.textContent = CSS
    document.head.append(st)
  }
  const el = document.createElement('section')
  el.id = 'ebon'
  el.hidden = true
  el.setAttribute('aria-label', 'Controls and tips')
  el.innerHTML = '<div class="ebon-top"><b aria-live="polite"></b><button type="button" class="ebon-skip">Skip<kbd>Bksp</kbd></button><button type="button" class="ebon-next"><span></span><kbd>Enter</kbd></button></div><ul class="ebon-tips"></ul><i class="ebon-time"></i>'
  const q = (s: string): HTMLElement => el.querySelector(s) as HTMLElement
  const device = deviceNow()
  bar = { el, title: q('b'), tips: q('ul'), next: q('.ebon-next span'), time: q('.ebon-time'), at: 0, device, t: 0, okT: -1, wait: asked ? 0 : GUIDE.settle[device], inPlay: false, tries: newTries(), timer: window.setInterval(tick, 100), seen: now() }
  onTap(q('.ebon-skip'), close)
  onTap(q('.ebon-next'), next)
  document.body.append(el)
  draw()
  tick()
}

/** A tap at once, also while the other thumb is on the stick (a phone sends no click then); a click or a key else. */
function onTap(button: HTMLElement, act: () => void): void {
  let tapped = -Infinity
  button.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') return
    tapped = now()
    act()
  })
  button.addEventListener('click', () => {
    if (now() - tapped > 0.6) act()
  })
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) button.addEventListener(type, (e) => e.stopPropagation())
}

function draw(): void {
  if (!bar) return
  const step = STEPS[bar.at]
  const count = document.createElement('small')
  count.textContent = `${bar.at + 1}/${STEPS.length}`
  bar.title.replaceChildren(step.title, count)
  bar.next.textContent = bar.at < STEPS.length - 1 ? 'Next' : 'Done'
  bar.tips.className = `ebon-tips${step.tips.length > 3 ? ' four' : ''}`
  const { device } = bar
  bar.tips.replaceChildren(
    ...step.tips.map((tip) => {
      const li = document.createElement('li')
      li.dataset.tip = tip.id
      const name = document.createElement('strong')
      name.textContent = tip.label
      const how = document.createElement('span')
      for (const p of parts(tip[device])) {
        const node = document.createElement(p.key ? 'kbd' : 'span')
        node.textContent = p.text
        how.append(node)
      }
      li.append(name, how)
      return li
    }),
  )
  bar.el.classList.toggle('keys', device === 'keys')
  mark()
}

/** Marks what has been tried. */
function mark(): void {
  if (!bar) return
  for (const li of bar.tips.children) li.classList.toggle('ok', bar.tries.done.has((li as HTMLElement).dataset.tip as TipId))
}

/** Ten times a second while the bar is up: where it stands, and the step's time. */
function tick(): void {
  if (!bar) return
  const t = now()
  const dt = Math.min(0.5, t - bar.seen)
  bar.seen = t
  const state = document.body.dataset.state
  bar.inPlay = state === 'play'
  const still = paused()
  const under = covered()
  if (bar.inPlay && bar.wait > 0 && !still && !under && !document.hidden) bar.wait -= dt
  const el = bar.el
  el.hidden = under || !(state === 'menu' || (bar.inPlay && bar.wait <= 0))
  el.classList.toggle('menu', state === 'menu')
  el.classList.toggle('hub', !!document.querySelector('#menu.ebhub-on:not(.ebq-open)'))
  el.classList.toggle('play', bar.inPlay)
  el.classList.toggle('paused', still)
  if (el.hidden) return
  const device = deviceNow()
  if (device !== bar.device) {
    bar.device = device
    draw()
  }
  if (!playing() || document.hidden) return
  bar.t += dt
  if (bar.okT < 0 && stepDone(STEPS[bar.at], bar.tries.done)) bar.okT = 0
  else if (bar.okT >= 0) bar.okT += dt
  bar.time.style.transform = `scaleX(${Math.min(1, bar.t / GUIDE.stepTime)})`
  if (bar.t >= GUIDE.stepTime || bar.okT >= GUIDE.doneTime) next()
}

function next(): void {
  if (!bar) return
  if (bar.at >= STEPS.length - 1) return close()
  bar.at++
  bar.t = 0
  bar.okT = -1
  bar.time.style.transform = 'scaleX(0)'
  draw()
}

/** Skipped or gone through: it does not offer itself again. */
function close(): void {
  if (!bar) return
  const { el, timer } = bar
  bar = null
  clearInterval(timer)
  try {
    localStorage.setItem(GUIDE.key, '1')
  } catch {
    // no storage: it stays away for this visit
  }
  // (it stays under the finger while it fades, so the tap's click does not land on the menu behind it)
  el.classList.add('bye')
  setTimeout(() => el.remove(), 350)
}

// ---- what is tried ----------------------------------------------------------------------------------------------------

function did(act: Act, family = ''): void {
  if (!bar || !playing()) return
  tried(bar.tries, act, now(), family)
  mark()
}

/** A move's family, from the class the HUD colours its button with (bending-hud.ts). */
const familyOf = (el: Element | null | undefined): string => [...(el?.classList ?? [])].map((c) => c.slice(4)).find((c) => /^(earth|stone|water|ice|blaze|spark|storm|sky)$/.test(c)) ?? ''

/**
 * Only listens, never takes a press away but for its own two keys. Added once at the start: the bending's own key
 * listener (bending-input.ts) comes with each match and lets nobody after it hear a move's key.
 */
function listen(): void {
  if (listening) return
  listening = true
  let holding = 0
  const jump = (): void => {
    did('jump')
    clearTimeout(holding)
    holding = window.setTimeout(() => did('hold-jump'), TRY.hold * 1000)
  }
  const letGo = (): void => clearTimeout(holding)

  window.addEventListener('keydown', (e) => {
    if (!playing() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const c = e.code
    if (c === 'Enter' || c === 'Backspace') {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (c === 'Enter') next()
      else close()
      return
    }
    const at = /^Digit[1-5]$/.test(c) ? Number(c[5]) - 1 : ['KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyT'].indexOf(c)
    if (at >= 0) did('move', familyOf(document.querySelectorAll('.ebe-five .ebe-cell')[at]))
    else if (/^(Key[WASD]|Arrow\w+)$/.test(c)) did('run')
    else if (c === 'Space') jump()
    else if (c === 'KeyJ') did('punch')
    else if (c === 'KeyL' || c === 'KeyU') did('heavy')
    else if (c === 'KeyK') did('block')
    else if (c === 'Tab' || /^Key[ZXCG]$/.test(c)) did('set')
  }, true)
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') letGo()
  }, true)
  window.addEventListener('mousedown', (e) => {
    if (!document.pointerLockElement) return // (the click that catches the mouse is not a punch)
    if (e.button === 0) did('punch')
    else if (e.button === 2) did('block')
  }, true)

  // the phone's buttons; a drag on the stick is a run, one up on Punch the heavy
  const drags = new Map<number, { what: 'run' | 'heavy'; x: number; y: number }>()
  window.addEventListener('pointerdown', (e) => {
    if (!playing() || !(e.target instanceof Element)) return
    const on = (s: string): Element | null => (e.target as Element).closest(s)
    if (on('#btn-jump')) jump()
    else if (on('#btn-attack')) {
      did('punch')
      drags.set(e.pointerId, { what: 'heavy', x: e.clientX, y: e.clientY })
    } else if (on('#stick')) drags.set(e.pointerId, { what: 'run', x: e.clientX, y: e.clientY })
    else if (on('.ebe-block')) did('block')
    else if (on('.ebe-turn, .ebe-set')) did('set')
    else if (on('#ebe-touch .ebe-mv:not(.ebe-dodge)')) did('move', familyOf(on('.ebe-mv')))
  }, true)
  window.addEventListener('pointermove', (e) => {
    const d = drags.get(e.pointerId)
    if (!d) return
    if (d.what === 'run' ? Math.hypot(e.clientX - d.x, e.clientY - d.y) < 14 : d.y - e.clientY < 22) return
    did(d.what)
    drags.delete(e.pointerId)
  }, true)
  const up = (e: PointerEvent): void => {
    drags.delete(e.pointerId)
    if (e.pointerType !== 'mouse') letGo()
  }
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', up, true)
}
