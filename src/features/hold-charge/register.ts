// A held move as it looks: the stance, the gathering element and the bar, in every match and on the city's walls. What a
// charge does is not decided here (src/game/hold-charge.ts); `chargeNow` says what goes on. See README.md.
import * as THREE from 'three'
import { CityWalk } from '../../bases/hero/index.ts'
import { chargeNow, type ChargeView } from '../../game/hold-charge.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { copyPose, makePose } from '../../game/motion-pose.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ChargeBar } from './bar.ts'
import { ChargeGlow } from './glow.ts'
import { ChargeStance, layCharge } from './stance.ts'

/** Screens without a hero of the player's own in a fight. */
const ELSEWHERE: readonly string[] = ['menu', 'base', 'visit']

/** The hero of the walkable city: other rooms have one of their own, in a scene without a city. */
function walksInCity(body: THREE.Object3D): boolean {
  const hero = body.parent
  return !!hero?.name.startsWith('base-hero-') && !!hero.parent?.children.some((o) => o.name === 'outpost' || o.name === 'city' || o.name === 'defend')
}

const cityPage = (): HTMLElement | null => document.querySelector<HTMLElement>('.ebct-root')

const viewOf = (mode: string): ChargeView | null => (ELSEWHERE.includes(mode) ? null : mode === 'city' ? chargeNow.wall : chargeNow.match)

export function createHoldCharge(): FeaturePlugin {
  const stance = new ChargeStance()
  let glow: ChargeGlow | null = null
  let bar: ChargeBar | null = null
  /** the hero's body, and the one a city's glow was made ready for */
  let mine: MotionBody | null = null
  let known: MotionBody | null = null
  let matchPage: (() => HTMLElement) | null = null
  let failed = false
  let tierT = 0
  const kept = makePose()
  const slope = new THREE.Vector3()

  const leave = (ctx: FeatureContext): void => {
    mine = known = null
    bar?.hide()
    const v = viewOf(ctx.mode)
    if (v) stance.forget(v)
  }

  return {
    id: 'hold-charge',
    label: 'Charged moves',

    mount(ctx: FeatureContext) {
      let on = true
      failed = false
      glow = new ChargeGlow()
      bar = new ChargeBar()
      // (in the field's scene from the start: its two programs are made behind the loading screen)
      glow.stand(ctx.scene, 0, 0, 0)

      const isMine = (body: MotionBody, x: number, z: number): boolean => {
        if (ctx.mode === 'city') return walksInCity(body.root)
        const p = ctx.player()
        // a figure is put where its fighter is before it is posed
        return !!p && Math.hypot(p.x - x, p.z - z) < (mine === body ? 0.6 : 0.02)
      }
      /** Over the pose a body has just been given. This runs inside the game's own frame: it must never stop it. */
      const lay = (body: MotionBody, up: boolean): void => {
        if (!on || failed) return
        const city = ctx.mode === 'city'
        const v = viewOf(ctx.mode)
        // (nothing charges and nothing is left of the last one: nobody is even looked for. But a city draws with a renderer
        // of its own, and the glow's programs are made there as its hero is first seen)
        if (!v || !(v.on || stance.shows || (city && known !== body))) return
        try {
          const e = (body.root.parent ?? body.root).matrixWorld.elements
          if (!isMine(body, e[12], e[14])) return
          mine = known = body
          if (city) {
            let top: THREE.Object3D = body.root
            while (top.parent) top = top.parent
            glow?.stand(top, e[12], e[13], e[14])
          }
          if (!stance.shows || !up) return
          const { graph, rest } = body
          copyPose(kept, graph.pose)
          layCharge(graph.pose, rest, stance, getSettings().reduceMotion)
          body.write(graph.pose, graph.loose)
        } catch (err) {
          failed = true
          if (mine) mine.write(kept, mine.graph.loose)
          console.error('hold-charge: the stance is switched off', err)
        }
      }

      // In a match the motion library has the last word on a body; in the city the hero's calm walk is laid over that.
      const drive = MotionDrive.prototype
      const walk = CityWalk.prototype
      const was = { drive: drive.update, walk: walk.update }
      const posed = (drive.update = function (this: MotionDrive, dt, s): void {
        was.drive.call(this, dt, s)
        if (dt > 0 && ctx.mode !== 'city') lay(this.body, s.alive && s.downT < 0 && s.grounded)
      })
      const walked = (walk.update = function (this: CityWalk, dt, body, s): boolean {
        const out = was.walk.call(this, dt, body, s)
        if (dt > 0 && ctx.mode === 'city') lay(body, s.alive && s.downT < 0 && s.grounded)
        return out
      })
      return () => {
        on = false
        glow?.dispose()
        bar?.dispose()
        glow = bar = mine = known = matchPage = null
        // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
        if (drive.update === posed) drive.update = was.drive
        if (walk.update === walked) walk.update = was.walk
      }
    },

    update(ctx, dt) {
      if (!glow || !bar) return
      const { mode } = ctx
      const v = viewOf(mode)
      if (!v) return
      if (mode !== 'city' && ctx.paused) return
      const calm = getSettings().reduceMotion
      stance.update(dt, v)
      tierT -= dt
      if (tierT <= 0) {
        tierT = 1
        glow.setTier(ctx.hook<{ tier: string }>('perfInfo').tier)
      }
      if (mode !== 'city') {
        const p = ctx.player()
        if (p && v.on) {
          const g = surfaceAt(p.x, p.z)
          glow.stand(ctx.scene, p.x, g + p.y, p.z)
          glow.lean(slope.set(surfaceAt(p.x - 1, p.z) - surfaceAt(p.x + 1, p.z), 2, surfaceAt(p.x, p.z - 1) - surfaceAt(p.x, p.z + 1)).normalize())
        }
      } else glow.lean(slope.set(0, 1, 0))
      glow.update(dt, v, calm)
      bar.update(dt, v, mode === 'city' ? cityPage : (matchPage ??= () => ctx.hud), calm)
    },

    onModeChange(ctx, mode) {
      leave(ctx)
      if (glow && mode !== 'city') glow.stand(ctx.scene, 0, 0, 0)
    },
  }
}

export default createHoldCharge()
