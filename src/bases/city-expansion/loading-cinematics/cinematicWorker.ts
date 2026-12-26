// The cinematic on a thread of its own: it keeps moving while the page is busy building the city.
import { CinematicRenderer, FIRST_SHOWN, type DrawOptions, type DrawStats } from './cinematicRenderer.ts'

export type ToWorker =
  | { type: 'start'; canvas: OffscreenCanvas; width: number; height: number; dpr: number; options: DrawOptions }
  | { type: 'resize'; width: number; height: number; dpr: number }
  | { type: 'stop' }
export type FromWorker = { type: 'ready' } | { type: 'stats'; stats: DrawStats } | { type: 'failed'; why: string }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null
  postMessage(message: FromWorker): void
  requestAnimationFrame?(f: (now: number) => void): number
  close(): void
}

let renderer: CinematicRenderer | null = null

const next = (): void => {
  if (scope.requestAnimationFrame) scope.requestAnimationFrame(loop)
  else setTimeout(() => loop(performance.now()), 16)
}

function loop(now: number): void {
  if (!renderer) return
  try {
    if (renderer.lost) throw new Error('the graphics card was taken away')
    if (renderer.frame(now)) {
      const { frames } = renderer.stats
      if (frames === FIRST_SHOWN) scope.postMessage({ type: 'ready' })
      if (frames % 30 === 1) scope.postMessage({ type: 'stats', stats: { ...renderer.stats } })
    }
    next()
  } catch (e) {
    renderer = null
    scope.postMessage({ type: 'failed', why: String(e) })
  }
}

scope.onmessage = ({ data }) => {
  if (data.type === 'start') {
    try {
      renderer = new CinematicRenderer(data.canvas, data.options)
      renderer.resize(data.width, data.height, data.dpr)
      next()
    } catch (e) {
      scope.postMessage({ type: 'failed', why: String(e) })
    }
  } else if (data.type === 'resize') renderer?.resize(data.width, data.height, data.dpr)
  else {
    renderer?.dispose()
    renderer = null
    scope.close()
  }
}
