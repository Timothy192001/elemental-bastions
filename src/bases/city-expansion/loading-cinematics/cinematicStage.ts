// Puts a cinematic on the page: in a worker where the browser can, else on the page's own thread, else not at all (the
// painted sky behind it stays).
import { CinematicRenderer, FIRST_SHOWN, type DrawOptions, type DrawStats } from './cinematicRenderer.ts'
import type { FromWorker, ToWorker } from './cinematicWorker.ts'

export interface CinematicStage {
  /** where it is drawn; 'none' leaves the painted sky */
  readonly where: 'starting' | 'worker' | 'page' | 'none'
  readonly stats: DrawStats | null
  /** why it is not drawn, or not in a worker */
  readonly problem: string
  stop(): void
}

export function startStage(holder: HTMLElement, options: DrawOptions, useWorker: boolean): CinematicStage {
  const state = { where: 'starting' as CinematicStage['where'], stats: null as DrawStats | null, problem: '' }
  let worker: Worker | null = null
  let renderer: CinematicRenderer | null = null
  let frame = 0
  let stopped = false

  const size = () => ({ width: holder.clientWidth || innerWidth, height: holder.clientHeight || innerHeight, dpr: devicePixelRatio || 1 })
  const fresh = (): HTMLCanvasElement => {
    // (a canvas given to a worker, or that has lost its picture, never comes back)
    holder.replaceChildren()
    const canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    holder.append(canvas)
    return canvas
  }
  const show = () => holder.classList.add('on')

  const none = (why: unknown) => {
    state.problem = String(why)
    state.where = 'none'
    renderer = null
    holder.classList.remove('on')
    holder.replaceChildren()
  }
  const onPage = () => {
    if (stopped) return
    try {
      const r = (renderer = new CinematicRenderer(fresh(), options))
      const { width, height, dpr } = size()
      r.resize(width, height, dpr)
      state.stats = r.stats
      const step = (now: number) => {
        if (renderer !== r) return
        try {
          if (r.lost) throw new Error('the graphics card was taken away')
          if (r.frame(now) && r.stats.frames === FIRST_SHOWN) {
            state.where = 'page'
            show()
          }
          frame = requestAnimationFrame(step)
        } catch (e) {
          none(e)
        }
      }
      frame = requestAnimationFrame(step)
    } catch (e) {
      none(e)
    }
  }
  const leaveWorker = (why: unknown) => {
    if (!worker) return
    state.problem = String(why)
    worker.terminate()
    worker = null
    onPage()
  }
  const inWorker = (): boolean => {
    if (!useWorker || typeof Worker === 'undefined' || !HTMLCanvasElement.prototype.transferControlToOffscreen) return false
    try {
      const w = (worker = new Worker(new URL('./cinematicWorker.ts', import.meta.url), { type: 'module' }))
      w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (worker !== w) return
        if (data.type === 'ready') {
          state.where = 'worker'
          show()
        } else if (data.type === 'stats') state.stats = data.stats
        else leaveWorker(data.why)
      }
      w.onerror = (e) => {
        if (worker === w) leaveWorker(e.message || 'the worker did not start')
      }
      const canvas = fresh().transferControlToOffscreen()
      w.postMessage({ type: 'start', canvas, ...size(), options } satisfies ToWorker, [canvas])
      return true
    } catch (e) {
      state.problem = String(e)
      worker?.terminate()
      worker = null
      return false
    }
  }
  if (!inWorker()) onPage()

  const watch = new ResizeObserver(() => {
    const { width, height, dpr } = size()
    worker?.postMessage({ type: 'resize', width, height, dpr } satisfies ToWorker)
    renderer?.resize(width, height, dpr)
  })
  watch.observe(holder)

  return {
    get where() {
      return state.where
    },
    get stats() {
      return state.stats
    },
    get problem() {
      return state.problem
    },
    stop() {
      if (stopped) return
      stopped = true
      watch.disconnect()
      cancelAnimationFrame(frame)
      // (the worker gives its graphics memory back and closes itself)
      worker?.postMessage({ type: 'stop' } satisfies ToWorker)
      worker = null
      renderer?.dispose()
      renderer = null
      state.where = 'none'
    },
  }
}
