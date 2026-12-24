// Makes the props solid. The walk and the ramparts are told what stands about by the city, whenever it changes; while this
// is on, the props are added to every such list.
import { RampartSpace } from '../../bases/city-expansion/wall-defense/index.ts'
import { BaseWalker, type BaseCollider } from '../../bases/walker/index.ts'

interface Walked { setColliders(list: readonly BaseCollider[]): void }

export class PropSolids {
  private solids: readonly BaseCollider[] = []
  /** who was told, and what the city said: told again when the props change */
  private readonly told = new Map<Walked, readonly BaseCollider[]>()
  private readonly active: () => boolean
  private readonly undo: (() => void)[] = []
  private readonly originals = new Map<object, Walked['setColliders']>()

  /** `active`: whether what is walked in now is the player's city. */
  constructor(active: () => boolean) {
    this.active = active
    this.wrap(BaseWalker.prototype)
    this.wrap(RampartSpace.prototype)
  }

  private wrap(proto: Walked): void {
    const was = proto.setColliders
    this.originals.set(proto, was)
    const props = this
    const mine = (proto.setColliders = function (this: Walked, list) {
      if (!props.active()) return was.call(this, list)
      // (a raid that is played again has ramparts of its own: the last ones are gone)
      if (proto === RampartSpace.prototype) for (const w of props.told.keys()) if (w !== this && w instanceof RampartSpace) props.told.delete(w)
      props.told.set(this, list)
      was.call(this, props.solids.length ? [...list, ...props.solids] : list)
    })
    this.undo.push(() => {
      if (proto.setColliders === mine) proto.setColliders = was
    })
  }

  /** Whether the city has said what stands about. */
  get heard(): boolean {
    return this.told.size > 0
  }

  set(solids: readonly BaseCollider[]): void {
    this.solids = solids
    for (const [who, list] of this.told) this.originals.get(Object.getPrototypeOf(who) as object)?.call(who, [...list, ...solids])
  }

  /** The city is gone, and everybody who walked there. */
  forget(): void {
    this.solids = []
    this.told.clear()
  }

  dispose(): void {
    if (this.solids.length) this.set([])
    this.forget()
    for (const off of this.undo) off()
  }
}
