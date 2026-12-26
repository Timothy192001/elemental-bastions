// The wall-archers over one raid: their rules, their bodies, their sound and the toggle in the Orders drawer.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { WallArchers } from './archers.ts'
import { ArcherBodies, forget } from './bodies.ts'
import { FocusChip } from './focus.ts'

export { forget }

/** What is read of the raid beyond its open doors: its clock, and whom it tells of sounds and shouts. */
interface Inside {
  time: number
  o: Pick<CityDefense['o'], 'quality' | 'shadows' | 'onSound' | 'onShout'>
}

/** s between two looks for the drawer */
const LOOK = 0.25

export class ArcherWatch {
  readonly raid: CityDefense
  readonly archers: WallArchers
  readonly bodies: ArcherBodies
  readonly chip: FocusChip | null
  private readonly inside: Inside
  private time: number
  private look = 0

  constructor(raid: CityDefense) {
    this.raid = raid
    const inside = (this.inside = raid as unknown as Inside)
    this.time = inside.time
    this.archers = new WallArchers(raid, (m) => inside.o.onSound?.({ by: 'element', cue: 'blade', size: 0.9 }, m))
    this.bodies = new ArcherBodies(raid.walls.faction, this.archers.men.length, inside.o.quality, inside.o.shadows)
    raid.group.add(this.bodies.group)
    const page = raid.walls.hud?.root.closest('.ebct-root')
    this.chip = page ? new FocusChip(page, false, () => this.focus()) : null
    this.bodies.update(this.archers.men, 0, this.time)
  }

  /** Turns Volley Focus over. */
  focus(): boolean {
    const { archers, inside } = this
    archers.focus = !archers.focus
    if (archers.focus && !this.raid.raid.over) inside.o.onShout?.('loose')
    return archers.focus
  }

  /** Once a frame, after the raid. `dt`: real seconds. */
  update(dt: number): void {
    if ((this.look -= dt) <= 0) {
      this.look = LOOK
      this.chip?.find()
    }
    // by the raid's own clock: it stands still while another screen is open
    const { time } = this.inside
    const step = Math.min(0.1, Math.max(0, time - this.time))
    this.time = time
    if (!(step > 0)) return
    this.archers.update(step)
    this.bodies.update(this.archers.men, step, time)
  }

  dispose(): void {
    this.chip?.dispose()
    this.bodies.dispose()
  }
}
