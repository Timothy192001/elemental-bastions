import { Stage3, joinSieges, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { Drawer } from './drawer.ts'
import { Orders } from './orders.ts'
import { guide } from './ranks.ts'
import { Standards } from './standards.ts'

let current: Orders | null = null
let drawer: Drawer | null = null
let standards: Standards | null = null
let release: (() => void) | undefined

// The optional squad strip otherwise calls every regroup "Rally", including
// a detachment ordered to secure the center.
interface Reader {
  m: Orders['match']
  read(): { squads: { id: string; place: string }[] }
}
type Strip = { SiegeReader?: { prototype: Reader } }
const strips: Record<string, Strip> = import.meta.env
  ? import.meta.glob<Strip>('../siege-minimap-orders/rules.ts', { eager: true }) : {}

function labelCenter(): (() => void) | undefined {
  const proto = strips['../siege-minimap-orders/rules.ts']?.SiegeReader?.prototype
  if (!proto?.read) return
  const read = proto.read
  let live = true
  const ours = proto.read = function (this: Reader) {
    const out = read.call(this)
    if (live && current && current.match === this.m && this.m.stage === 'outer') {
      for (let i = 0; i < out.squads.length; i++) {
        const row = out.squads[i]
        const action = current.find(row.id)?.action
        if (action === 'center') row.place = 'Center'
        if (action === 'hold') row.place = 'Hold'
      }
    }
    return out
  }
  return () => {
    live = false
    if (proto.read === ours) proto.read = read
  }
}

function clear(): void {
  release?.()
  release = undefined
  drawer?.dispose()
  standards?.dispose()
  drawer = standards = current = null
}

const plugin: FeaturePlugin = {
  id: 'siege-bf-lane-orders',
  label: 'Direct attacking squads by road',
  modes: ['siege'],
  mount() {
    const unlabel = labelCenter()
    const leave = joinSieges(m => {
      clear()
      if (m.o.player !== 'attacker') return null
      return current = new Orders(m)
    })
    const proto = Stage3.prototype
    const { init, draw, dispose } = proto
    let live = true
    const prepare = proto.init = function (this: Stage3) {
      init.call(this)
      if (!live || current?.match !== this.match) return
      const host: Stage3Host = this['h']
      current.say = text => host.announce(text)
      release = guide(current, this['followers'])
      standards = new Standards(host, current)
    }
    const show = proto.draw = function (this: Stage3, dt, camera, playing, shadow) {
      draw.call(this, dt, camera, playing, shadow)
      if (live && current?.match === this.match) standards?.draw(camera)
    }
    const end = proto.dispose = function (this: Stage3) {
      if (live && current?.match === this.match) clear()
      dispose.call(this)
    }
    return () => {
      live = false
      unlabel?.()
      leave()
      clear()
      if (proto.init === prepare) proto.init = init
      if (proto.draw === show) proto.draw = draw
      if (proto.dispose === end) proto.dispose = dispose
    }
  },
  update(ctx) {
    if (!current) return
    if (ctx.mode !== 'siege' || current.match.stage !== 'outer' || current.match.result) {
      if (drawer) {
        drawer.dispose()
        drawer = null
      }
      return
    }
    if (!drawer) {
      const root = ctx.hud.querySelector<HTMLElement>('.ebod-siege')
      if (root) drawer = new Drawer(root, current)
    }
    drawer?.update()
  },
}

export default plugin
