// The life of a city's walk-up stations, all in one: who is awake, who is only seen, who is gone.
import { Frustum, Group, Matrix4, Sphere, Vector3, type Camera } from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { BaseLayout } from '../../layout/index.ts'
import { Smithy } from './blacksmithMotion.ts'
import { makePersonShapes } from './figure.ts'
import { Market } from './merchantStallLife.ts'
import { Motes } from './motes.ts'
import { HALF_RATE, RANGE, lifeAt, stationsOf, type Circle, type Life, type Quality, type StationSites } from './site.ts'
import type { Spot3, Station, StationEvent, StationKit } from './station.ts'
import { Yard } from './trainingSparMotion.ts'

export type StationName = keyof StationSites

export interface StationLifeOptions {
  faction: FactionId
  /** Where the stations are: a starter base's own, or places of any other city. */
  layout?: BaseLayout
  sites?: StationSites
  quality?: Quality
  /** The ground's height. Left out: flat, at 0. */
  ground?: (x: number, z: number) => number
  /** False (or false for one station): only the people, over somebody else's anvil or stalls. */
  props?: boolean | Partial<Record<StationName, boolean>>
  seed?: number
  /** Blows of the hammer, calls, kata: for whoever has sounds. */
  onEvent?: (e: StationEvent) => void
}

export interface StationLife {
  /** Put this into the scene. It may be moved and turned as a whole. */
  readonly root: Group
  /** Once a frame. `player` is where the player's feet are, in the scene's frame; null while nobody walks there. */
  update(dt: number, camera: Camera, player?: { x: number; y: number; z: number } | null): void
  setQuality(q: Quality): void
  /** What a walker must go round, now: people, anvil, stalls (in the root's frame). */
  colliders(): readonly Circle[]
  info(): { stations: Partial<Record<StationName, Life>>; motes: number; posed: number }
  dispose(): void
}

const SHARE: Readonly<Record<Quality, number>> = { low: 0.45, medium: 0.8, high: 1 }

/** On low quality the fine shapes, with eyes and fingers, are only for whoever stands before you (m). */
const FACES = 6

interface Slot { name: StationName; station: Station; life: Life; owed: number; smoking: boolean; ball: Sphere }

export function createStationLife(o: StationLifeOptions): StationLife {
  const sites = o.sites ?? (o.layout ? stationsOf(o.layout) : null)
  if (!sites) throw new Error('Station life needs a layout or sites')
  let quality: Quality = o.quality ?? 'medium'
  const root = new Group()
  root.name = 'station-life'
  const motes = new Motes()
  motes.share = SHARE[quality]
  root.add(motes.mesh)
  const shapes = makePersonShapes()
  const kit = (name: StationName): StationKit => ({
    faction: o.faction, quality, shapes, motes,
    props: typeof o.props === 'object' ? (o.props[name] ?? true) : (o.props ?? true),
    ground: o.ground ?? (() => 0),
    say: (e) => o.onEvent?.(e),
  })
  const slots: Slot[] = []
  const add = (name: StationName, station: Station): void => {
    root.add(station.root)
    // everybody has a pose before anybody looks
    station.step(0, null)
    station.draw()
    slots.push({ name, station, life: 'gone', owed: 0, smoking: false, ball: new Sphere(new Vector3(station.at.x, station.at.y + 1.5, station.at.z), station.radius + 1.5) })
  }
  if (sites.blacksmith) add('blacksmith', new Smithy(sites.blacksmith, kit('blacksmith')))
  if (sites.marketplace?.stalls.length) add('marketplace', new Market(sites.marketplace, kit('marketplace'), makeRng(o.seed ?? 1)))
  if (sites.training) add('training', new Yard(sites.training, kit('training')))

  const inverse = new Matrix4()
  const view = new Matrix4()
  const frustum = new Frustum()
  const eye = new Vector3()
  const feet = new Vector3()
  const circles: Circle[] = []
  let posed = 0
  let done = false

  return {
    root,
    update(dtRaw, camera, player = null) {
      if (done) return
      // after a stall nobody leaps
      const dt = Math.min(0.1, Math.max(0, dtRaw))
      root.updateWorldMatrix(true, false)
      camera.updateWorldMatrix(true, false)
      inverse.copy(root.matrixWorld).invert()
      eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse)
      const who: Spot3 | null = player ? feet.set(player.x, player.y, player.z).applyMatrix4(inverse) : null
      // the camera's own inverse may be a frame old: it is made at drawing time
      view.copy(camera.matrixWorld).invert().premultiply(camera.projectionMatrix).multiply(root.matrixWorld)
      frustum.setFromProjectionMatrix(view)
      posed = 0
      for (const s of slots) {
        const { station } = s
        const far = Math.min(eye.distanceTo(s.ball.center), who ? Math.hypot(who.x - station.at.x, who.z - station.at.z) : Infinity)
        s.life = lifeAt(far, s.life, quality)
        station.root.visible = s.life !== 'gone'
        station.detail(far <= (quality === 'low' ? FACES : RANGE[quality].full))
        if (station.smoke) {
          const smoking = far <= RANGE[quality].smoke
          // a chimney that comes into sight has been smoking all along
          if (smoking) station.smoke(dt, s.smoking ? 0 : 7)
          s.smoking = smoking
        }
        if (s.life !== 'full' && s.life !== 'half') { s.owed = 0; continue }
        s.owed += dt
        if (s.life === 'half' && s.owed < 1 / HALF_RATE) continue
        station.step(s.owed, who)
        s.owed = 0
        if (!frustum.intersectsSphere(s.ball)) continue
        station.draw()
        posed++
      }
      motes.update(dt)
    },
    setQuality(q) {
      quality = q
      motes.share = SHARE[q]
      for (const s of slots) s.station.setQuality(q)
    },
    colliders() {
      circles.length = 0
      for (const s of slots) if (s.life !== 'gone') s.station.colliders(circles)
      return circles
    },
    info: () => ({ stations: Object.fromEntries(slots.map((s) => [s.name, s.life])), motes: motes.live, posed }),
    dispose() {
      if (done) return
      done = true
      for (const s of slots) s.station.dispose()
      slots.length = 0
      motes.mesh.removeFromParent()
      motes.dispose()
      shapes.near.dispose()
      shapes.far.dispose()
      root.removeFromParent()
    },
  }
}
