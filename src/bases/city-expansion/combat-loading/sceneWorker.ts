// The fight on a thread of its own: it keeps moving while the page is busy building the city.
import { CombatScene, type SceneOptions } from './combatLoadingScene.ts'

export type ToWorker =
  | { type: 'start'; canvas: OffscreenCanvas; width: number; height: number; dpr: number; options: SceneOptions }
  | { type: 'resize'; width: number; height: number; dpr: number }
  | { type: 'stop' }
export type FromWorker = { type: 'ready' } | { type: 'failed'; why: string } | { type: 'stats'; stats: CombatScene['stats'] }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null
  postMessage(message: FromWorker): void
  requestAnimationFrame?(f: (t: number) => void): number
  close(): void
}

let scene: CombatScene | null = null

function loop(now: number): void {
  if (!scene) return
  if (scene.lost) {
    scene = null
    return scope.postMessage({ type: 'failed', why: 'the graphics card was taken away' })
  }
  scene.frame(now)
  if (scene.stats.frames === 1) scope.postMessage({ type: 'ready' })
  if (scene.stats.frames % 30 === 1) scope.postMessage({ type: 'stats', stats: { ...scene.stats } })
  next()
}

function next(): void {
  if (scope.requestAnimationFrame) scope.requestAnimationFrame(loop)
  else setTimeout(() => loop(performance.now()), 16)
}

scope.onmessage = ({ data }) => {
  if (data.type === 'start') {
    try {
      scene = new CombatScene(data.canvas, data.options)
      scene.resize(data.width, data.height, data.dpr)
      next()
    } catch (err) {
      scope.postMessage({ type: 'failed', why: String(err) })
    }
  } else if (data.type === 'resize') scene?.resize(data.width, data.height, data.dpr)
  else {
    scene?.dispose()
    scene = null
    scope.close()
  }
}
