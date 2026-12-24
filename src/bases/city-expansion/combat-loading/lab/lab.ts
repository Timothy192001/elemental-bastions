// Look at the loading screen on its own: `npm run dev`, then /src/bases/city-expansion/combat-loading/lab/
//   (nothing)      loads for ten seconds, then opens
//   ?hold=0.6      stays at 60%
//   ?at=2.1        the fight held at that second of its loop (`window.lab.at(t)` for another)
//   ?worker=0      drawn on the page's own thread
import { CombatScene } from '../combatLoadingScene.ts'
import { mountCombatLoading } from '../index.ts'

const q = new URLSearchParams(location.search)
const still = q.get('at')
const screen = mountCombatLoading({ worker: q.get('worker') !== '0' })
const hold = q.get('hold')

let at: ((t: number) => void) | null = null
if (still !== null) {
  const back = screen.element.querySelector('.ebcl-scene') as HTMLElement
  const canvas = document.createElement('canvas')
  canvas.className = 'ebcl-canvas on'
  back.append(canvas)
  const scene = new CombatScene(canvas, { touch: matchMedia('(pointer: coarse)').matches, calm: q.has('calm') })
  at = (t) => {
    scene.resize(innerWidth, innerHeight, devicePixelRatio)
    scene.frame(performance.now(), t)
  }
  // (the running one is hidden under it)
  requestAnimationFrame(() => at?.(Number(still)))
}
if (hold !== null) screen.setProgress(Number(hold))
else {
  let k = 0
  const timer = setInterval(() => {
    screen.setProgress((k += 0.02))
    if (k < 1) return
    clearInterval(timer)
    void screen.unmount()
  }, 200)
}
Object.assign(window, { lab: { screen, at, mountCombatLoading } })
