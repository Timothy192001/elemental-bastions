// Elemental combo chains: blows landed one after another in a one-on-one match and in the raid on the walkable city
// ("Defend") wind the player's element round whoever is struck, ring a little higher each time, and surge at the third and
// the fifth. Only light, sound and a counter: no blow is made stronger. See README.md.
import type * as THREE from 'three'
import { toElement } from '../../bases/core/index.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { teamHex } from '../../game/palette.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Badge } from './badge.ts'
import { Chime } from './chime.ts'
import { MatchFight, RaidFight, type Fight, type Told } from './fights.ts'
import { FlourishMesh } from './mesh.ts'
import { Chain, SHARE, flourish, tierFrom, wordOf } from './rules.ts'

function muted(): boolean {
  try {
    return localStorage.getItem('eb_muted') === '1'
  } catch {
    return false
  }
}

/** One fight, from its first frame to its last. */
class Running implements Told {
  readonly chain: Chain
  private readonly fight: Fight
  private readonly look: FlourishMesh
  private readonly badge: Badge
  private readonly chime = new Chime(window)
  private readonly share: number

  constructor(ctx: FeatureContext, fight: Fight) {
    this.fight = fight
    this.chain = new Chain(fight.window)
    let scene: THREE.Object3D = ctx.scene
    if (fight.raid) for (scene = fight.raid.group; scene.parent; ) scene = scene.parent
    this.share = SHARE[tierFrom(fight.raid ? ctx.hook<{ quality?: string }>('cityInfo').quality : ctx.hook<{ tier: string }>('perfInfo').tier)]
    this.look = new FlourishMesh(fight.faction, scene)
    this.badge = new Badge((fight.raid && document.querySelector<HTMLElement>('.ebct-root')) || ctx.hud, !!fight.raid)
  }

  /** False once the fight is over. */
  update(ctx: FeatureContext, dt: number): boolean {
    if (!this.fight.update(dt, this)) return false
    if (ctx.paused) return true
    if (this.chain.step(dt)) this.badge.hide()
    this.look.update(dt)
    return true
  }

  link(x: number, y: number, z: number, size: number): void {
    const n = this.chain.hit()
    if (!n) return
    const { faction } = this.fight
    const s = getSettings()
    this.look.calm = s.reduceMotion
    // (fewer ribbons while frames run late, and with the player's own Particles setting: both are in LOAD_SHED)
    flourish(n, this.share * LOAD_SHED.share * (s.reduceMotion ? 0.5 : 1), (b) => this.look.put(b, x, y, z, size))
    this.badge.link(n, wordOf(faction, n), teamHex(toElement(faction), s.teamColors), s.reduceMotion)
    this.chime.sound(faction, n, s, muted())
  }

  keep(): void {
    this.chain.keep()
  }

  broken(): void {
    if (this.chain.drop()) this.badge.hide()
  }

  dispose(): void {
    this.look.dispose()
    this.badge.dispose()
    this.chime.dispose()
  }
}

let live = false
let on: Running | null = null

function end(): void {
  on?.dispose()
  on = null
}

const plugin: FeaturePlugin = {
  id: 'elemental-combo-chains',
  label: 'Elemental combo chains',

  mount() {
    live = true
    return () => {
      live = false
      end()
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (!on) {
      const fight = RaidFight.find(ctx) ?? MatchFight.find(ctx)
      if (!fight) return
      on = new Running(ctx, fight)
    }
    if (!on.update(ctx, dt)) end()
  },

  onModeChange() {
    end()
  },
}

export default plugin
