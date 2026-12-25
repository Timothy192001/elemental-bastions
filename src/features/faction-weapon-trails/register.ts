// Faction trails: hands, forearms and feet draw their faction behind them in blows, dodges and charged strikes. No hook
// hands out the hero's body, so it is met where it is posed (README.md): the player's fighter at `CaptainAnimator.update`,
// the hero of the walkable city at `BaseHero.update`. Both are wrapped while this feature is on; neither is changed.
import type * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { HeroTrails, type Look } from './hero.ts'
import { factionOf, tierFrom } from './rules.ts'

/** Heroes of the city with trails at once (a sparring partner, a visitor). */
const MOST = 4
/** seconds without being posed until what hangs in the air is taken away */
const AWAY = 0.25
/** seconds between two looks at the settings */
const ASK = 1

const busy = (s: CaptainState): boolean => s.comboStep >= 0 || s.bend !== null || !!s.cast || s.charging || s.dodging || s.dashT >= 0

/** The hero of a raid on the walkable city. */
const holdsWall = (hero: BaseHero): boolean => !!hero.root.parent?.children.some((o) => o.name === 'defend')

function sceneOf(o: THREE.Object3D): THREE.Object3D | null {
  let top = o
  while (top.parent) top = top.parent
  return (top as THREE.Scene).isScene ? top : null
}

export function createFactionTrails(): FeaturePlugin & { readonly player: HeroTrails | null; readonly heroes: ReadonlyMap<BaseHero, HeroTrails> } {
  let live = false
  let player: HeroTrails | null = null
  const heroes = new Map<BaseHero, HeroTrails>()
  const look: Look = { tier: 'medium', calm: false }
  let wait = 0
  let spot: { x: number; z: number } | null = null
  let asked = false

  const leave = (hero: BaseHero): void => {
    heroes.get(hero)?.dispose()
    heroes.delete(hero)
  }
  const clear = (): void => {
    player?.dispose()
    player = null
    for (const h of [...heroes.keys()]) leave(h)
  }
  /** The game goes on without trails rather than without a picture. */
  const guard = (what: () => void): void => {
    try {
      what()
    } catch (e) {
      live = false
      clear()
      console.error('The faction trails are switched off:', e)
    }
  }

  /** `at`: a figure right under the field. Does it stand where the player's fighter does? Two are never in one place. */
  const isPlayer = (ctx: FeatureContext, at: THREE.Vector3, root: THREE.Object3D): boolean => {
    const here = (): boolean => !!spot && Math.abs(spot.x - at.x) < 1e-3 && Math.abs(spot.z - at.z) < 1e-3
    // (asked once a frame; the test hooks step the game between two of them)
    if (asked && (here() || known !== root)) return here()
    asked = true
    spot = ctx.player()
    return here()
  }
  let known: THREE.Object3D | null = null

  const fighter = (ctx: FeatureContext, root: THREE.Object3D, dt: number, s: CaptainState): void => {
    if (!player || ctx.phase === 'menu') return
    let at = root
    while (at.parent && at.parent !== ctx.scene) at = at.parent
    if (!at.parent || !isPlayer(ctx, at.position, root)) return
    known = root
    player.posed(root, factionOf(ctx.element, root.userData.harmEl), dt, s, look, chargeNow.match)
  }

  const cityHero = (hero: BaseHero, dt: number): void => {
    let t = heroes.get(hero)
    // (throws from the wall are told apart from the body's state)
    const wall = chargeNow.wall.on || t ? holdsWall(hero) : false
    const strikes = busy(hero.state) || (wall && chargeNow.wall.on)
    if (!t) {
      // One is there from the start, so that its program is made before the first blow. Townsfolk never strike.
      if (heroes.size && !strikes) return
      const scene = sceneOf(hero.root)
      if (!scene) return
      if (heroes.size >= MOST) for (const [h, o] of heroes) if (!o.trails.live) {
        leave(h)
        break
      }
      if (heroes.size >= MOST) return
      heroes.set(hero, (t = new HeroTrails(scene, look)))
    }
    t.posed(hero.captain.root, hero.look.faction, dt, hero.state, look, wall ? chargeNow.wall : undefined)
  }

  return {
    id: 'faction-weapon-trails',
    label: 'Faction trails',

    mount(ctx) {
      live = true
      // (in the field from here on: its one program is compiled behind the loading screen with everything else)
      player = new HeroTrails(ctx.scene, look)
      const body = CaptainAnimator.prototype
      const base = BaseHero.prototype
      const { update } = body
      const { update: turn, dispose } = base
      const posed = (body.update = function (this: CaptainAnimator, dt: number, s: CaptainState): void {
        update.call(this, dt, s)
        // (the animator keeps its body to itself)
        if (live && dt > 0) guard(() => fighter(ctx, (this as unknown as { root: THREE.Object3D }).root, dt, s))
      })
      const turned = (base.update = function (this: BaseHero, dt: number, level?: number): void {
        turn.call(this, dt, level)
        if (live && dt > 0) guard(() => cityHero(this, dt))
      })
      const gone = (base.dispose = function (this: BaseHero): void {
        leave(this)
        dispose.call(this)
      })
      return () => {
        live = false
        clear()
        // (somebody may have wrapped them again after us: theirs stays, and ours only passes on)
        if (body.update === posed) body.update = update
        if (base.update === turned) base.update = turn
        if (base.dispose === gone) base.dispose = dispose
      }
    },

    update(ctx, dt) {
      if (!live) return
      asked = false
      if (player && (player.away += dt) > AWAY && player.trails.live) player.rest()
      for (const t of heroes.values()) if ((t.away += dt) > AWAY && t.trails.live) t.rest()
      if ((wait -= dt) > 0) return
      wait = ASK
      look.calm = getSettings().reduceMotion
      const city = ctx.mode === 'city' ? ctx.hook<{ quality?: string } | null>('cityInfo')?.quality : undefined
      look.tier = tierFrom(city ?? ctx.hook<{ tier?: string }>('perfInfo').tier)
    },

    onModeChange() {
      wait = 0
      known = null
      player?.rest()
      for (const h of [...heroes.keys()]) leave(h)
    },

    /** For checks. */
    get player() {
      return player
    },
    get heroes() {
      return heroes
    },
  }
}

export default createFactionTrails()
