// When a duel is decided or the raid on the city is over, the winner salutes in the way of their faction, the loser gets up
// onto one knee, and the camera comes round to show it. No hook hands out a fighter's body, so four functions the game calls
// anyway are wrapped while this feature is on; every one goes on to the original. See README.md.
import { CityStand } from '../../bases/integration/city-defense/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import { StancePlayer } from '../../character/stances/index.ts'
import { CaptainAnimator } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'
import { Endings } from './endings.ts'

export function createVictoryEmotes(): FeaturePlugin & { readonly now: Endings | null } {
  let now: Endings | null = null
  /** Runs inside the game's own frame: a fight without its closing picture is better than no picture. */
  const guard = <T>(run: (e: Endings) => T, otherwise: T): T => {
    if (!now) return otherwise
    try {
      return run(now)
    } catch (e) {
      console.error('The closing stances are switched off:', e)
      const broken = now
      now = null
      try {
        broken.dispose()
      } catch {
        // (it is off either way)
      }
      return otherwise
    }
  }

  return {
    id: 'hero-victory-emotes',
    label: 'Victory stances',

    mount(ctx) {
      now = new Endings(ctx)

      const boots = CaptainAnimator.prototype
      const { groundBoots } = boots
      const myBoots = (boots.groundBoots = function (this: CaptainAnimator, dt, s): void {
        if (!guard((e) => e.lay(this, dt, s), false)) groundBoots.call(this, dt, s)
      })

      // the shorter stance a round's winner strikes makes room for this one
      const stances = StancePlayer.prototype
      const { update } = stances
      const myStance = (stances.update = function (this: StancePlayer, dt, body, busy): boolean {
        if (now?.owns(body)) this.machine.cancel(true)
        return update.call(this, dt, body, busy)
      })

      const flair = CharacterFlair.prototype
      const { frame } = flair
      const myFrame = (flair.frame = function (this: CharacterFlair, dt, clock, player, foe, camera): void {
        frame.call(this, dt, clock, player, foe, camera)
        guard((e) => e.match(clock, player, foe), undefined)
      })

      const stand = CityStand.prototype
      const { step } = stand
      const myStep = (stand.step = function (this: CityStand, dt, hands, hero, camera, pinned): void {
        step.call(this, dt, hands, hero, camera, pinned)
        guard((e) => e.city(this, dt, hero, camera, pinned), undefined)
      })

      return () => {
        now?.dispose()
        now = null
        // (somebody may have wrapped one again after us: theirs stays, and ours only passes on)
        if (boots.groundBoots === myBoots) boots.groundBoots = groundBoots
        if (stances.update === myStance) stances.update = update
        if (flair.frame === myFrame) flair.frame = frame
        if (stand.step === myStep) stand.step = step
      }
    },

    update(_ctx, dt) {
      guard((e) => e.update(dt), undefined)
    },

    /** For checks. */
    get now() {
      return now
    },
  }
}

export default createVictoryEmotes()
