// Combat trails and sparks (OV-79): crisp ribbons in the faction's look behind thrown moves in every match, and in Conquest,
// Last Stand and Combat Depth, which had none of it, sparks the way a blow went, rings of scorch, frost or dust on the ground,
// foes' striking limbs, and weight. Two draw calls at most, no light, nothing on the page. What is there already is not done
// twice: README.md. No hook tells of any of this, so it is listened to where it happens and put back after.
import type * as THREE from 'three'
import { CaptainAnimator, type CaptainState } from '../../game/captain.ts'
import { GameFeel } from '../../game/feel.ts'
import { HitConfirm } from '../../game/hit-confirm.ts'
import { impacts } from '../../game/impact-visuals.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { ReactionWords } from '../../game/reaction-words.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { TechniqueRunner } from '../../game/techniques-run.ts'
import { MoveRunner } from '../charged-techniques/seam.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { after } from './listen.ts'
import { Show } from './show.ts'

let on: Show | null = null

/** The game's feel, whoever holds it: met while a hook reads from it. */
function feelOf(ctx: FeatureContext, show: Show): void {
  const stop = after(GameFeel.prototype, 'info', (self) => void (show.feel = self))
  try {
    ctx.hook('punchInfo')
  } catch {
    // (then blows are only seen, not felt)
  } finally {
    stop()
  }
}

/** What runs every frame is written out: no list of arguments is made. Returns what puts it back. */
function perFrame(show: Show): () => void {
  const body = CaptainAnimator.prototype
  const moves = MoveRunner.prototype
  const older = TechniqueRunner.prototype
  const kit = KitRunner.prototype
  const { update } = body
  const { draw } = moves
  const { update: fly } = older
  const { update: run } = kit
  let live = true
  const posed = (body.update = function (this: CaptainAnimator, dt: number, s: CaptainState): void {
    update.call(this, dt, s)
    if (!live || show.broken) return
    try {
      // (the animator keeps its body to itself)
      show.posed((this as unknown as { root: THREE.Object3D }).root, dt, s)
    } catch (e) {
      show.stop(e)
    }
  })
  const drew = (moves.draw = function (this: MoveRunner): void {
    draw.call(this)
    if (!live || show.broken) return
    try {
      show.draw(this)
    } catch (e) {
      show.stop(e)
    }
  })
  const flew = (older.update = function (this: TechniqueRunner, dt: number): void {
    fly.call(this, dt)
    if (live) show.techniques = this
  })
  const ran = (kit.update = function (this: KitRunner, dt: number): void {
    run.call(this, dt)
    if (live) show.kit = this
  })
  return () => {
    live = false
    // (somebody may have wrapped them again after us: theirs stays, and ours only passes on)
    if (body.update === posed) body.update = update
    if (moves.draw === drew) moves.draw = draw
    if (older.update === flew) older.update = fly
    if (kit.update === ran) kit.update = run
  }
}

const plugin: FeaturePlugin & { readonly now: Show | null } = {
  id: 'combat-trails-sparks',
  label: 'Combat trails and sparks',

  mount(ctx) {
    const show = (on = new Show(ctx))
    const safe = (what: () => void): void => {
      if (show.broken) return
      try {
        what()
      } catch (e) {
        show.stop(e)
      }
    }
    show.calm = getSettings().reduceMotion
    feelOf(ctx, show)
    const bus = impacts()
    const offs = [
      onSettingsChange((s) => void (show.calm = s.reduceMotion)),
      perFrame(show),
      // a blow of the player's: how hard, then where
      after(GameFeel.prototype, 'onHit', (_f, tier) => show.hit(tier)),
      after(GameFeel.prototype, 'onBlocked', () => show.blocked()),
      after(HitConfirm.prototype, 'show', (_h, kind, x, y, z) => safe(() => show.landed(kind === 'block', x, y, z))),
      after(GameFeel.prototype, 'onPlayerHurt', (_f, tier, right, up) => safe(() => show.taken(tier, right, up))),
      after(ReactionWords.prototype, 'show', (_w, word, _c, x, y, z) => safe(() => show.word(word, x, y, z))),
      // (a flash that is held back is a fist's: its blow is told above)
      ...(bus ? [after(bus, 'blast', (_b, el, x, y, z, size, flash = 1) => { if (flash >= 1) safe(() => show.burst(el, x, y, z, size)) })] : []),
    ]
    return () => {
      for (const off of offs) off()
      show.dispose()
      if (on === show) on = null
    }
  },

  update(_ctx, dt) {
    if (!on || on.broken) return
    try {
      on.update(dt)
    } catch (e) {
      on.stop(e)
    }
  },

  /** For checks. */
  get now() {
    return on
  },
}

export default plugin
