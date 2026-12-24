// Puts the fight on the page: in a worker where the browser can, else on the page's own thread, else not at all (the
// painted sky of `loadingStyles.ts` stays).
import { CombatScene, type SceneOptions, type SceneStats } from './combatLoadingScene.ts'
import type { FromWorker, ToWorker } from './sceneWorker.ts'

export interface SceneHost {
  /** where it runs now; 'none' leaves the painted backdrop */
  readonly where: 'starting' | 'worker' | 'page' | 'none'
  readonly stats: SceneStats | null
  stop(): void
}

export function startScene(holder: HTMLElement, options: SceneOptions, useWorker = true): SceneHost {
  let where: SceneHost['where'] = 'starting'
  let stats: SceneStats | null = null
  let worker: Worker | null = null
  let scene: CombatScene | null = null
  let frame = 0
  let stopped = false
  let canvas = document.createElement('canvas')

  const size = () => ({ width: holder.clientWidth || innerWidth, height: holder.clientHeight || innerHeight, dpr: devicePixelRatio || 1 })
  const put = () => {
    canvas.className = 'ebcl-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    holder.append(canvas)
  }
  const show = () => canvas.classList.add('on')
  const dropWorker = () => {
    worker?.terminate()
    worker = null
  }

  const onPage = () => {
    if (stopped) return
    // (a canvas handed to a worker never comes back)
    canvas.remove()
    canvas = document.createElement('canvas')
    try {
      const s = (scene = new CombatScene(canvas, options))
      put()
      const { width, height, dpr } = size()
      s.resize(width, height, dpr)
      where = 'page'
      stats = s.stats
      const step = (now: number) => {
        if (scene !== s) return
        if (s.lost) return none()
        s.frame(now)
        if (s.stats.frames === 1) show()
        frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    } catch {
      none()
    }
  }
  const none = () => {
    scene = null
    where = 'none'
    canvas.remove()
  }

  const inWorker = (): boolean => {
    if (!useWorker || typeof Worker === 'undefined' || !canvas.transferControlToOffscreen) return false
    try {
      worker = new Worker(new URL('./sceneWorker.ts', import.meta.url), { type: 'module' })
      const off = canvas.transferControlToOffscreen()
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === 'ready') {
          where = 'worker'
          show()
        } else if (data.type === 'stats') stats = data.stats
        else {
          dropWorker()
          onPage()
        }
      }
      worker.onerror = () => {
        dropWorker()
        onPage()
      }
      put()
      worker.postMessage({ type: 'start', canvas: off, ...size(), options } satisfies ToWorker, [off])
      return true
    } catch {
      dropWorker()
      return false
    }
  }
  if (!inWorker()) onPage()

  const watch = new ResizeObserver(() => {
    const { width, height, dpr } = size()
    worker?.postMessage({ type: 'resize', width, height, dpr } satisfies ToWorker)
    scene?.resize(width, height, dpr)
  })
  watch.observe(holder)

  return {
    get where() {
      return where
    },
    get stats() {
      return stats
    },
    stop() {
      if (stopped) return
      stopped = true
      watch.disconnect()
      cancelAnimationFrame(frame)
      worker?.postMessage({ type: 'stop' } satisfies ToWorker)
      worker = null
      scene?.dispose()
      scene = null
      where = 'none'
      canvas.remove()
    },
  }
}
