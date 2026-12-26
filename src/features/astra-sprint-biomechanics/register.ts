import { MotionBody } from '../../game/motion-body.ts'
import type { FeaturePlugin } from '../types.ts'
import { runningStride } from './stride.ts'

const plugin: FeaturePlugin = {
  id: 'astra-sprint-biomechanics',
  label: 'Running stride',
  mount() {
    MotionBody.strideLayer = runningStride
    return () => {
      if (MotionBody.strideLayer === runningStride) MotionBody.strideLayer = undefined
    }
  },
}

export default plugin
