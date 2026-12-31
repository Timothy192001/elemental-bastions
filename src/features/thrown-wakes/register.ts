// What flies leaves behind what it is made of: a thrown rock drags dust instead of a golden beam, a wave spray and a blade of
// wind strands of air instead of hard white lines, and a trail whose shot has landed closes to a point instead of hanging in
// the air sawn off. Looks only; nothing on the page. README.md.
//
// Four features each draw something behind the same shot. This one draws nothing: it paints the ribbon of
// `combat-trails-sparks` anew, closes the trails, and keeps the two that glow (`astra-ref-ability-cast-vfx`,
// `astra-cast-vfx-light-spill`) and the dark band of `daylight-cast-clarity` away from rock.
import { Effects as Spill } from '../astra-cast-vfx-light-spill/effects.ts'
import { Batch as CastBatch } from '../astra-ref-ability-cast-vfx/batch.ts'
import { CastEffects } from '../astra-ref-ability-cast-vfx/effects.ts'
import trails from '../combat-trails-sparks/register.ts'
import { FLIERS, Ribbons, TRACKS } from '../combat-trails-sparks/ribbons.ts'
import { LOOK } from '../combat-trails-sparks/rules.ts'
import clarity from '../daylight-cast-clarity/register.ts'
import type { FeaturePlugin } from '../types.ts'
import { DUST, closing, shines } from './rules.ts'
import { WAKE_FRAGMENT } from './wake.ts'

function mount(): () => void {
  let live = true
  const ribbons = Ribbons.prototype
  const batch = CastBatch.prototype
  const cast = CastEffects.prototype
  const spill = Spill.prototype
  const was = { row: ribbons['row'], trail: batch.trail, shot: cast['shot'], fly: spill['fly'] }

  const row = (ribbons['row'] = function (this: Ribbons, out, n, t, i, s, last, shut) {
    was.row.call(this, out, n, t, i, s, last, shut)
    if (!live || shut) return
    // (the newest place is no time old for as long as something flies there)
    const rows = this['rows']
    const share = closing((i + s / 2) / last, rows[(t * rows.length) / TRACKS + 3])
    // dust billows out, and has no dark band behind it: that one was painted as slabs, and looked like planks
    const wide = t < FLIERS * 2 && this['look'][t] === LOOK.stone ? (this === clarity.now?.ribbons ? 0 : DUST) : 1
    if (share * wide === 1) return
    for (let v = n * 2; v < n * 2 + 2; v++) {
      out.way[v * 4 + 3] *= share * wide
      out.look[v * 4 + 2] *= wide ? share : 0
    }
  })
  const trail = (batch.trail = function (this: CastBatch, el, width, path, k, count, life) {
    const o = this['count'] * STRIDE
    was.trail.call(this, el, width, path, k, count, life)
    // (13: how strong and wide a piece is where it is newest; 0 there and the glow runs out to nothing)
    if (live && k === 4 && path[3] > 0 && this['count'] * STRIDE > o) this.data[o + 13] = 0
  })
  const shot = (cast['shot'] = function (this: CastEffects, t, limit) {
    if (!live || shines(t.el === 'earth', t.kind)) was.shot.call(this, t, limit)
  })
  const fly = (spill['fly'] = function (this: Spill, el, x, y, z, floor, r, vx, vy, vz, age) {
    if (!live || el !== 'stone') was.fly.call(this, el, x, y, z, floor, r, vx, vy, vz, age)
  })

  const paint = trails.now?.pictures.ribbons.material
  const before = paint?.fragmentShader
  if (paint) {
    paint.fragmentShader = WAKE_FRAGMENT
    paint.needsUpdate = true
  }

  return () => {
    // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
    live = false
    if (ribbons['row'] === row) ribbons['row'] = was.row
    if (batch.trail === trail) batch.trail = was.trail
    if (cast['shot'] === shot) cast['shot'] = was.shot
    if (spill['fly'] === fly) spill['fly'] = was.fly
    if (paint && before) {
      paint.fragmentShader = before
      paint.needsUpdate = true
    }
  }
}

/** Numbers an instance of the cast batch takes (`stride` there; the test says so if it changes). */
const STRIDE = 20

const plugin: FeaturePlugin = {
  id: 'thrown-wakes',
  label: 'What thrown moves leave behind',
  mount,
}

export default plugin
