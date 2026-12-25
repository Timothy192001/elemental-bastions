// The two places photo mode opens in, as it sees them: a canvas, a camera to borrow, and a frame on demand. Both go through
// the game's hooks (`cityView`, `cityRun`; `pinCamera`, `frameCost`); nothing of the city or the match is touched.
import * as THREE from 'three'
import type { TourSite } from '../../bases/city-expansion/base-photo-tour/index.ts'
import { FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import { placeWalker, type BaseCollider, type BaseWalker } from '../../bases/walker/index.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import { SITE, behind, blocksOf, photoSite } from './site.ts'

export interface PhotoScene {
  readonly canvas: HTMLCanvasElement
  readonly site: TourSite
  /** The player's own view, to start from. */
  start(camera: THREE.PerspectiveCamera): void
  /** The picture is seen from this camera from now on; call it each frame. */
  look(camera: THREE.PerspectiveCamera): void
  /** One frame on the canvas, now. */
  draw(): void
  /** Is it still there to be photographed? */
  here(): boolean
  /** The camera goes back to the game. */
  leave(): void
}

const ahead = new THREE.Vector3()
const NOBODY = new THREE.Object3D()

interface CityFacts {
  faction: FactionId
  name: string
  defense: { on: { x: number; y: number; z: number; yaw: number } } | null
}

/** The walkable city, and its yard when a raid is over. */
export function cityScene(ctx: FeatureContext, root: HTMLElement, walker: BaseWalker | null, solids: readonly BaseCollider[]): PhotoScene | null {
  const canvas = root.querySelector('canvas')
  const facts = ctx.hook<CityFacts | null>('cityInfo')
  if (!canvas || !facts) return null
  // (the city keeps these two and reads them each frame: they are written in place)
  const from: [number, number, number] = [0, 0, 0]
  const to: [number, number, number] = [0, 0, 1]
  let pinned = false
  return {
    canvas,
    site: photoSite({ faction: facts.faction, name: facts.name, radius: SITE.city, blocks: blocksOf(solids) }),
    start(camera) {
      if (facts.defense || !walker) {
        const view = behind(facts.defense?.on ?? { x: 0, y: 0, z: 20, yaw: Math.PI })
        camera.position.set(...view.from)
        camera.lookAt(...view.to)
      } else placeWalker(walker, NOBODY, camera)
    },
    look(camera) {
      camera.getWorldDirection(ahead)
      const { x, y, z } = camera.position
      from[0] = x
      from[1] = y
      from[2] = z
      to[0] = x + ahead.x
      to[1] = y + ahead.y
      to[2] = z + ahead.z
      if (pinned) return
      pinned = true
      ctx.hook('cityView', from, to)
    },
    draw: () => ctx.hook('cityRun', 0, true),
    here: () => ctx.mode === 'city' && canvas.isConnected,
    leave() {
      if (pinned && canvas.isConnected) ctx.hook('cityView', null)
    },
  }
}

interface SiegeFacts {
  side: 'attacker' | 'defender'
  defender: FactionId
  result: unknown
}

/** Is this the base's siege, defended by the player, and over? */
export function defended(ctx: FeatureContext): boolean {
  if (ctx.mode !== 'siege' || ctx.phase !== 'ended') return false
  const siege = ctx.hook<SiegeFacts | null>('siegeInfo')
  return !!siege?.result && siege.side === 'defender'
}

/** The field of a siege that is over. Its world's middle is the base's (`integration/stage3/ground.ts`). */
export function siegeScene(ctx: FeatureContext): PhotoScene | null {
  const siege = ctx.hook<SiegeFacts | null>('siegeInfo')
  if (!siege) return null
  const { walls } = ctx.hook<{ walls: { solids: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[] } }>('siegeMatch')
  const canvas = ctx.renderer.domElement
  const seen = new THREE.Matrix4()
  return {
    canvas,
    site: photoSite({
      faction: siege.defender, name: `${FACTION_NAMES[siege.defender]} Bastion`, radius: SITE.siege, floorY: heightAt(0, 0), groundAt: heightAt,
      blocks: blocksOf(walls.solids.map((b): BaseCollider => ({ kind: 'box', ...b, height: LAYOUT.wallHeight + 1 }))),
    }),
    start(camera) {
      camera.position.copy(ctx.camera.position)
      camera.quaternion.copy(ctx.camera.quaternion)
    },
    look(camera) {
      if (seen.equals(camera.matrixWorld)) return
      seen.copy(camera.matrixWorld)
      camera.getWorldDirection(ahead)
      const { x, y, z } = camera.position
      const [ax, ay, az] = [x + ahead.x, y + ahead.y, z + ahead.z]
      // (the hook's heights are over the ground there)
      ctx.hook('pinCamera', [x, y - heightAt(x, z), z], [ax, ay - heightAt(ax, az), az])
    },
    draw: () => ctx.hook('frameCost', 1, false),
    here: () => ctx.mode === 'siege' && ctx.phase === 'ended',
    leave: () => ctx.hook('pinCamera', null),
  }
}
