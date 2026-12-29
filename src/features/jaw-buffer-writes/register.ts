import { BufferAttribute, DynamicDrawUsage } from 'three'
import { ramp } from '../../game/motion-math.ts'
import { Jaw } from '../astra-dynamic-facial-expressions/jaw.ts'
import type { FeaturePlugin } from '../types.ts'

// Keep a full upload after Three clears the ranges. If the face writer
// queued a partial upload, widen it to include the jaw without a new range.
function upload(a: BufferAttribute, area: { start: number; count: number }): void {
  const range = a.updateRanges[0]
  if (range) {
    const end = Math.max(range.start + range.count, area.start + area.count)
    range.start = Math.min(range.start, area.start)
    range.count = end - range.start
  }
  a.needsUpdate = true
}

// Preserve Three's conversions for packed and normalized attributes.
function floats(p: BufferAttribute, c?: BufferAttribute): boolean {
  return p.itemSize === 3 && !p.normalized && p.array instanceof Float32Array &&
    (!c || ((c.itemSize === 3 || c.itemSize === 4) && !c.normalized && c.array instanceof Float32Array))
}

const plugin: FeaturePlugin = {
  id: 'jaw-buffer-writes',
  label: 'Direct jaw and cheek animation on fighter face buffers',
  mount() {
    let live = true
    const apply = Jaw.prototype.apply
    const write = Jaw.prototype.apply = function (this: Jaw, motion) {
      if (!live) return apply.call(this, motion)
      const a = this['skin'].geometry.attributes
      const p = a.position, color = a.color
      const c = color instanceof BufferAttribute && color.usage === DynamicDrawUsage ? color : undefined
      if (!(p instanceof BufferAttribute) || p.usage !== DynamicDrawUsage || !floats(p, c)) {
        return apply.call(this, motion)
      }

      // Use Jaw.fit's seven values per vertex and fill its existing six
      // restore slots so either writer can take over on the next frame.
      this['position'] = p
      this['color'] = c
      const t = this['table'], r = this['rest'], xyz = p.array
      const open = motion.open, cheek = motion.cheek
      const shadow = ramp(open, 0, 0.42)
      for (let i = 0, j = 0; i < t.length; i += 7, j += 6) {
        const v = t[i] * 3
        r[j] = xyz[v]
        r[j + 1] = xyz[v + 1]
        r[j + 2] = xyz[v + 2]
        xyz[v] = r[j] + t[i + 1] * open
        xyz[v + 1] = r[j + 1] + t[i + 2] * open + t[i + 4] * cheek
        xyz[v + 2] = r[j + 2] + t[i + 3] * open + t[i + 5] * cheek
        if (c && t[i + 6]) {
          const at = t[i] * c.itemSize, rgb = c.array, k = t[i + 6] * shadow
          r[j + 3] = rgb[at]
          r[j + 4] = rgb[at + 1]
          r[j + 5] = rgb[at + 2]
          rgb[at] = r[j + 3] * (1 - 0.965 * k)
          rgb[at + 1] = r[j + 4] * (1 - 0.996 * k)
          rgb[at + 2] = r[j + 5] * (1 - 0.99 * k)
        }
      }
      upload(p, this['span'])
      if (c) upload(c, this['tint'])
    }

    // Restore the exact attributes saved by apply, even if the fighter
    // changed detail levels. The currently attached mesh may be shared.
    const restore = Jaw.prototype.restore
    const reset = Jaw.prototype.restore = function (this: Jaw, flush = false) {
      const p = this['position'], c = this['color']
      if (!live || !p || !floats(p, c)) return restore.call(this, flush)
      const t = this['table'], r = this['rest'], xyz = p.array
      for (let i = 0, j = 0; i < t.length; i += 7, j += 6) {
        const v = t[i] * 3
        xyz[v] = r[j]
        xyz[v + 1] = r[j + 1]
        xyz[v + 2] = r[j + 2]
        if (c && t[i + 6]) {
          const at = t[i] * c.itemSize, rgb = c.array
          rgb[at] = r[j + 3]
          rgb[at + 1] = r[j + 4]
          rgb[at + 2] = r[j + 5]
        }
      }
      if (flush) {
        upload(p, this['span'])
        if (c) upload(c, this['tint'])
      }
      this['position'] = this['color'] = undefined
    }

    return () => {
      live = false
      if (Jaw.prototype.apply === write) Jaw.prototype.apply = apply
      if (Jaw.prototype.restore === reset) Jaw.prototype.restore = restore
    }
  },
}

export default plugin
