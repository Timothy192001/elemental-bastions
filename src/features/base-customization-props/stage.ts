// The props of one visit to the city: put on their pads, swapped as the design changes, and kept in the scene through the
// outpost, the Giant City and the raid.
import * as THREE from 'three'
import type { BaseCollider } from '../../bases/walker/index.ts'
import { EMPTY_DECOR, PADS, samePlace, seatOf, type CityDecor, type CityView, type Pad, type PadId, type PropChoice } from './props.ts'
import type { City } from './scene-watch.ts'
import type { PropView, PropWorkshop } from './visuals.ts'

interface Place {
  pad: Pad
  want: PropChoice | null
  view: PropView | null
  /** counts what was asked for: what is ready too late is thrown away */
  turn: number
}

export class DecorStage {
  readonly root = new THREE.Group()
  decor: CityDecor = EMPTY_DECOR
  private view: CityView = 'outpost'
  private readonly places: Place[] = PADS.map((pad) => ({ pad, want: null, view: null, turn: 0 }))
  private readonly city: Pick<City, 'scene' | 'camera' | 'renderer'>
  private readonly shop: Pick<PropWorkshop, 'make' | 'update' | 'dispose'>
  private readonly onSolids: (list: readonly BaseCollider[]) => void
  private gone = false

  constructor(city: Pick<City, 'scene' | 'camera' | 'renderer'>, shop: Pick<PropWorkshop, 'make' | 'update' | 'dispose'>, onSolids: (list: readonly BaseCollider[]) => void) {
    this.city = city
    this.shop = shop
    this.onSolids = onSolids
    this.root.name = 'base-customization-props'
    city.scene.add(this.root)
  }

  /** Resolves when everything that changed is seen. */
  async show(decor: CityDecor): Promise<void> {
    this.decor = decor
    await Promise.all(this.places.map((p) => (samePlace(p.want, decor[p.pad.id]) ? undefined : this.put(p, decor[p.pad.id]))))
  }

  private async put(p: Place, want: PropChoice | null): Promise<void> {
    p.want = want
    const turn = ++p.turn
    let next: PropView | null = null
    try {
      next = want && this.shop.make(p.pad, want)
      // (its shaders first, so that the walk does not stop for them; the old one stands until then)
      if (next) await this.city.renderer.compileAsync(next.object, this.city.camera, this.city.scene)
    } catch (e) {
      console.warn(`The prop for ${p.pad.name} could not be made:`, e)
      next?.dispose()
      next = null
    }
    if (this.gone || turn !== p.turn) return void next?.dispose()
    p.view?.dispose()
    p.view = next
    if (next) {
      this.seat(p)
      this.root.add(next.object)
    }
    this.onSolids(this.places.flatMap((q) => q.view?.colliders ?? []))
  }

  /** What hangs on a wall hangs on the wall that is there. */
  private seat({ pad, view }: Place): void {
    if (!view || pad.radius > 0) return
    const { x, y, z, scale } = seatOf(pad, this.view)
    view.object.position.set(x, y, z)
    view.object.scale.setScalar(scale)
  }

  update(dt: number, view: CityView): void {
    this.shop.update(dt)
    if (view === this.view) return
    this.view = view
    for (const p of this.places) this.seat(p)
  }

  /** The pads something is seen on. */
  standing(): PadId[] {
    return this.places.filter((p) => p.view).map((p) => p.pad.id)
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const p of this.places) p.view?.dispose()
    this.root.removeFromParent()
    this.shop.dispose()
  }
}
