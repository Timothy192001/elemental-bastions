// The running part: counts victories, dresses the squads of the city that is walked through as the base in use has them,
// and lets the player change that.
import * as THREE from 'three'
import type { LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { BaseCollider } from '../../bases/walker/index.ts'
import type { FeatureContext } from '../types.ts'
import { FOOT, STANDS, shotOf } from './places.ts'
import { NO_SAVE, SQUADS, addWin, liveryOf, markSeen, openedBetween, pick, unpick, type Livery, type Part, type SquadId, type SquadSave } from './rules.ts'
import { SquadStage, squadCanvas, type CitizensInside, type GarrisonInside } from './stage.ts'
import { changeSquads, loadSquads } from './store.ts'
import { addStyles } from './styles.ts'
import { SquadPanel } from './ui.ts'
import { VictoryWatch } from './watch.ts'

/** A picture held longer than this (s) had something over it: the base in use may be another one now. */
const HELD = 0.25

interface Visit {
  world: CityWorld
  faction: FactionId
  calm: boolean
  stage: SquadStage
  panel: SquadPanel
  slot: string
  save: SquadSave
  solids: readonly BaseCollider[]
  view: string
  /** the city has taken a step since the last frame */
  stepped: boolean
  still: number
}

export interface Squads {
  update(dt: number): void
  modeChanged(): void
  /** Every key on the window, before the city hears it. */
  key(e: KeyboardEvent): void
  info(): { slot: string; wins: number; liveries: Livery[]; open: boolean; drawn: ReturnType<SquadStage['info']> } | null
  dispose(): void
}

export function startSquads(ctx: FeatureContext): Squads {
  const unstyle = addStyles()
  let visit: Visit | null = null
  /** a city that could not be dressed is left as it is */
  let failed: CityWorld | null = null

  const show = (v: Visit, save: SquadSave): void => {
    v.save = save
    v.stage.wear(SQUADS.map((s) => liveryOf(save, v.faction, s.id)))
    v.panel.news(openedBetween(v.faction, save.seen, save.wins))
  }

  const reread = (): void => {
    if (!visit) return
    const { slot, name, save } = loadSquads()
    visit.slot = slot
    show(visit, save)
    if (visit.panel.isOpen) visit.panel.show(name, save)
  }

  const watch = new VictoryWatch(() => {
    const wrong = changeSquads(addWin)
    if (wrong) console.warn('Garrison squads: the victory was not kept:', wrong)
    reread()
  })

  const shut = (): void => {
    if (!visit?.panel.isOpen) return
    visit.panel.close()
    ctx.hook('cityView', null)
  }

  const look = (squad: SquadId): void => {
    const { from, to } = shotOf(squad, innerHeight > innerWidth)
    ctx.hook('cityView', from, to)
  }

  /** Changes the save of the base that is shown; a sentence if it was not kept. */
  const change = (by: (s: SquadSave) => SquadSave): string | null => {
    const v = visit
    if (!v) return null
    const wrong = changeSquads(by, v.slot)
    if (!wrong) show(v, by(v.save))
    return wrong
  }

  const enter = (world: CityWorld, page: HTMLElement): Visit => {
    const { faction, calm } = world['o']
    const stage = new SquadStage({ faction, fine: world.quality === 'high', shadows: world.quality !== 'low', canvas: squadCanvas() })
    const solids = STANDS.map((s): BaseCollider => ({ kind: 'box', minX: s.x - FOOT, maxX: s.x + FOOT, minZ: s.z - FOOT, maxZ: s.z + FOOT, height: 3 }))
    const panel = new SquadPanel(page, faction, {
      open() {
        change(markSeen)
        const { name, save } = loadSquads()
        panel.open(name, save)
        look(panel.squad)
      },
      close: shut,
      look,
      pick(squad: SquadId, part: Part, id: string) {
        const wrong = change((s) => pick(s, faction, squad, part, id))
        return { wrong, save: v.save }
      },
      plain(squad: SquadId) {
        const wrong = change((s) => unpick(s, squad))
        return { wrong, save: v.save }
      },
    })
    const v: Visit = { world, faction, calm: !!calm, stage, panel, slot: '', save: NO_SAVE, solids, view: world.view, stepped: true, still: 0 }
    visit = v
    world.scene.add(stage.root)
    reread()
    world['still'].push(...solids)
    world.onColliders?.()
    return v
  }

  const leave = (): void => {
    const v = visit
    visit = null
    if (!v) return
    const still = v.world['still']
    for (const s of v.solids) if (still.includes(s)) still.splice(still.indexOf(s), 1)
    v.panel.dispose()
    v.stage.dispose()
  }

  /** The soldiers on the walls, once a raid is set up. */
  const garrison = (): GarrisonInside | null => {
    const walls = ctx.hook<CityDefense | null>('cityRaid')?.walls
    const men = walls?.['men']
    return walls && men ? { soldiers: walls.garrison.soldiers, body: men['body'], guards: men['arms'].guard, gunners: men['arms'].gunner, fallen: men['fallen'] } : null
  }

  // The city hands out neither itself nor its people: both are met where they take their steps, as `city-npc-crowds` does.
  const { update: turn } = CityWorld.prototype
  let on = true
  const turns = (CityWorld.prototype.update = function (this: CityWorld, dt, player, camera, renderer): void {
    turn.call(this, dt, player, camera, renderer)
    if (!on || ctx.mode !== 'city' || failed === this) return
    // (this runs inside the city's own frame: it must never stop it)
    try {
      if (visit?.world !== this) {
        leave()
        const page = renderer.domElement.closest<HTMLElement>('.ebct-root')
        if (!page) return
        enter(this, page)
        // (its people have taken this step already: the ones the city has by itself are known by name)
        for (const d of [this['districts'].outpost, this['districts'].city]) for (const s of [d.citizens, d.life?.['people']]) {
          if (!s) continue
          meetAll(s)
          meet(s)
        }
      }
      const v = visit!
      v.stepped = true
      if (v.view !== this.view) {
        shut()
        v.view = this.view
      }
      v.stage.hold(this.view === 'defend' ? garrison() : null)
      v.stage.update(dt, v.calm)
    } catch (e) {
      console.error('garrison squads', e)
      failed = this
      leave()
    }
  })

  function meet(system: LivingCitizensSystem): void {
    if (!visit) return
    let top: THREE.Object3D = system.group
    while (top.parent) top = top.parent
    if (top === visit.world.scene) visit.stage.watch(system as unknown as CitizensInside)
  }
  // (the class is not handed out: the city's own people lead to it, and so other features' crowds are met too)
  let unwrap: (() => void) | null = null
  const meetAll = (own: LivingCitizensSystem): void => {
    if (unwrap) return
    const people = Object.getPrototypeOf(own) as LivingCitizensSystem
    const { update: step } = people
    const steps = (people.update = function (this: LivingCitizensSystem, dt, player): void {
      step.call(this, dt, player)
      if (!on || !visit || known.has(this) || !this.group.parent) return
      known.add(this)
      meet(this)
    })
    unwrap = () => {
      if (people.update === steps) people.update = step
    }
  }
  const known = new WeakSet<LivingCitizensSystem>()

  const elsewhere = (): void => reread()
  const turned = (): void => {
    if (visit?.panel.isOpen) look(visit.panel.squad)
  }
  addEventListener('storage', elsewhere)
  addEventListener('resize', turned)

  return {
    update(dt) {
      watch.update(ctx)
      const v = visit
      if (!v) return
      if (!v.stage.root.parent) return leave()
      if (ctx.mode !== 'city') return
      if (!v.stepped) {
        v.still += dt
        return
      }
      v.stepped = false
      if (v.still > HELD) reread()
      v.still = 0
    },

    modeChanged() {
      if (ctx.mode === 'city') return
      shut()
      failed = null
      // (its screens lie over the city, which is still there under them)
      if (ctx.mode !== 'base') leave()
    },

    key: (e) => visit?.panel.key(e),

    info: () => visit && {
      slot: visit.slot, wins: visit.save.wins, liveries: SQUADS.map((s) => liveryOf(visit!.save, visit!.faction, s.id)), open: visit.panel.isOpen, drawn: visit.stage.info(),
    },

    dispose() {
      on = false
      shut()
      leave()
      // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
      if (CityWorld.prototype.update === turns) CityWorld.prototype.update = turn
      unwrap?.()
      removeEventListener('storage', elsewhere)
      removeEventListener('resize', turned)
      unstyle()
    },
  }
}
