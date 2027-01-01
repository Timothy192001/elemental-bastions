import { mix, ramp } from '../../game/motion-math.ts'
import { Jaw } from '../astra-dynamic-facial-expressions/jaw.ts'
import type { FeaturePlugin } from '../types.ts'

// Jaw stores seven floats per point: vertex, opening XYZ, cheek YZ and recess shading.
const stride = 7

function shape(jaw: Jaw): void {
  const t = jaw['table']
  const { position, normal } = jaw['skin'].geometry.attributes
  if (!normal || normal.count !== position.count) return

  // Locate the centre fold from the jaw's existing shadow mask, in bind space.
  let seam = -1
  for (let i = 0; i < t.length; i += stride) {
    const v = t[i]
    if (t[i + 6] > 0.9 && Math.abs(position.getX(v)) < 0.0035
      && (seam < 0 || position.getZ(v) < position.getZ(seam))) seam = v
  }
  if (seam < 0) return

  const centre = position.getY(seam), recess = position.getZ(seam)
  for (let i = 0; i < t.length; i += stride) {
    const v = t[i]
    const x = position.getX(v) * 1000
    const y = (position.getY(v) - centre) * 1000
    if (Math.abs(x) >= 23 || Math.abs(y) >= 3.5 || position.getZ(v) < 0.065) continue

    // Where the two rims overlap in height, the upper lip faces down
    // and the lower lip faces up. Fade back to the original jaw at the
    // corners and on outward-facing skin.
    const ny = normal.getY(v)
    const middle = 1 - ramp(Math.abs(x), 6, 27)
    // Follow the curved crease in millimetres, as in Jaw.fit. Keep
    // its deepest points together midway through the opening. The phone
    // mesh joins them into larger triangles that otherwise turn inside out.
    const depth = (position.getZ(v) - recess) * 1000 + 0.018 * x * x
    const back = 1 - ramp(depth, 1.85, 2.9)
    const confidence = Math.max(back, ramp(Math.abs(ny), 0.15, 0.55)) * (1 - ramp(Math.abs(y), 2, 3.5))
      * (1 - ramp(Math.abs(x), 14, 23))
    // Retain the jaw's 1.8 mm lift and 10.5 mm drop at the outer rims.
    const drop = mix(ny > 0 ? middle : 0, middle * 0.46, back)
    t[i + 6] = Math.max(t[i + 6], middle * (1 - ramp(depth, 2.4, 3.6)) * confidence)
    t[i + 1] = mix(t[i + 1], -x * drop * 0.000065, confidence)
    t[i + 2] = mix(t[i + 2], 0.0018 * middle - 0.0123 * drop, confidence)
    t[i + 3] = mix(t[i + 3], -0.003 * drop - 0.0025 * t[i + 6], confidence)
  }
}

const plugin: FeaturePlugin = {
  id: 'lip-contour',
  label: 'Follow the lip contours when the jaw opens',
  mount() {
    let live = true
    const fit = Jaw.fit
    const contour = Jaw.fit = (root) => {
      const jaw = fit(root)
      if (live && jaw) shape(jaw)
      return jaw
    }
    return () => {
      live = false
      if (Jaw.fit === contour) Jaw.fit = fit
    }
  },
}

export default plugin
