import { BOOT_ORDER, LOAD, LOAD_TIPS, MATCH_ORDER, barShare, pickTip, stageShare, type BootStage, type MatchStage } from './load-plan.ts'

let shown = 0
let up = true // the page opens with the screen up

function root(): HTMLElement | null {
  return document.getElementById('boot')
}

function part(sel: string): HTMLElement | null {
  return root()?.querySelector<HTMLElement>(sel) ?? null
}

function rotateTips(el: HTMLElement): () => void {
  const tip = el.querySelector<HTMLElement>('.ebl-tip')!
  const first = pickTip(Math.random())
  let index = LOAD_TIPS.indexOf(first)
  tip.textContent = first
  const timer = window.setInterval(() => {
    index = (index + 1) % LOAD_TIPS.length
    tip.textContent = LOAD_TIPS[index]
  }, 5500)
  return () => clearInterval(timer)
}

let stopTips: (() => void) | undefined

function paintBar(el: HTMLElement, share: number, jump = false): void {
  const track = el.querySelector<HTMLElement>('.ebl-bar')!
  const bar = track.querySelector('i')!
  if (jump) bar.style.transition = 'none'
  bar.style.transform = `scaleX(${Math.max(0.02, share).toFixed(3)})`
  if (jump) {
    void bar.offsetWidth
    bar.style.transition = ''
  }
  const pct = Math.round(Math.max(0.02, share) * 100)
  el.querySelector<HTMLElement>('.ebl-pct')!.textContent = `${pct}%`
  track.setAttribute('aria-valuenow', String(pct))
  track.querySelectorAll('.ebl-crest').forEach((crest, i, all) => {
    crest.classList.toggle('lit', share >= i / (all.length - 1))
  })
}

function setBar(share: number, jump = false): void {
  const next = jump ? share : barShare(shown, share)
  if (!jump && shown === next) return
  shown = next
  const el = root()
  if (el) paintBar(el, shown, jump)
}

/** Base construction has its own lifetime, including leaving before the gates open. */
export function baseLoad(veil: HTMLElement, name: string) {
  const boot = root()!
  veil.append(...Array.from(boot.children, (child) => child.cloneNode(true)))
  veil.querySelector('.ebl-kicker')!.textContent = 'Military Outpost'
  veil.querySelector('.ebl-name')!.textContent = name
  const step = veil.querySelector('.ebl-step')!
  paintBar(veil, 0)
  const stop = rotateTips(veil)
  return {
    update(share: number, line: string) {
      paintBar(veil, share)
      step.textContent = line + '…'
    },
    fail() {
      stop()
      step.textContent = 'Could not build the city. Leave and try again.'
    },
    stop,
  }
}

function setStep(text: string): void {
  const step = part('.ebl-step')
  // (a screen reader says each stage once, not each step of the bar)
  if (step && step.textContent !== `${text}…`) step.textContent = `${text}…`
}

/** The page's first load: the stage now (and how far through it). */
export function bootStage(stage: BootStage, inner = 0): void {
  if (!up) return
  setBar(stageShare(LOAD.boot, BOOT_ORDER, stage, inner))
  setStep(LOAD.bootText[stage])
}

/** A match start: the stage now (and how far through it). */
export function matchStage(stage: MatchStage, inner = 0): void {
  if (!up) return
  setBar(stageShare(LOAD.match, MATCH_ORDER, stage, inner))
  setStep(LOAD.matchText[stage])
}

/** Is the screen up (or fading)? */
export function loadingUp(): boolean {
  return up
}

const frames = (n: number) =>
  new Promise<void>((res) => {
    let k = 0
    const f = () => (++k >= n ? res() : requestAnimationFrame(f))
    requestAnimationFrame(f)
  })

/** Raise the screen for a match on `map` (`mode` above it), with the player's faction. Resolves once it covers the page (drawn twice). */
export async function showMatchLoad(map: string, mode: string, element: string): Promise<void> {
  const el = root()
  if (!el) return
  up = true
  const kicker = part('.ebl-kicker')
  const name = part('.ebl-name')
  const faction: Record<string, string> = { fire: 'Flame', earth: 'Stone', water: 'Tide', air: 'Gale' }
  if (kicker) kicker.textContent = faction[element] ? `${mode} · ${faction[element]}` : mode
  if (name) name.textContent = map
  bootTip()
  setBar(0, true)
  matchStage('field')
  el.hidden = false
  void el.offsetWidth
  el.classList.remove('ebl-out', 'ebl-fly')
  await frames(2)
}

/** The tip line on the first load (the script has arrived by now). */
export function bootTip(): void {
  stopTips?.()
  const el = root()
  if (el) stopTips = rotateTips(el)
}

/** The first load's title goes over into the menu's: each word from where it stands to its place in the heading. */
function flyTitle(el: HTMLElement): void {
  const head = document.querySelector<HTMLElement>('#menu h1')
  const text = head?.firstChild
  const words = [...el.querySelectorAll<HTMLElement>('.ebl-name span')]
  if (!head || !text || !words.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const to = words.map((w) => {
    const word = w.textContent ?? ''
    const from = text.textContent?.indexOf(word) ?? -1
    if (from < 0) return null
    const range = document.createRange()
    range.setStart(text, from)
    range.setEnd(text, from + word.length)
    const r = range.getBoundingClientRect()
    return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight ? r : null
  })
  if (to.includes(null)) return
  el.classList.add('ebl-fly')
  head.style.opacity = '0'
  let left = words.length
  words.forEach((w, i) => {
    const a = w.getBoundingClientRect()
    const b = to[i] as DOMRect
    const k = b.width / a.width
    // (the two boxes have their own heights: the middles meet)
    const y = b.top + b.height / 2 - (a.height * k) / 2
    const move = w.animate([{ transform: 'none' }, { transform: `translate(${b.left - a.left}px, ${y - a.top}px) scale(${k})` }], {
      duration: LOAD.fade * 1000,
      easing: 'cubic-bezier(0.6, 0, 0.15, 1)',
      fill: 'forwards',
    })
    const landed = () => {
      if (--left > 0) return
      head.style.opacity = ''
      el.classList.remove('ebl-fly')
      requestAnimationFrame(() => words.forEach((s) => s.getAnimations().forEach((m) => m.cancel())))
    }
    move.onfinish = landed
  })
}

/** Open the screen onto what is under it (which takes input from now on); resolves once it is gone.
 *  `fly` false: the menu's heading is covered, so the title does not fly to it. */
export function liftLoad(fly = true): Promise<void> {
  const el = root()
  if (!el || !up) return Promise.resolve()
  up = false
  stopTips?.()
  setBar(1)
  if (fly) flyTitle(el)
  el.classList.add('ebl-out')
  return new Promise((res) =>
    setTimeout(() => {
      if (!up) el.hidden = true
      res()
    }, LOAD.fade * 1000 + 50),
  )
}
