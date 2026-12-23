// The loading screen (Tim 16 Dec, see load-plan.ts): `#boot` in index.html, shown from the page's first byte and
// again for every match start. This file only moves the bar and the lines, and opens the screen onto what is under it;
// the showcase film and its captions run by themselves (the script beside them in index.html).
import { BOOT_ORDER, LOAD, MATCH_ORDER, barShare, openingShot, pickTip, stageShare, type BootStage, type MatchStage } from './load-plan.ts'

let shown = 0
let up = true // the page opens with the screen up

function root(): HTMLElement | null {
  return document.getElementById('boot')
}

function part(sel: string): HTMLElement | null {
  return root()?.querySelector<HTMLElement>(sel) ?? null
}

/** The film: running while the screen is up, paused while it is not. `from`: where it opens (s). */
function film(on: boolean, from?: number): void {
  const v = part('.ebl-film') as HTMLVideoElement | null
  if (!v || !v.src) return
  if (!on) return v.pause()
  if (from !== undefined && v.readyState > 0) v.currentTime = from
  void v.play().catch(() => {})
}

function setBar(share: number, jump = false): void {
  shown = jump ? share : barShare(shown, share)
  const bar = part('.ebl-bar i')
  if (!bar) return
  if (jump) bar.style.transition = 'none'
  bar.style.transform = `scaleX(${Math.max(0.02, shown).toFixed(3)})`
  if (jump) {
    void bar.offsetWidth
    bar.style.transition = ''
  }
  const pct = Math.round(Math.max(0.02, shown) * 100)
  const text = part('.ebl-pct')
  if (text) text.textContent = `${pct}%`
  part('.ebl-bar')?.setAttribute('aria-valuenow', String(pct))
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

/** Raise the screen for a match on `map` (`mode` above it), on a shot of the player's `element`; resolves once it covers the page (drawn twice). */
export async function showMatchLoad(map: string, mode: string, element: string): Promise<void> {
  const el = root()
  if (!el) return
  up = true
  const kicker = part('.ebl-kicker')
  const name = part('.ebl-name')
  const tip = part('.ebl-tip')
  if (kicker) kicker.textContent = mode
  if (name) name.textContent = map
  if (tip) tip.textContent = pickTip(Math.random())
  setBar(0, true)
  matchStage('field')
  el.hidden = false
  void el.offsetWidth
  el.classList.remove('ebl-out', 'ebl-fly')
  film(true, openingShot(element))
  await frames(2)
}

/** The tip line on the first load (the script has arrived by now). */
export function bootTip(): void {
  const tip = part('.ebl-tip')
  if (tip && !tip.textContent) tip.textContent = pickTip(Math.random())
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
  setBar(1)
  if (fly) flyTitle(el)
  el.classList.add('ebl-out')
  return new Promise((res) =>
    setTimeout(() => {
      if (!up) {
        el.hidden = true
        film(false)
      }
      res()
    }, LOAD.fade * 1000 + 50),
  )
}
