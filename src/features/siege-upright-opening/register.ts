// The walk-up before a siege on an upright phone: a tall picture with slim bars instead of a strip in the middle of a black
// screen with the commander's head cut off. A wide screen keeps the film as it is. No button; looks only. See README.md.
import { Vector3 } from 'three'
import { SiegeCutscene, type CutsceneOptions, type ShotId } from '../../bases/siege/cutscene/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { CSS, UPRIGHT, isUpright, lensFor } from './rules.ts'

const AHEAD = new Vector3()

/** What is used of the film's own (private) parts. The test fails if they are renamed. */
interface Film {
  readonly o: Pick<CutsceneOptions, 'camera' | 'ground'>
  readonly shot: ShotId
  film(): void
  lens(fov: number): void
}

const plugin: FeaturePlugin = {
  id: 'siege-upright-opening',
  label: 'Siege opening on an upright screen',
  modes: ['siege'],
  mount() {
    const proto = SiegeCutscene.prototype as unknown as Film
    const { film } = proto
    const upright = function (this: Film): void {
      film.call(this)
      // (the last shot glides into the game's own camera, which knows upright screens itself)
      const { shot } = this
      const { camera, ground } = this.o
      if (shot === 'behind' || !isUpright(camera.aspect)) return
      this.lens(lensFor(shot, camera.aspect))
      const nearer = UPRIGHT.nearer[shot]
      if (!nearer) return
      const at = camera.position.addScaledVector(camera.getWorldDirection(AHEAD), nearer)
      at.y = Math.max(at.y, ground(at.x, at.z) + UPRIGHT.clear)
      camera.updateMatrixWorld()
    }
    proto.film = upright
    const css = document.createElement('style')
    css.id = 'ebuo-css'
    css.textContent = CSS
    document.head.append(css)
    return () => {
      if (proto.film === upright) proto.film = film
      css.remove()
    }
  },
}

export default plugin
