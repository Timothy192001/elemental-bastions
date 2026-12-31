// Whoever slips out of a combo leaves themselves behind for a second, and a perfect dodge leaves an after-image: both are now the
// fighter, in their clothes and in the pose they were in. They were a capsule with a ball for a head. Looks only; nothing on the
// page. When they come, how long they stay and where is the game's (`src/game/evade-visuals.ts`), as before. README.md.
import * as THREE from 'three'
import { EvadeVisuals } from '../../game/evade-visuals.ts'
import type { ElementId } from '../../game/elements.ts'
import { swap } from '../arena-combat-balance/listen.ts'
import type { FeaturePlugin } from '../types.ts'
import { Decoy, bodyAt } from './decoy.ts'
import { KINDS, share, type Kind } from './rules.ts'

/** What the game keeps of each: how long it has been there, and the plain shapes it is made of. */
interface Live { obj: THREE.Group; mat: THREE.Material & { color: THREE.Color }; t: number; life: number }
interface Inside { ghost: Live; husks: Record<ElementId, Live> }

const TINT: Record<Kind, number> = { earth: 0x7d7468, fire: 0xff5a1a, water: 0x2f8fd8, air: 0x9fdcae, ghost: 0xffffff }

const plugin: FeaturePlugin = {
  id: 'true-decoys',
  label: 'Fighters leave themselves behind',
  mount(ctx) {
    const decoys = KINDS.map(kind => new Decoy(kind, TINT[kind]))
    for (const d of decoys) ctx.scene.add(d.group)
    const plain = new Set<Live>()
    const of = (g: EvadeVisuals, i: number): Live => {
      const inside = g as unknown as Inside
      return KINDS[i] === 'ghost' ? inside.ghost : inside.husks[KINDS[i] as ElementId]
    }
    const leave = (g: EvadeVisuals, kind: Kind, x: number, y: number, z: number, yaw: number): void => {
      const i = KINDS.indexOf(kind)
      const live = of(g, i)
      if (!plain.has(live)) {
        plain.add(live)
        // (its group stays "visible": by that the game knows that its time is running)
        for (const o of live.obj.children) o.visible = false
      }
      if (kind === 'ghost') decoys[i].tint = live.mat.color
      decoys[i].leave(bodyAt(ctx.scene, x, z, yaw), x, y, z)
    }

    const husk = swap(EvadeVisuals.prototype, 'husk', own => function (this: EvadeVisuals, x, y, z, yaw, el) {
      own.call(this, x, y, z, yaw, el)
      leave(this, el, x, y, z, yaw)
    })
    const image = swap(EvadeVisuals.prototype, 'afterImage', own => function (this: EvadeVisuals, x, y, z, yaw, el) {
      own.call(this, x, y, z, yaw, el)
      leave(this, 'ghost', x, y, z, yaw)
    })
    const update = swap(EvadeVisuals.prototype, 'update', own => function (this: EvadeVisuals, dt) {
      own.call(this, dt)
      for (let i = 0; i < decoys.length; i++) {
        if (!decoys[i].shown) continue
        const live = of(this, i)
        if (live.obj.visible) decoys[i].at(share(live.t, live.life))
        else decoys[i].clear()
      }
    })
    const clear = swap(EvadeVisuals.prototype, 'clear', own => function (this: EvadeVisuals) {
      own.call(this)
      for (const d of decoys) d.clear()
    })
    return () => {
      clear()
      update()
      image()
      husk()
      for (const live of plain) for (const o of live.obj.children) o.visible = true
      for (const d of decoys) d.dispose()
    }
  },
}

export default plugin
