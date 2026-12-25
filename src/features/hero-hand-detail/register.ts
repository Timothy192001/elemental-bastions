// The hero's hands: skin, wrist wraps and what the fingers do, in the walkable city and in matches. No hook hands out the
// hero's body, so they are met where they are posed: `CaptainAnimator.update` is wrapped while this feature is on (README.md).
import * as THREE from 'three'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { HeroHands } from './hands.ts'

/** Heroes at once, at most: a visit has other players' too. */
const MOST = 4
/** s without being posed, and in no scene any more: gone */
const AWAY = 1
const BASE_HERO = /^base-hero-(stone|tide|flame|gale)$/

const inScene = (o: THREE.Object3D): boolean => {
  let top = o
  while (top.parent) top = top.parent
  return (top as THREE.Scene).isScene === true
}

interface Worn {
  hands: HeroHands
  /** the player's fighter in a match: checked each time, for bodies are lent to others there */
  match: boolean
  away: number
}

export function createHeroHands(): FeaturePlugin & { readonly worn: ReadonlyMap<CaptainAnimator, Worn> } {
  const worn = new Map<CaptainAnimator, Worn>()
  /** bodies that could not be given hands are left as they are */
  let failed = new WeakSet<CaptainAnimator>()
  let live = false
  let spot: { x: number; z: number } | null = null
  let asked = false

  const take = (a: CaptainAnimator): void => {
    const w = worn.get(a)
    worn.delete(a)
    w?.hands.dispose()
  }
  const clear = (): void => {
    for (const a of [...worn.keys()]) take(a)
  }

  /** `at`: the figure, right under the scene. Does it stand where the player's fighter does? Two fighters are never in the same place. */
  const isPlayer = (ctx: FeatureContext, at: THREE.Object3D, known: boolean): boolean => {
    const here = (): boolean => !!spot && Math.abs(spot.x - at.position.x) < 1e-3 && Math.abs(spot.z - at.position.z) < 1e-3
    // (asked once a frame; again before somebody is taken for another, for the test hooks step the game between frames)
    if (asked && (!known || here())) return here()
    asked = true
    spot = ctx.player()
    return here()
  }

  /** The faction of the hero whose body this is, or null when it is somebody else's. */
  const heroOf = (ctx: FeatureContext, root: THREE.Object3D, known: boolean): { faction: FactionId; match: boolean } | null => {
    let at = root
    let base: RegExpExecArray | null = null
    while (!base && at.parent && !(at.parent as THREE.Scene).isScene) base = BASE_HERO.exec((at = at.parent).name)
    if (base) return { faction: base[1] as FactionId, match: false }
    if (ctx.phase === 'menu' || ctx.mode === 'menu' || ctx.mode === 'city' || !isPlayer(ctx, at, known)) return null
    return { faction: toFaction(ctx.element), match: true }
  }

  const pose = (ctx: FeatureContext, a: CaptainAnimator, root: THREE.Object3D, dt: number, s: CaptainState): void => {
    if (failed.has(a) || !a.hands.length || !(dt > 0)) return
    try {
      let w = worn.get(a)
      if (!w || w.match) {
        const hero = heroOf(ctx, root, !!w)
        if (w && (!hero || hero.faction !== w.hands.faction)) {
          take(a)
          w = undefined
        }
        if (!hero) return
        if (!w) {
          if (worn.size >= MOST) return
          // (a body that got a fresh animator keeps nothing of the old one's)
          for (const [b, old] of worn) if (old.hands.root === root) take(b)
          worn.set(a, (w = { hands: new HeroHands(root, a, hero.faction), match: hero.match, away: 0 }))
        }
      }
      w.away = 0
      w.hands.update(dt, s)
    } catch (e) {
      // never into the game's own frame
      console.warn('The hero hands could not be shown:', e)
      failed.add(a)
      take(a)
    }
  }

  return {
    id: 'hero-hand-detail',
    label: 'Hero hand detail',

    mount(ctx) {
      live = true
      failed = new WeakSet()
      const proto = CaptainAnimator.prototype
      const { update } = proto
      const posed = (proto.update = function (this: CaptainAnimator, dt: number, s: CaptainState): void {
        update.call(this, dt, s)
        // (the body hangs in the figure under a root of its own; the animator keeps it to itself)
        if (live) pose(ctx, this, (this as unknown as { root: THREE.Object3D }).root, dt, s)
      })
      return () => {
        live = false
        clear()
        // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
        if (proto.update === posed) proto.update = update
      }
    },

    update(_ctx, dt) {
      asked = false
      for (const [a, w] of worn) if ((w.away += dt) > AWAY && !inScene(w.hands.root)) take(a)
    },

    onModeChange() {
      for (const [a, w] of worn) if (!inScene(w.hands.root)) take(a)
    },

    /** Who wears them, for checks. */
    get worn() {
      return worn
    },
  }
}

export default createHeroHands()
