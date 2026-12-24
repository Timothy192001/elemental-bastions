// The door to the module: a city's watch, moving and drawn.
import type { Camera, Group } from 'three'
import type { FactionId } from '../../core/index.ts'
import type { BaseLayout } from '../../layout/index.ts'
import { CityWatch, type PlayerAt, type WatchEvent, type WatchInfo } from './cityWatch.ts'
import { watchPlan, type CityWatchState, type PatrolQuality } from './drillSchedules.ts'
import { patrolSiteFromLayout, type PatrolSite, type SiteOptions } from './patrolPaths.ts'
import { PatrolVisuals } from './visuals.ts'

export interface CityPatrolsOptions extends SiteOptions {
  faction: FactionId
  state: CityWatchState
  /** The base to patrol, or a `site` for any other city. */
  layout?: BaseLayout
  site?: PatrolSite
  quality?: PatrolQuality
  /** 0-24. Without it the watch starts at ten in the morning and keeps its own time. */
  hour?: number
  onEvent?: (e: WatchEvent) => void
}

export interface CityPatrols {
  /** Add it to the scene. Positions are in the site's own metres. */
  readonly root: Group
  readonly watch: CityWatch
  /** Once a frame. `player` in the same metres as the root; null while nobody walks there. */
  update(dt: number, camera: Camera, player: PlayerAt | null): void
  setHour(hour: number): void
  setState(state: CityWatchState): void
  changeGuard(): boolean
  colliders(): { x: number; z: number; r: number }[]
  info(): WatchInfo & ReturnType<PatrolVisuals['info']>
  dispose(): void
}

export function createCityPatrols(o: CityPatrolsOptions): CityPatrols {
  const site = o.site ?? (o.layout && patrolSiteFromLayout(o.layout, o))
  if (!site) throw new Error('City patrols need a layout or a site')
  const watch = new CityWatch(site, o.state, o.onEvent, o.hour)
  if (o.hour !== undefined) watch.setHour(o.hour)
  // Room for the largest city from the start, so growing never makes new buffers.
  const visuals = new PatrolVisuals({ faction: o.faction, quality: o.quality ?? 'high', capacity: watchPlan({ cityLevel: 5, armySize: Infinity }).most })
  return {
    root: visuals.root,
    watch,
    update(dt, camera, player) {
      watch.update(dt, player)
      visuals.draw(dt, watch.soldiers, watch.torches, camera)
    },
    setHour: (hour) => watch.setHour(hour),
    setState: (state) => watch.setState(state),
    changeGuard: () => watch.changeGuard(),
    colliders: () => watch.colliders(),
    info: () => ({ ...watch.info(), ...visuals.info() }),
    dispose: () => visuals.dispose(),
  }
}
