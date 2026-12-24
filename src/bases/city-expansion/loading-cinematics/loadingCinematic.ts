// The loading cinematic on the page: the faction's scene, and over it the name, the bar, the stage and the tips. The host
// feeds it progress; when the share reaches 1 it opens onto what is underneath and calls `onComplete`, once.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { CINEMATIC_SCENES, hex, stageFor } from './cinematicScenes.ts'
import { startStage, type CinematicStage } from './cinematicStage.ts'
import { TIMES, addCinematicStyles } from './cinematicStyles.ts'
import { TOPIC_NAMES, tipsFor, type CinematicTip } from './cinematicTips.ts'
import { GLIDE, createEpicBar } from './progressBarEpic.ts'

export interface CinematicResult {
  faction: FactionId
  /** how long the screen was up (s) */
  seconds: number
}

export interface LoadingCinematicOptions {
  faction: FactionId
  /** the headline (the city's name); the scene's own title without it */
  title?: string
  /** The screen begins to open: what is underneath is seen, and takes input, from now on. */
  onReveal?(): void
  /** Loading is done and the screen is gone. Called once, never after `cancel`. */
  onComplete?(result: CinematicResult): void
  /** up for at least this long (s), so that a quick load is not a flash */
  minSeconds?: number
  /** tips to turn through instead of the usual ones */
  tips?: readonly CinematicTip[]
  /** less motion, whatever the device says (the game's own setting) */
  reduceMotion?: boolean
  /** where it goes (the page's body) */
  parent?: HTMLElement
  /** for checks: false draws on the page's own thread, `at` holds the scene at a second */
  worker?: boolean
  at?: number
}

export interface LoadingCinematic {
  readonly element: HTMLElement
  readonly faction: FactionId
  /** Settles when the screen is gone: with the result, or with null after `cancel`. */
  readonly done: Promise<CinematicResult | null>
  /** How far loading is (0..1; it never goes back) and what is being done; the scene has lines of its own. 1 completes it. */
  setProgress(share: number, stage?: string): void
  /** The same as `setProgress(1)`. */
  finish(stage?: string): Promise<CinematicResult | null>
  /** Loading failed or was left: away at once, and `onComplete` is not called. */
  cancel(): void
  info(): { share: number; drawn: CinematicStage['where']; stats: CinematicStage['stats']; problem: string }
}

const MIN_SECONDS = 1.2

let current: LoadingCinematic | null = null

/** Put the cinematic up. One that is still up is cancelled first. */
export function playLoadingCinematic(options: LoadingCinematicOptions): LoadingCinematic {
  current?.cancel()
  addCinematicStyles()
  const { faction } = options
  const scene = CINEMATIC_SCENES[faction]
  const colors = FACTION_COLORS[faction]
  const calm = options.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches
  const touch = matchMedia('(pointer: coarse)').matches
  const began = performance.now()

  const root = document.createElement('div')
  root.className = `eblc-root eblc-${faction}${calm ? ' eblc-calm' : ''}`
  const [top, mid, low, ground] = scene.backdrop
  const vars = { top, mid, low, ground, accent: scene.accent, main: hex(colors.main), deep: hex(colors.dark) }
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(`--${name}`, value)
  root.innerHTML = '<div class="eblc-scene"></div><div class="eblc-shade"></div><div class="eblc-hud"><p class="eblc-kicker"></p><h2 class="eblc-title"></h2><p class="eblc-tip"><b></b><span></span></p></div>'
  const part = (sel: string) => root.querySelector<HTMLElement>(sel)!
  part('.eblc-kicker').textContent = scene.kicker
  part('.eblc-title').textContent = options.title ?? scene.title
  const bar = createEpicBar(faction, scene.stages.map(([from]) => from).filter((from) => from > 0 && from < 1))
  const tip = part('.eblc-tip')
  tip.before(bar.element)

  const tips = options.tips ?? tipsFor(faction, touch, Math.random())
  let turn = 0
  const tell = () => {
    const now = tips[turn % tips.length]
    part('.eblc-tip b').textContent = now ? TOPIC_NAMES[now.topic] : ''
    part('.eblc-tip span').textContent = now?.text ?? ''
  }
  tell()
  let swap = 0
  const turning = window.setInterval(() => {
    if (tips.length < 2) return
    tip.classList.add('off')
    swap = window.setTimeout(() => {
      turn++
      tell()
      tip.classList.remove('off')
    }, TIMES.swap * 1000)
  }, TIMES.tip * 1000)

  // keys do not reach what is being built underneath (a key let go still does, or it would hang)
  const hold = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.key)) return
    e.stopImmediatePropagation()
    e.preventDefault()
  }
  window.addEventListener('keydown', hold, true)

  bar.set(0, stageFor(scene, 0))
  ;(options.parent ?? document.body).append(root)
  const stage = startStage(part('.eblc-scene'), { faction, touch, calm, at: options.at }, options.worker ?? true)

  let phase: 'loading' | 'closing' | 'gone' = 'loading'
  let timer = 0
  let settle: (result: CinematicResult | null) => void = () => {}
  const done = new Promise<CinematicResult | null>((res) => (settle = res))

  const letGo = () => window.removeEventListener('keydown', hold, true)
  const remove = () => {
    phase = 'gone'
    letGo()
    clearTimeout(timer)
    clearTimeout(swap)
    clearInterval(turning)
    bar.dispose()
    stage.stop()
    root.remove()
    if (current === api) current = null
  }
  const open = () => {
    letGo()
    root.classList.add('eblc-out')
    timer = window.setTimeout(() => {
      remove()
      const result = { faction, seconds: (performance.now() - began) / 1000 }
      // (settled first: a host's error in its own callback leaves nothing hanging)
      settle(result)
      options.onComplete?.(result)
    }, TIMES.fade * 1000 + 50)
    options.onReveal?.()
  }

  const api: LoadingCinematic = {
    element: root,
    faction,
    done,
    setProgress(share, line) {
      if (phase !== 'loading') return
      bar.set(share, line ?? stageFor(scene, Math.max(bar.share, Number.isFinite(share) ? share : 0)))
      if (bar.share < 1) return
      phase = 'closing'
      const up = (performance.now() - began) / 1000
      timer = window.setTimeout(open, Math.max(GLIDE + 0.15, (options.minSeconds ?? MIN_SECONDS) - up) * 1000)
    },
    finish(line) {
      api.setProgress(1, line)
      return done
    },
    cancel() {
      if (phase === 'gone') return
      remove()
      settle(null)
    },
    info: () => ({ share: bar.share, drawn: stage.where, stats: stage.stats, problem: stage.problem }),
  }
  return (current = api)
}
