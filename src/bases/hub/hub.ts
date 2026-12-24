// One door to the base's four building screens: the Training Ground, the Blacksmith, the Arena doors and the War Gate.
// Each is made the first time it is opened, and only one is open at a time. The host keeps the state and starts the
// matches; what a place means and what the screens share is in buildings.ts.
import { createArenaGate, type ArenaConfig, type ArenaGate, type ArenaOutcome, type ArenaReturn } from '../arena-gate/index.ts'
import { createBlacksmith, forge, type Blacksmith } from '../blacksmith/index.ts'
import type { FactionId } from '../core/index.ts'
import { createTrainingPanel, type TrainingPanel } from '../training/index.ts'
import { createWarGate, type GateStatus, type StanceId, type WarGate } from '../war-gate/index.ts'
import { benchOf, buildingOf, campOf, gateStatusOf, settle, type BuildingId, type HubState } from './buildings.ts'

export interface BaseHubHost {
  /** Whose base it is; null while no faction is chosen (nothing opens then). */
  faction(): FactionId | null
  read(): HubState
  /** Something was ordered, cancelled or forged: keep this. */
  write(state: HubState): void
  /** Start this match, and call `finishArena` when it ends. Left out: the player stays in the base. */
  onLaunchArena?: (config: ArenaConfig) => void
  /** Back from an arena match, with the Skill Points it paid. */
  onArenaReturn?: (back: ArenaReturn) => void
  onAttack?: () => void
  onDefend?: (stance: StanceId) => void
  /** A screen was closed with nothing started: the walker's controls can go on. */
  onClose?: (building: BuildingId) => void
  /** Better numbers for the War Gate than the base has by itself. */
  gateStatus?: (own: GateStatus) => GateStatus
  reduceMotion?: () => boolean
  /** Where the screens go; the page's body by default. */
  parent?: HTMLElement
}

export interface BaseHub {
  /** Open what stands at this place: a building, a walker prompt's zone or a layout's. False if nothing opened. */
  open(place: string): boolean
  /** Close the open screen with nothing chosen. */
  close(): void
  /** The arena match ended ('left' too when it could not start). */
  finishArena(outcome: ArenaOutcome): void
  readonly building: BuildingId | null
  readonly isOpen: boolean
  /** Takes every screen off the page for good. */
  destroy(): void
}

export function createBaseHub(host: BaseHubHost): BaseHub {
  const { parent } = host
  let faction: FactionId = 'stone'
  let training: TrainingPanel | null = null
  let smith: Blacksmith | null = null
  let arena: ArenaGate | null = null
  let gate: WarGate | null = null

  const now = (): HubState => settle(host.read(), Date.now())
  const closed = (b: BuildingId) => (): void => host.onClose?.(b)

  const openers: Readonly<Record<BuildingId, () => void>> = {
    army() {
      training ??= createTrainingPanel({
        parent,
        read() {
          const s = now()
          return { ground: campOf(s, faction), resources: s.resources }
        },
        write(ground, resources) {
          const s = now()
          host.write({ ...s, resources, camps: { ...s.camps, [faction]: ground } })
        },
        onClose: closed('army'),
        // (read each time it opens: the setting may have changed)
        get reduceMotion() {
          return host.reduceMotion?.()
        },
      })
      training.open()
    },
    blacksmith() {
      smith ??= createBlacksmith({
        parent,
        onForge(order) {
          const s = now()
          const bench = forge(benchOf(s, faction), order)
          host.write({ ...s, resources: bench.resources, items: bench.items })
          return bench
        },
        onClose: closed('blacksmith'),
      })
      smith.open(benchOf(now(), faction))
    },
    arena() {
      arena ??= createArenaGate({
        parent,
        onLaunchArena(config) {
          if (host.onLaunchArena) return host.onLaunchArena(config)
          arena?.finishMatch('left')
          host.onClose?.('arena')
        },
        onReturnToBase: (back) => {
          if (host.onLaunchArena) host.onArenaReturn?.(back)
        },
        onLeave: closed('arena'),
      })
      arena.open({ faction })
    },
    'war-gate'() {
      gate ??= createWarGate({
        parent,
        onChooseAttack: () => (host.onAttack ?? closed('war-gate'))(),
        onChooseDefend: (stance) => (host.onDefend ?? closed('war-gate'))(stance),
        onCancel: closed('war-gate'),
      })
      const own = gateStatusOf(now(), faction)
      gate.open(host.gateStatus?.(own) ?? own)
    },
  }

  const building = (): BuildingId | null =>
    training?.isOpen ? 'army' : smith?.isOpen ? 'blacksmith' : arena?.place === 'doors' ? 'arena' : gate?.isOpen ? 'war-gate' : null

  return {
    open(place) {
      const id = buildingOf(place)
      const whose = host.faction()
      if (!id || !whose || building()) return false
      faction = whose
      openers[id]()
      return building() === id
    },
    close() {
      const id = building()
      if (id === 'army') training?.close()
      else if (id === 'blacksmith') smith?.close()
      else if (id === 'arena') arena?.close()
      else if (id === 'war-gate') gate?.close()
    },
    finishArena(outcome) {
      arena?.finishMatch(outcome)
    },
    get building() { return building() },
    get isOpen() { return building() !== null },
    destroy() {
      for (const screen of [training, smith, arena, gate]) screen?.destroy()
      training = smith = arena = gate = null
    },
  }
}
