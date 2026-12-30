// One broken pixel no longer turns the picture black (README.md). Looks only, and no work of its own in a frame.
import { HeatHazeShader } from '../../game/surfaces.ts'
import type { FeaturePlugin } from '../types.ts'
import { guarded } from './rules.ts'

const was = HeatHazeShader.fragmentShader
const guard = (): void => {
  HeatHazeShader.fragmentShader = guarded(was)
}

// (at once, not in `mount`: the game makes its first pipeline, which copies this text, just before it mounts the features)
guard()

const plugin: FeaturePlugin = {
  id: 'siege-no-blackouts',
  label: 'No black screens in a siege',
  mount() {
    guard()
    if (HeatHazeShader.fragmentShader === was) console.warn('siege-no-blackouts: the heat shimmer pass has changed, nothing is guarded')
    return () => {
      HeatHazeShader.fragmentShader = was
    }
  },
}

export default plugin
