// The three parts on one War Gate: the only file that knows them all. Give it `createFrontWarGate`'s gate or a whole
// `buildCityPerimeter`, call `update` each tick, and dispose it before the gate.
import type { Cue } from '../../../game/element-sfx.ts'
import type { SiegeCue } from '../../../game/siege-sfx.ts'
import type { WarGateModule } from '../../city-details/walls-gates-towers/index.ts'
import type { FactionId } from '../../core/index.ts'
import { gateFrame, type GateFrame } from './gateFrame.ts'
import { Portcullis, PORTCULLIS, type PortcullisEvent } from './portcullisGate.ts'
import { RampartDrop, type DropBody, type DropEvent, type DropHit } from './rampartDefenseDrop.ts'
import { ReinforcementVisuals } from './reinforcementVisuals.ts'
import { BRACES, TimberBraces, type BraceEvent } from './timberBraces.ts'

export type GateEvent = PortcullisEvent | BraceEvent | DropEvent

export interface ReinforceOptions<Id extends string | number> {
  /** Every enemy hurt by the drop, every time. */
  onDamage: (hit: DropHit<Id>) => void
  /** Everything that can be heard or felt: `gateSound(e)` has the game's own sound for it. */
  onEvent?: (e: GateEvent) => void
  shadows?: boolean
}

/** What is needed of a gate: anything that hands these out will do (the ramparts' own gate does). */
export type GateBody = Pick<WarGateModule, 'group' | 'faction' | 'colliders' | 'setPortcullis'>

export class GateReinforcements<Id extends string | number = string | number> {
  readonly frame: GateFrame
  readonly portcullis: Portcullis
  readonly braces: TimberBraces
  readonly drop: RampartDrop<Id>
  readonly visuals: ReinforcementVisuals
  private readonly gate: GateBody

  /** The gate has to stand where it will stay: its place in the world is read here. */
  constructor(gate: GateBody, options: ReinforceOptions<Id>) {
    this.gate = gate
    gate.group.updateWorldMatrix(true, false)
    const e = gate.group.matrixWorld.elements
    this.frame = gateFrame(gate.colliders, { x: e[12], z: e[14], yaw: Math.atan2(e[8], e[10]) })
    const tell = (event: GateEvent): void => {
      this.visuals.event(event)
      options.onEvent?.(event)
    }
    this.portcullis = new Portcullis(tell)
    this.braces = new TimberBraces(tell)
    this.drop = new RampartDrop<Id>(gate.faction, this.frame, { onDamage: options.onDamage, onEvent: tell })
    this.visuals = new ReinforcementVisuals(gate, this.frame, this.drop.spec.reach, options.shadows)
    gate.setPortcullis(0)
    this.visuals.update(0, this.braces, this.drop)
  }

  /** Whether both leaves are quite shut. */
  get doorsShut(): boolean {
    const leaf = this.gate.group.getObjectByName('war-gate-leaf-left')
    return !leaf || Math.abs(leaf.rotation.y) < 0.01
  }

  /** Whether the doors may be opened: no timber behind them. */
  get doorsFree(): boolean {
    return this.braces.clear
  }

  /** Bars the doors, or clears them. False, and nothing happens, while they stand open. */
  brace(on: boolean): boolean {
    if (on && !this.doorsShut) return false
    this.braces.order(on)
    return true
  }

  /** What a blow on the gate still does to it, 0-1: multiply its damage by this. */
  get ward(): number {
    return (this.portcullis.blocks ? PORTCULLIS.ward : 1) * (1 - BRACES.ward * this.braces.standing)
  }

  /** One tick, after the soldiers moved. */
  update<B extends DropBody<Id>>(dt: number, bodies: readonly B[] = [], isEnemy: (b: B) => boolean = () => true): void {
    this.portcullis.update(dt)
    this.gate.setPortcullis(this.portcullis.share)
    this.braces.update(dt)
    this.drop.update(dt, bodies, isEnemy)
    this.visuals.update(dt, this.braces, this.drop)
  }

  dispose(): void {
    this.visuals.dispose()
  }
}

/** One of the game's own sounds: `audio.element(cue, size, at)` or `audio.siege(cue, size, at)`. */
export type GateSound = { by: 'element'; cue: Cue; size: number } | { by: 'siege'; cue: SiegeCue; size: number }

const LANDS: Readonly<Record<FactionId, GateSound>> = {
  flame: { by: 'element', cue: 'fireHit', size: 1.5 },
  tide: { by: 'element', cue: 'shatter', size: 1.4 },
  stone: { by: 'siege', cue: 'collapse', size: 0.8 },
  gale: { by: 'element', cue: 'thump', size: 1.6 },
}
const POURS: Readonly<Record<FactionId, GateSound>> = {
  flame: { by: 'element', cue: 'ignite', size: 1 },
  tide: { by: 'element', cue: 'splash', size: 1.2 },
  stone: { by: 'element', cue: 'grind', size: 1.2 },
  gale: { by: 'element', cue: 'blade', size: 1.4 },
}

/** Null: nothing to hear. */
export function gateSound(e: GateEvent): GateSound | null {
  switch (e.type) {
    case 'released': return { by: 'siege', cue: 'creak', size: 0.7 }
    case 'clank': return { by: 'element', cue: 'deflect-clang', size: 0.5 + e.strength }
    case 'locked': return { by: 'element', cue: 'deflect-clang', size: 1.2 }
    case 'slammed': return { by: 'siege', cue: 'ramBoom', size: 1.1 }
    case 'seated': return { by: 'siege', cue: 'creak', size: e.strength }
    case 'snapped': return { by: 'siege', cue: 'splinter', size: e.strength }
    case 'tipped': return { by: 'siege', cue: 'creak', size: 0.9 }
    case 'poured': return POURS[e.faction]
    case 'landed': return LANDS[e.faction]
    case 'cleared':
    case 'ready': return null
  }
}
