// The crowd in one city: who is there, on which ground, and what changes under their feet. Made as the city takes its
// first step, still behind the loading screen, so the city's own `compileAsync` has its shaders ready with the rest.
import type * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { plots, spawn } from '../../bases/integration/city-details/construction.ts'
import { outpostWaypoints } from '../../bases/integration/city-details/plan.ts'
import { zoneOf } from '../../bases/layout/index.ts'
import type { Shape } from '../../bases/walker/index.ts'
import { Bodies, COUNTS, type CrowdQuality } from './bodies.ts'
import { Crowd, type Player, type Seen } from './crowd.ts'
import { WalkGrid } from './grid.ts'
import { findBeats, findPlaces, type Hub, type PlaceOptions } from './places.ts'

type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'people' | 'rim'>

/** The liveliest first. */
const HUBS = [['spawn-plaza', 15], ['marketplace', 11], ['spawn-plaza', 19], ['training-ground', 11], ['workshop', 10], ['citadel', 14]] as const

/** What the places are looked for by, in one of the two views. */
export function placeOptions(world: Pick<World, 'plan' | 'view'>, quality: CrowdQuality): PlaceOptions {
  const { plan, view } = world
  const { layout } = plan
  const n = COUNTS[quality]
  const sitters = n.villager + n.recruit
  const hubs = HUBS.map(([zone, reach]): Hub => ({ ...zoneOf(layout, zone).centre, reach }))
  const folk = view === 'city' ? plan.waypoints : outpostWaypoints(plan)
  return {
    seed: plan.seed, hubs, streets: layout.paths,
    // (more seats than people, or nobody would ever walk)
    talks: Math.ceil(sitters / 4.2) + 1, looks: Math.ceil(sitters * 0.9) + 2,
    keep: [
      ...plan.points.map((p) => ({ x: p.x, z: p.z, r: 2.6 })),
      ...folk.filter((w) => w.activity !== 'pass').map((w) => ({ x: w.x, z: w.z, r: 1.3 })),
      { x: spawn.x, z: spawn.z, r: 3 },
      ...(view === 'city' ? [] : plots.map((p) => ({ ...p, r: 4.2 }))),
    ],
  }
}

/** What stands in the yard, in one number: the gate's doors move all the time, and are not in it. */
export function footprintOf(shapes: readonly Shape[], area: { minX: number; maxX: number; minZ: number; maxZ: number }): number {
  let h = 0
  for (const s of shapes) {
    if (s.maxX < area.minX || s.minX > area.maxX || s.maxZ < area.minZ || s.minZ > area.maxZ) continue
    // (the order they come in does not count)
    h += Math.sin(s.minX * 12.9898 + s.maxX * 78.233 + s.minZ * 37.719 + s.maxZ * 4.581 + s.pts.length)
  }
  return Math.round(h * 1e6)
}

/** Seconds between two looks at what stands about. */
const LOOK = 0.5

export class Town {
  readonly world: World
  readonly bodies: Bodies
  crowd: Crowd | null = null
  private readonly player: Player = { x: 0, z: 0, yaw: 0, speed: 0 }
  private readonly eye: Seen = { x: 0, z: 0 }
  private readonly folk: Seen[] = []
  private view = ''
  private print = NaN
  private shapes: readonly Shape[] | null = null
  private since = LOOK

  constructor(world: World, quality: CrowdQuality) {
    this.world = world
    this.quality = quality
    const { faction, seed } = world.plan
    this.bodies = new Bodies({ faction, seed, quality, shadows: quality !== 'low' }, (dt, player) => this.crowd?.update(dt, player, this.eye))
    world.rim(this.bodies.group)
    world.scene.add(this.bodies.group)
  }

  private readonly quality: CrowdQuality

  /** Every frame of the walk. `shapes`: what the player bumps into. */
  update(dt: number, at: { x: number; z: number; yaw?: number; speed?: number }, camera: THREE.Camera, shapes: readonly Shape[]): void {
    const { world, bodies, player, eye } = this
    // the walls are being held: nobody walks about
    const here = world.view !== 'defend'
    if (bodies.group.visible !== here) bodies.group.visible = here
    if (!here) return
    this.since += dt
    if (world.view !== this.view || this.since >= LOOK) this.look(shapes)
    player.x = at.x
    player.z = at.z
    player.yaw = at.yaw ?? 0
    player.speed = at.speed ?? 0
    eye.x = camera.position.x
    eye.z = camera.position.z
    bodies.update(dt, player)
  }

  private look(shapes: readonly Shape[]): void {
    this.since = 0
    const { world } = this
    const { view, plan } = world
    // (their circles are moved along, not made anew: one look now and then will do)
    this.folk.length = 0
    for (const p of world.people()) if (p.kind === 'citizen') this.folk.push(p)
    if (this.crowd) this.crowd.others = this.folk
    if (view === this.view && shapes === this.shapes) return
    this.shapes = shapes
    const { inner } = plan.layout.walls
    const print = footprintOf(shapes, inner)
    const moved = view !== this.view
    if (!moved && print === this.print) return
    this.print = print
    this.view = view
    const grid = new WalkGrid(inner, shapes, { x: spawn.x, z: spawn.z })
    const beats = findBeats(grid, plan.layout.paths)
    if (this.crowd && !moved) return this.crowd.reground(grid, beats)
    const places = findPlaces(grid, placeOptions(world, this.quality))
    if (this.crowd) this.crowd.settle(grid, places, beats)
    else this.crowd = new Crowd({ bodies: this.bodies.bodies, seed: plan.seed, grid, places, beats })
    this.crowd.others = this.folk
  }

  info() {
    return { view: this.view, visible: this.bodies.group.visible, places: this.crowd?.places.length ?? 0, ...this.crowd?.info(), ...this.bodies.info() }
  }

  dispose(): void {
    this.bodies.dispose()
  }
}
