// City Defense ("Defend" in the walkable city), read once a frame from the raid's own public state: what came down from
// the walls, the raiders' fire pots at the foot of the wall, and hard blows out on the road. Nothing of it is written.
import type { FactionId } from '../../bases/core/index.ts'
import { RAID as RULES, type CityDefense, type FirePot } from '../../bases/integration/city-defense/index.ts'
import type { DecalField, Floor } from './field.ts'
import { RAID, shellRadius } from './rules.ts'

/** More raiders than this are never on the road at once. */
const SLOTS = 256
/** The dress of a shot that is no element's burst. */
const PLAIN: ReadonlySet<string> = new Set(['arrow', 'shard'])

export class RaidReader {
  readonly raid: CityDefense
  private readonly field: DecalField
  private readonly faction: FactionId
  private last: unknown = null
  private pots: FirePot[] = []
  private before: FirePot[] = []
  private readonly ids = new Int32Array(SLOTS).fill(-1)
  private readonly hp = new Float32Array(SLOTS)
  /** whose feet the floor is asked for: two floors lie over each other at the gate */
  private feet = 0
  private readonly floor: Floor

  constructor(raid: CityDefense, faction: FactionId, field: DecalField) {
    this.raid = raid
    this.faction = faction
    this.field = field
    const { space } = raid.walls
    this.floor = { heightAt: (x, z) => space.floorAt(x, z, this.feet), clearAt: () => Infinity }
  }

  update(): void {
    this.shells()
    this.fires()
    this.blows()
  }

  private lay(f: FactionId, x: number, y: number, z: number, r: number): void {
    this.feet = y
    if (y - this.floor.heightAt(x, z) <= RAID.high) this.field.add(f, x, z, r, this.floor)
  }

  /** The list is the last step's, and stays as it is while the raid stands still. */
  private shells(): void {
    const { impacts } = this.raid.walls.shots
    if (!impacts.length || impacts[0] === this.last) return
    this.last = impacts[0]
    for (const { x, y, z, spec } of impacts) if (!PLAIN.has(spec.look)) this.lay(spec.faction, x, y, z, shellRadius(spec.radius))
  }

  /** A pot that is gone from the air has broken where it was thrown. */
  private fires(): void {
    const { pots } = this.raid.raid
    const { before } = this
    for (const p of before) {
      if (pots.includes(p) || p.t < RULES.torch.flight || !p.at.startsWith('front-')) continue
      this.lay('flame', p.toX, 0, p.toZ + RAID.out, RAID.pot)
    }
    this.before = this.pots
    this.pots = before
    this.before.length = 0
    for (const p of pots) this.before.push(p)
  }

  /** (a shell's own mark is there already, and then this adds none) */
  private blows(): void {
    for (const r of this.raid.raid.raiders) {
      const i = r.id % SLOTS
      const took = this.ids[i] === r.id ? this.hp[i] - r.hp : 0
      this.ids[i] = r.id
      this.hp[i] = r.hp
      if (took >= RAID.heavy) this.lay(this.faction, r.x, r.y, r.z, RAID.blow)
    }
  }
}
