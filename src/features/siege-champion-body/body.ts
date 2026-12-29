// What a siege champion is drawn with gets the piece of shader of glass.ts, and tells where it stands. Fetched with the first
// siege, as the champions are.
import type { Mesh } from 'three'
import { SiegeBossModel } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import type { BossState } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import { glaze } from './glass.ts'

/** The champion that was posed last. */
export interface Seen {
  model: SiegeBossModel | null
  /** m off the ground */
  y: number
  state: BossState
}

/** From now on every champion is seen through; `posed` is called each time one is. Returns what takes it back. */
export function watch(seen: Seen, posed: () => void): () => void {
  const proto = SiegeBossModel.prototype
  const { pose, dispose } = proto
  const known = new WeakSet<SiegeBossModel>()
  const mine = proto.pose = function (dt, x, ground, z, yaw, v) {
    pose.call(this, dt, x, ground, z, yaw, v)
    if (!known.has(this)) {
      // (posed once as it is made, before anything of it is compiled; its armour wears the same materials)
      known.add(this)
      for (const o of this.root.children) if ((o as Mesh).isMesh && o.name.startsWith('siege-boss-')) glaze((o as Mesh).material as Parameters<typeof glaze>[0])
    }
    seen.model = this
    seen.y = v.y
    seen.state = v.state
    posed()
  }
  const gone = proto.dispose = function () {
    if (seen.model === this) seen.model = null
    dispose.call(this)
  }
  return () => {
    if (proto.pose === mine) proto.pose = pose
    if (proto.dispose === gone) proto.dispose = dispose
    seen.model = null
  }
}
