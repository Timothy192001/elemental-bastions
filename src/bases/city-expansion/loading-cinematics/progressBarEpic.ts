// The faction's progress bar. It glides to each share by CSS transition, which the browser keeps running while the page
// is busy; only the number beside it needs the page's own time.
import type { FactionId } from '../../core/index.ts'

/** Seconds the bar takes to reach a new share. */
export const GLIDE = 0.55

/** The bar never runs backwards, and nonsense leaves it where it is. */
export function nextShare(shown: number, asked: number): number {
  return Number.isFinite(asked) ? Math.max(shown, Math.min(1, asked)) : shown
}

/** The number on its way from `from` to `to` (0..1), `t` seconds after it set out: the same curve as the bar's. */
export function glide(from: number, to: number, t: number): number {
  const k = Math.max(0, Math.min(1, t / GLIDE))
  return from + (to - from) * (1 - (1 - k) ** 3)
}

/** The faction's sign at the head of the bar (24 x 24): a flame, a wave, a cut stone, a gust. */
const SIGNS: Readonly<Record<FactionId, string>> = {
  flame: '<path d="M12 2c1 4 6 6.500 6 12a6 6 0 0 1-12 0c0-2.500 1.200-4 2.500-5.500.3 1.500 1 2.300 2 2.800C10 8 10.500 5 12 2z"/>',
  tide: '<path d="M2 15c3-8 8-11 13-9 3 1.200 4 4 2.500 6-1.200 1.600-3.700 1.200-4-.6-2 1.600-1.500 4.600 1.500 5.600 2.500.8 5 0 7-1.500-2 4-6 5.500-10 5.500S4.500 19.500 2 15z"/>',
  stone: '<path d="M8 3h7l6 8-3 9H7l-4-8zM9.500 6l-3 6 2.500 5h6.500l2-5.500L14 6z" fill-rule="evenodd"/>',
  gale: '<path d="M2 8h11a2.500 2.500 0 1 0-2.500-2.500M2 12h16a3 3 0 1 1-3 3M2 16h8a2.500 2.500 0 1 1-2.500 2.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
}

export interface EpicBar {
  readonly element: HTMLElement
  readonly share: number
  /** Glide to `share` (0..1; never back) and say what is being done. */
  set(share: number, stage: string): void
  dispose(): void
}

export function createEpicBar(faction: FactionId, ticks: readonly number[]): EpicBar {
  const element = document.createElement('div')
  element.className = 'eblc-load'
  element.innerHTML = `<div class="eblc-line"><p class="eblc-stage" role="status"></p><p class="eblc-pct" aria-hidden="true">0%</p></div>
    <div class="eblc-bar" role="progressbar" aria-label="Loading your city" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <span class="eblc-sign"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${SIGNS[faction]}</svg></span>
      <div class="eblc-frame"><div class="eblc-track"><div class="eblc-fill"><i></i></div></div><div class="eblc-head"><i></i></div></div>
    </div>`
  const part = <T extends HTMLElement>(name: string) => element.querySelector<T>(`.eblc-${name}`)!
  const [stageEl, pct, bar, frame, fill, head] = ['stage', 'pct', 'bar', 'frame', 'fill', 'head'].map((n) => part(n))
  for (const t of ticks) {
    const tick = document.createElement('b')
    tick.style.left = `${t * 100}%`
    frame.append(tick)
  }
  let share = 0
  let stage = ''
  let from = 0
  let shown = 0
  let since = 0
  let counting = 0
  const count = (now: number) => {
    shown = glide(from, share, (now - since) / 1000)
    pct.textContent = `${Math.round(shown * 100)}%`
    counting = shown < share ? requestAnimationFrame(count) : 0
  }
  return {
    element,
    get share() {
      return share
    },
    set(to, line) {
      const next = nextShare(share, to)
      if (next !== share) {
        from = shown
        since = performance.now()
        share = next
        fill.style.transform = `translateX(${((share - 1) * 100).toFixed(2)}%)`
        head.style.transform = `translateX(${(share * 100).toFixed(2)}%)`
        bar.setAttribute('aria-valuenow', String(Math.round(share * 100)))
        bar.classList.toggle('full', share === 1)
        if (!counting) counting = requestAnimationFrame(count)
      }
      // (a screen reader hears each stage once, not each step of the bar)
      if (line !== stage) stageEl.textContent = stage = line
    },
    dispose() {
      cancelAnimationFrame(counting)
    },
  }
}
