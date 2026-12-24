// The loading screen on the page: the fight behind, and over it the title, the bar, the stage and the tips.
import { TIMES, addLoadingStyles } from './loadingStyles.ts'
import { startScene, type SceneHost } from './sceneHost.ts'
import { TIPS, nextShare, stageFor, tipAt } from './tips.ts'
import { carve } from './titleLockup.ts'

export interface CombatLoadingOptions {
  /** where it goes (the page's body) */
  parent?: HTMLElement
  /** tips to turn through instead of the usual ones */
  tips?: readonly string[]
  /** false draws the fight on the page's own thread (for checks) */
  worker?: boolean
}

export interface CombatLoading {
  readonly element: HTMLElement
  /** How far loading is (0..1; it never goes back) and what is being done. Without a stage the screen names one itself. */
  setProgress(share: number, stage?: string): void
  /** Fill the bar, open the picture onto what is under it, and take everything away. Input goes through from the start of the fade. */
  unmount(): Promise<void>
  info(): { share: number; stage: string; scene: SceneHost['where']; stats: SceneHost['stats'] }
}

let current: CombatLoading | null = null

/** Put the loading screen up. While one is up, the same one comes back. */
export function mountCombatLoading(options: CombatLoadingOptions = {}): CombatLoading {
  if (current) return current
  addLoadingStyles()
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string, into: HTMLElement): HTMLElementTagNameMap[K] => {
    const el = document.createElement(tag)
    el.className = name
    into.append(el)
    return el
  }
  const root = document.createElement('div')
  root.className = 'ebcl-root'
  const back = make('div', 'ebcl-scene', root)
  make('div', 'ebcl-shade', root)
  const hud = make('div', 'ebcl-hud', root)
  const title = make('div', 'ebcl-title', hud)
  title.setAttribute('role', 'img')
  title.setAttribute('aria-label', 'Elemental Bases')
  for (const text of ['ELEMENTAL', 'BASES']) {
    const { svg, shape } = carve(text)
    const word = make('span', 'ebcl-word', title)
    word.innerHTML = `${svg}<span class="ebcl-glint"><i></i></span>`
    word.style.setProperty('--shape', `url("data:image/svg+xml,${encodeURIComponent(shape)}")`)
  }
  const load = make('div', 'ebcl-load', hud)
  const line = make('div', 'ebcl-line', load)
  const stageEl = make('p', 'ebcl-stage', line)
  stageEl.setAttribute('role', 'status')
  const pct = make('p', 'ebcl-pct', line)
  pct.setAttribute('aria-hidden', 'true')
  const bar = make('div', 'ebcl-bar', load)
  bar.setAttribute('role', 'progressbar')
  bar.setAttribute('aria-label', 'Loading')
  bar.setAttribute('aria-valuemin', '0')
  bar.setAttribute('aria-valuemax', '100')
  const fill = make('div', 'ebcl-fill', make('div', 'ebcl-track', bar))
  make('i', '', fill)
  const head = make('div', 'ebcl-head', bar)
  make('i', '', head)
  const tip = make('p', 'ebcl-tip', load)

  let share = 0
  let stage = ''
  const setProgress = (to: number, text?: string) => {
    if (gone) return
    share = nextShare(share, to)
    fill.style.transform = `translateX(${((share - 1) * 100).toFixed(2)}%)`
    head.style.transform = `translateX(${(share * 100).toFixed(2)}%)`
    const n = Math.round(share * 100)
    pct.textContent = `${n}%`
    bar.setAttribute('aria-valuenow', String(n))
    const said = text ?? stageFor(share)
    // (a screen reader hears each stage once, not each step of the bar)
    if (said !== stage) stageEl.textContent = stage = said
  }

  const tips = options.tips ?? TIPS
  const start = Math.random()
  let turn = 0
  tip.textContent = tipAt(tips, start, 0)
  let swap = 0
  const turning = window.setInterval(() => {
    if (tips.length < 2) return
    tip.classList.add('off')
    swap = window.setTimeout(() => {
      tip.textContent = tipAt(tips, start, ++turn)
      tip.classList.remove('off')
    }, 350)
  }, TIMES.tip * 1000)

  // keys must not reach what is being built underneath (a key let go still may, or it would hang)
  const hold = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.key)) return
    e.stopImmediatePropagation()
    e.preventDefault()
  }
  window.addEventListener('keydown', hold, true)

  let gone: Promise<void> | null = null
  setProgress(0)
  ;(options.parent ?? document.body).append(root)
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const scene = startScene(back, { touch: matchMedia('(pointer: coarse)').matches, calm }, options.worker ?? true)

  const wait = (s: number) => new Promise<void>((done) => setTimeout(done, s * 1000))
  const leave = async () => {
    await wait(TIMES.full)
    window.removeEventListener('keydown', hold, true)
    clearInterval(turning)
    clearTimeout(swap)
    root.classList.add('ebcl-out')
    await wait(TIMES.fade + 0.05)
    scene.stop()
    root.remove()
    if (current === api) current = null
  }
  const api: CombatLoading = {
    element: root,
    setProgress,
    unmount() {
      if (!gone) {
        setProgress(1)
        gone = leave()
      }
      return gone
    },
    info: () => ({ share, stage, scene: scene.where, stats: scene.stats }),
  }
  return (current = api)
}
