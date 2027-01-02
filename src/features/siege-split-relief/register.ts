import { inPolygon } from '../../bases/layout/index.ts'
import { cellAt, orderUnit, zoneState, type InnerUnit } from '../../bases/siege/inner/index.ts'
import { StreetFight } from '../siege-after-breach/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// Split Up keeps existing assignments when it sends reserves. If an entire
// party fell and no reserve replaced it, spare one squad from the other side.
function cover(fight: StreetFight): void {
  const s = fight.match.inner
  const sent = fight['sent']
  if (!s || s.result || sent.size < 2) return
  const forge = zoneState(s, 'forge')
  const barracks = zoneState(s, 'barracks')
  if (!forge.open || !barracks.open || forge.taken || barracks.taken) return

  let from: 'forge' | 'barracks' | undefined
  let squads = 0, inside = 0
  let occupying: InnerUnit | undefined
  for (let i = 0; i < s.units.length; i++) {
    const u = s.units[i]
    if (u.side !== 'attacker' || u.soldiers <= 0) continue
    if (u.order !== 'forge' && u.order !== 'barracks') continue
    if (from && from !== u.order) return
    from = u.order
    // Count direct orders as coverage, but never redirect those squads.
    if (sent.get(u.id) !== u.order) continue
    squads++
    if (inPolygon(u.order === 'forge' ? forge.area : barracks.area, u.x, u.z)) {
      inside++
      occupying = u
    }
  }
  if (!from || squads < 2) return

  const target = from === 'forge' ? 'barracks' : 'forge'
  let best: InnerUnit | undefined
  let time = Infinity
  for (let i = 0; i < s.units.length; i++) {
    const u = s.units[i]
    if (u.side !== 'attacker' || u.soldiers <= 0 || u.order !== from || sent.get(u.id) !== from) continue
    // Do not walk the only crew on site off an active capture.
    if (inside === 1 && u === occupying) continue
    const cell = cellAt(s.nav, u.x, u.z)
    if (cell < 0) continue
    const travel = s.fields[target][cell] / u.speed
    if (travel < time) {
      time = travel
      best = u
    }
  }
  if (best && orderUnit(s, best.id, target)) sent.set(best.id, target)
}

const plugin: FeaturePlugin = {
  id: 'siege-split-relief',
  label: 'Keep both sides of Split Up covered',
  mount() {
    let live = true
    const proto = StreetFight.prototype
    const send = proto['send']
    const dispatch = proto['send'] = function (this: StreetFight) {
      send.call(this)
      if (live && this.detour === 'split' && this.part === 'detour') cover(this)
    }
    return () => {
      live = false
      if (proto['send'] === dispatch) proto['send'] = send
    }
  },
}

export default plugin
