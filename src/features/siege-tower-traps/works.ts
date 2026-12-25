// The siege traps over one raid ("Defend" in the walkable city). `CityDefense` has no door for them and is not changed: its
// `update` is wrapped on this one object, so the traps go by the raid's own time and stand still when it does; and while
// the player is choosing traps, the raid stands still too. Taken off again in `dispose`. Fetched with the first raid.
import type { CityDefense, DefenseSound } from '../../bases/integration/city-defense/index.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import type { SiegeCue } from '../../game/siege-sfx.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { TrapLooks } from './looks.ts'
import { TrapPanel } from './panel.ts'
import { PADS, TrapField, type LaidTrap, type SiegeTrapKind } from './rules.ts'
import { buyTrap, loadTraps, readCoins, sellTrap, type Said } from './store.ts'

/** What is read of the raid's insides; a part that is gone one day is simply not used. */
interface Inside {
  o?: { shadows?: boolean; hud?: HTMLElement; cards?: Plumes; onSound?: (s: DefenseSound, at: { x: number; z: number }) => void }
}

const STEPPED: Readonly<Record<SiegeTrapKind, Cue>> = { 'oil-trough': 'crumble', 'snare-rune': 'pull', 'spike-barricade': 'groan', 'gust-vent': 'rustle' }
const FIRED: Readonly<Record<SiegeTrapKind, Cue>> = { 'oil-trough': 'ignite', 'snare-rune': 'crack', 'spike-barricade': 'quake', 'gust-vent': 'thump' }

export class SiegeTraps {
  readonly defense: CityDefense
  readonly field: TrapField
  /** made with the first trap: a raid without any draws nothing */
  looks: TrapLooks | null = null
  readonly panel: TrapPanel | null
  /** how often one has gone off in this raid */
  fired = 0
  private readonly inside: Inside
  private readonly own: CityDefense['update']
  private readonly wrapped: CityDefense['update']
  private gone = false

  constructor(defense: CityDefense) {
    this.defense = defense
    this.inside = defense as unknown as Inside
    const { faction } = defense.walls
    this.field = new TrapField({
      hurt: (id, blow) => defense.raid.hurt(id, blow),
      onEvent: (what, t) => this.hear(what, t),
    })
    const city = this.inside.o?.hud?.closest<HTMLElement>('.ebct-root') ?? null
    this.panel = city && TrapPanel.into(city, faction, {
      layout: () => loadTraps(faction),
      coins: readCoins,
      buy: (pad, kind) => this.build(buyTrap(faction, pad, kind), pad),
      sell: (pad) => this.build(sellTrap(faction, pad), pad),
    })
    this.relay()
    this.own = defense.update
    this.wrapped = (dt, f) => {
      // (somebody's wrapping may have outlived ours)
      if (this.gone) return this.own.call(defense, dt, f)
      const step = this.panel?.open ? 0 : dt
      this.own.call(defense, step, f)
      this.step(Math.min(0.1, Math.max(0, step)))
    }
    defense.update = this.wrapped
  }

  /** Between waves, when traps can be laid. */
  get quiet(): boolean {
    const { phase } = this.defense.raid
    return phase === 'muster' || phase === 'rest'
  }

  private build(said: Said, pad: string): Said {
    if (!said.ok) return said
    this.relay()
    const at = PADS.find((p) => p.id === pad)
    if (at) this.sound('siege', 'creak', 0.8, at)
    return said
  }

  private relay(): void {
    const { defense, inside } = this
    this.field.lay(loadTraps(defense.walls.faction))
    if (this.field.traps.length) this.looks ??= new TrapLooks(defense.group, inside.o?.cards ?? null, !!inside.o?.shadows)
  }

  private step(dt: number): void {
    const { raid } = this.defense
    this.field.setLive(raid.phase === 'wave')
    this.field.update(dt, raid.raiders)
    this.looks?.update(this.field.traps, dt)
    this.panel?.update(this.quiet, raid.over)
  }

  private hear(what: 'triggered' | 'fired', t: LaidTrap): void {
    if (what === 'triggered') return this.sound('element', STEPPED[t.kind], 0.6, t)
    this.fired++
    this.looks?.burst(t)
    this.sound('element', FIRED[t.kind], 1, t)
  }

  private sound(by: 'siege', cue: SiegeCue, size: number, at: { x: number; z: number }): void
  private sound(by: 'element', cue: Cue, size: number, at: { x: number; z: number }): void
  private sound(by: 'siege' | 'element', cue: SiegeCue | Cue, size: number, at: { x: number; z: number }): void {
    this.inside.o?.onSound?.({ by, cue, size } as DefenseSound, { x: at.x, z: at.z })
  }

  /** For scripts and tests. */
  info() {
    return { laid: this.field.traps.map((t) => ({ pad: t.id, kind: t.kind, phase: t.phase })), fired: this.fired, shown: this.looks?.shown ?? false, open: this.panel?.open ?? false }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    // (back to what was there before, unless somebody has laid theirs over ours since)
    if (this.defense.update === this.wrapped) this.defense.update = this.own
    this.panel?.dispose()
    this.looks?.dispose()
  }
}
