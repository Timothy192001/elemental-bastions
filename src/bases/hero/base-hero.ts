// The hero who stands in a player's base: the realistic hooded fighter of their faction in plain robes, on the game's own
// body, clips and cloth (motion-loader.ts, motion-body.ts, src/character). Nothing is modelled here, and there is no
// stand-in: when the fighter's file cannot be had, the answer is null and the caller asks again later.

import * as THREE from 'three'
import { SecondaryRig } from '../../character/secondary-motion/index.ts'
import { StancePlayer, type StanceKind } from '../../character/stances/index.ts'
import { makeCaptainState, type Captain, type CaptainState } from '../../game/captain.ts'
import type { MotionStage } from '../../game/motion-stage.ts'
import { gameShelf, wearMotion, type LibraryShelf } from '../../game/motion-body.ts'
import { forgeBody, forgeManifest, forgeSources, forgeStatus, forgeWorn, loadForge, onForge } from '../../game/motion-loader.ts'
import { pickCharacter } from '../../game/motion-cast.ts'
import { WIND, gustAt } from '../../game/wind.ts'
import type { FactionId } from '../core/index.ts'
import { HeroPaint } from './paint.ts'
import { leaveOff } from './parts.ts'
import { heroLook, type HeroCustomization, type HeroLook } from './starter.ts'
import { CityWalk } from './walk.ts'

export interface BaseHeroOptions {
  /** the running game's stage, when there is one: the hero then shares its clips instead of working them out again */
  stage?: Pick<MotionStage, 'body' | 'posed'>
}

/** The air in a courtyard (m/s): calm, and what a gust adds. */
const AIR = { calm: 0.5, gust: 2.2 }

export class BaseHero {
  /** put this in the scene: feet at its origin, facing +Z */
  readonly root = new THREE.Group()
  readonly captain: Captain
  /** what the body is told each frame (`speed` for a walk about the base, `lookYaw`, ...) */
  readonly state: CaptainState = { ...makeCaptainState(), calm: true }
  /** what swings loose: skirt, hems, hood, sash and hair (null if this body has nothing loose) */
  readonly cloth: SecondaryRig | null
  readonly stance: StancePlayer
  readonly walk = new CityWalk()
  look: HeroLook
  private readonly paint: HeroPaint
  private readonly wind = { x: 0, z: 0 }
  private time = 0

  constructor(captain: Captain, look: HeroLook) {
    this.captain = captain
    this.look = look
    this.root.name = `base-hero-${look.faction}`
    this.root.add(captain.root)
    if (look.outfit.leaveOff.length) captain.lod.through(leaveOff(look.outfit.leaveOff))
    this.paint = new HeroPaint(captain.root)
    this.paint.apply(look)
    this.cloth = SecondaryRig.find(captain.root, look.faction)
    this.stance = new StancePlayer(look.outfit.element, captain.root)
  }

  /** Other colours, at once, on the same body. */
  customize(customization: Partial<HeroCustomization>): void {
    this.look = heroLook(this.look.faction, { ...this.look.custom, ...customization })
    this.paint.apply(this.look)
  }

  /** Strike the faction's ready or victory stance once; walking off ends it. Otherwise the hero stands at ease. */
  strike(kind: StanceKind = 'intro'): void {
    if (kind === 'intro') this.stance.machine.intro()
    else this.stance.machine.victory()
  }

  /** Once a frame. `level`: detail, 0 = close up, up to 3 = far off. */
  update(dt: number, level = 0): void {
    if (!(dt > 0)) return
    this.time += dt
    const { animator, lod } = this.captain
    this.root.updateMatrixWorld(true)
    lod.set(level)
    animator.update(dt, this.state)
    const body = animator.motion?.body
    if (body) {
      this.walk.update(dt, body, this.state)
      this.stance.update(dt, body, this.state.speed > 0.04)
    }
    animator.groundBoots(dt, this.state)
    const e = this.root.matrixWorld.elements
    const g = AIR.calm + AIR.gust * gustAt(e[12], e[14], this.time)
    this.wind.x = WIND.dirX * g
    this.wind.z = WIND.dirZ * g
    this.cloth?.update(dt, this.wind)
  }

  /** Out of the scene; the pictures and shapes stay, for they belong to every fighter of this kind. */
  dispose(): void {
    this.root.removeFromParent()
    const bones = new Set<THREE.Skeleton>()
    this.captain.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) bones.add((o as THREE.SkinnedMesh).skeleton)
    })
    for (const s of bones) s.dispose()
    for (const m of this.paint.materials) m.dispose()
  }
}

const wardrobe = (id: string | null): { id: string | null; sources: ReturnType<typeof forgeSources>; manifest: ReturnType<typeof forgeManifest> } =>
  ({ id, sources: forgeSources(id), manifest: forgeManifest(id) })

let shelf: Promise<LibraryShelf | null> | null = null
/** One shelf of clips for every hero; packs that arrive late flow into it. */
async function clips(): Promise<LibraryShelf | null> {
  shelf ??= gameShelf().then((s) => {
    if (s) onForge(() => s.refill(wardrobe))
    return s
  }).catch(() => null)
  const got = await shelf
  if (!got) shelf = null // (its file did not come: look again next time)
  return got
}

/**
 * A hero in their faction's starter outfit, coloured by whatever `customization` a save holds (missing or unknown parts
 * keep the fighter's own colours). Never rejects; null when the fighter or its movements could not be loaded.
 */
export async function createBaseHero(faction: FactionId, customization?: Partial<HeroCustomization> | null, options: BaseHeroOptions = {}): Promise<BaseHero | null> {
  const look = heroLook(faction, customization)
  const { element } = look.outfit
  try {
    await loadForge(false)
    // the element's own fighter in robes; for Stone that is the hooded V68
    const list = forgeStatus().characters
    const id = pickCharacter(list, element, 'foe') ?? pickCharacter(list, element, 'player')
    if (id === null || !(await forgeWorn(id))) return null
    const cap = options.stage ? options.stage.body(id, element) : forgeBody(id, element)
    if (!cap) return null
    if (options.stage) await options.stage.posed(cap)
    else {
      const s = await clips()
      if (s) wearMotion(cap, s, wardrobe(id))
    }
    // (without the motion library it would stand in its bind pose)
    if (!cap.animator.motion) return null
    return new BaseHero(cap, look)
  } catch (e) {
    console.warn('The base hero could not be made:', e)
    return null
  }
}
