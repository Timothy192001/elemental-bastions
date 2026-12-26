// One raid under the army orders: the army, its switch, the horn, the banner and the cannons' fire. Loaded with the first
// raid (register.ts).
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { MixVolumes } from '../../game/mix.ts'
import { plumes } from '../../game/plumes.ts'
import { getSettings } from '../../game/settings.ts'
import { Army, type Spot } from './army.ts'
import { RallyHorn } from './horn.ts'
import { RallyBanner, muzzleBlast } from './look.ts'
import { OrdersPanel } from './panel.ts'
import { RaidClock } from './raid-watch.ts'
import type { Stance } from './rules.ts'

/** The words on the wall's own banner. */
const CRY: Readonly<Record<Stance, string>> = { charge: 'Send Out! Charge!', hold: 'Hold and Fire!' }

export interface CommandHost {
  muted(): boolean
}

/** The hero as the walls saw them last (they keep it to themselves; `cityInfo` would make a whole report a frame). */
const heroOf = (raid: CityDefense): Spot | null => (raid.walls as unknown as { player?: Spot | null }).player ?? null

export class ArmyCommand {
  readonly raid: CityDefense
  readonly army: Army
  private readonly host: CommandHost
  private readonly panel: OrdersPanel
  private readonly banner: RallyBanner
  private readonly horn = new RallyHorn(window)
  private stance: Stance | null
  private readonly clock = new RaidClock()

  constructor(raid: CityDefense, host: CommandHost) {
    this.raid = raid
    this.host = host
    this.army = new Army(raid)
    this.stance = this.army.stance
    const { faction, hud } = raid.walls
    this.banner = new RallyBanner(faction, () => getSettings().reduceMotion)
    raid.group.add(this.banner.group)
    this.panel = new OrdersPanel(hud!.root, faction, this.army, { give: (s) => this.give(s), cannon: () => this.army.takeCannon() })
  }

  give(s: Stance): void {
    if (!this.army.give(s)) return
    const flag = this.raid.walls.hud?.root.querySelector('.ebwd-flag')
    if (flag) flag.textContent = CRY[s]
    this.signal(s)
  }

  private signal(s: Stance | null): void {
    this.stance = s
    if (!s) return
    this.horn.sound(this.raid.walls.faction, s, getSettings() as MixVolumes, this.host.muted())
    this.banner.beat()
    this.panel.beat()
  }

  key(e: KeyboardEvent): boolean {
    return this.panel.key(e)
  }

  /** Once a frame, after the city's own. `dt`: real seconds. */
  update(dt: number): void {
    const { army, raid } = this
    // the raid's own time: it stands still while another screen is open
    this.clock.tick(raid.walls)
    const { ran } = this.clock
    army.player = heroOf(raid)
    army.update(ran ? Math.min(dt, 0.1) : 0)
    // (given on the other bar)
    if (army.stance !== this.stance) this.signal(army.stance)
    const cards = plumes()
    if (cards) for (const s of army.shots) muzzleBlast(cards, raid.walls.faction, s, raid.walls.space.ground(s.from.x, s.from.z))
    this.banner.update(ran ? dt : 0, army.stance && !raid.raid.over ? army.banner : null)
    this.panel.update(dt)
  }

  info() {
    const { stance, phase, facts, kept } = this.army
    return { stance, phase, ...facts, kept: kept?.id ?? null }
  }

  dispose(): void {
    this.panel.dispose()
    this.banner.dispose()
    this.horn.dispose()
  }
}
