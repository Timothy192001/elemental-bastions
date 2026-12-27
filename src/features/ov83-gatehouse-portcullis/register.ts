// OV-83, the gatehouse portcullis of the War Gate's sieges, Attack and Defend. It falls before the attackers, takes the worst
// of what is meant for the gate until it is beaten to scrap, and a squad with pikes holds the gateway behind it. A defending
// hero strikes the winch in the yard, or taps its line in the Orders drawer; nothing else is on the page. See README.md.
import { toElement } from '../../bases/core/index.ts'
import { Stage3, joinSieges } from '../../bases/integration/stage3/index.ts'
import { plumes } from '../../game/plumes.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeaturePlugin } from '../types.ts'
import type { PortcullisLooks } from './looks.ts'
import type { Beat } from './rules.ts'
import { Portcullis } from './siege.ts'
import { CSS, PortcullisTile } from './tile.ts'

/** Seconds of the fight after which a defender is told of the winch; seconds between two clangs. */
const TELL = 9
const CLANG = 0.32

let gate: Portcullis | null = null
let looks: PortcullisLooks | null = null
let tile: PortcullisTile | null = null
/** the running siege, for its sounds and its captain's lines */
let stage: Stage3 | null = null
let told = false
let quiet = 0

function end(): void {
  gate?.dispose()
  looks?.dispose()
  tile?.dispose()
  gate = looks = tile = stage = null
  told = false
}

const spot = { x: 0, y: 2, z: 0 }

function heard(beat: Beat | 'thrust', x: number, z: number): void {
  looks?.beat(beat)
  if (!stage || beat === 'thrust') return
  const { audio, shake, announce } = stage['h']
  spot.x = x
  spot.z = z
  switch (beat) {
    case 'released': return audio.siege('creak', 0.9, spot)
    case 'tooth': return audio.siege('creak', 0.45, spot)
    case 'home': return audio.siege('creak', 1, spot)
    case 'slam':
      audio.siege('ramBoom', 1.2, spot)
      audio.impact('blocked', true, true, spot)
      return shake(x, z, 0.35)
    case 'clang':
      if (quiet > 0) return
      quiet = CLANG
      return audio.impact('blocked', true, false, spot)
    case 'buckle':
      audio.siege('splinter', 0.7, spot)
      return audio.impact('blocked', true, true, spot)
    case 'break':
      audio.siege('splinter', 1.4, spot)
      audio.guardBreak(toElement(stage.match.o.defender), spot)
      shake(x, z, 0.4)
      return announce(stage.side === 'defender' ? 'The portcullis is broken: only the timber holds now!' : 'Their portcullis is broken. The gate stands bare!')
  }
}

/** The winch and the lowered iron are solid for the player's fighter, as the base's walls are. Returns what takes it back. */
function makeSolid(): () => void {
  const was = Stage3.prototype.circles
  const mine = function (this: Stage3): ReturnType<typeof was> {
    const out = was.call(this)
    if (gate?.match === this.match) {
      stage = this
      gate.solids(out)
    }
    return out
  }
  Stage3.prototype.circles = mine
  return () => {
    if (Stage3.prototype.circles === mine) Stage3.prototype.circles = was
  }
}

const plugin: FeaturePlugin = {
  id: 'ov83-gatehouse-portcullis',
  label: 'Gatehouse portcullis',
  modes: ['siege'],

  mount(ctx) {
    const style = document.createElement('style')
    style.textContent = CSS
    document.head.append(style)
    const leave = joinSieges((m) => {
      end()
      const mine = (gate = new Portcullis(m))
      mine.onBeat = heard
      if (m.o.player === 'defender') tile = new PortcullisTile(mine)
      // (a gate that holds for no reason would be a riddle: without its picture there is none)
      import('./looks.ts').then(({ PortcullisLooks }) => {
        if (gate !== mine) return
        looks = new PortcullisLooks(mine, m.o.defender, surfaceAt, plumes)
        ctx.scene.add(looks.group)
      }).catch((e) => {
        if (gate === mine) end()
        console.warn('ov83-gatehouse-portcullis: no portcullis in this siege.', e)
      })
      return mine
    })
    const soften = makeSolid()
    return () => {
      leave()
      soften()
      end()
      style.remove()
    }
  },

  update(ctx, dt) {
    if (!gate) return
    if (ctx.hook('siegeMatch') !== gate.match) return end()
    tile?.update(dt)
    if (ctx.paused) return
    quiet -= dt
    looks?.update(dt)
    if (told || !tile || !stage || !gate.live || gate.match.stage1Time < TELL) return
    told = true
    stage['h'].announce('Strike the winch by the gate to drop the portcullis, or raise it.')
  },

  onModeChange(_ctx, mode) {
    if (mode !== 'siege') end()
  },
}

export default plugin
