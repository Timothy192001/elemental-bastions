// The loading screen (Tim 16 Dec, see load-plan.ts): `#boot` in index.html, shown from the page's first byte and
// again for every match start. This file only moves the bar, the lines and the fade; the art runs on CSS.
import { BOOT_ORDER, LOAD, MATCH_ORDER, barShare, pickTip, stageShare, type BootStage, type MatchStage } from './load-plan.ts'

let shown = 0
let up = true // the page opens with the screen up

function root(): HTMLElement | null {
  return document.getElementById('boot')
}

function part(sel: string): HTMLElement | null {
  return root()?.querySelector<HTMLElement>(sel) ?? null
}

/** The trailer (index.html starts it on the first load): running while the screen is up, paused while it is not. */
function film(on: boolean): void {
  const v = part('.ebl-film') as HTMLVideoElement | null
  if (!v || !v.src) return
  if (on) void v.play().catch(() => {})
  else v.pause()
}

function setBar(share: number, jump = false): void {
  shown = jump ? share : barShare(shown, share)
  const bar = part('.ebl-bar i')
  if (!bar) return
  if (jump) bar.style.transition = 'none'
  bar.style.transform = `scaleX(${Math.max(0.03, shown).toFixed(3)})`
  if (jump) {
    void bar.offsetWidth
    bar.style.transition = ''
  }
}

function setStep(text: string): void {
  const step = part('.ebl-step')
  if (step) step.textContent = `${text}…`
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

/** Raise the screen for a match on `map` (`mode` above it); resolves once it covers the page (drawn twice). */
export async function showMatchLoad(map: string, mode: string): Promise<void> {
  const el = root()
  if (!el) return
  up = true
  const kicker = part('.ebl-kicker')
  const name = part('.ebl-name')
  const tip = part('.ebl-tip')
  if (kicker) kicker.textContent = `${mode} · marching to`
  if (name) name.textContent = map
  if (tip) tip.textContent = pickTip(Math.random())
  setBar(0, true)
  matchStage('field')
  el.hidden = false
  void el.offsetWidth
  el.classList.remove('ebl-out')
  film(true)
  await frames(2)
}

/** The tip line on the first load (the script has arrived by now). */
export function bootTip(): void {
  const tip = part('.ebl-tip')
  if (tip && !tip.textContent) tip.textContent = pickTip(Math.random())
}

/** Fade the screen out; resolves once it is gone. */
export function liftLoad(): Promise<void> {
  const el = root()
  if (!el || !up) return Promise.resolve()
  up = false
  setBar(1)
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
