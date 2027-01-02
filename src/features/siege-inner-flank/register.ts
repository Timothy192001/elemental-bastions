import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import { turned } from '../../bases/integration/stage3/ground.ts'
import type { HeroView } from '../../bases/integration/stage3/types.ts'
import { distanceToPolygon, inPolygon } from '../../bases/layout/index.ts'
import { INNER, cellAt, orderUnit, troopsInside, zoneState, type InnerState, type InnerUnit } from '../../bases/siege/inner/index.ts'
import type { FeaturePlugin } from '../types.ts'

type Target = 'forge' | 'barracks'

function useful(s: InnerState, target: Target): boolean {
  const zone = zoneState(s, target)
  if (!zone.open || zone.taken) return false
  if (target === 'barracks') return s.relief > 0
  if (s.turretFire) for (const gun of s.turrets) if (gun.hp > 0) return true
  return false
}

function lastWave(s: InnerState): number {
  const later = Math.ceil(s.relief / INNER.relief.wave) - 1
  return s.reliefWait + later * INNER.relief.every
}

// Give the wing the benefit of a clear run to the nearest edge. The street
// field leads farther, to the rally point inside the Training Ground.
function canCutOffRelief(s: InnerState, u: InnerUnit, hero: HeroView | null): boolean {
  const zone = zoneState(s, 'barracks')
  const distance = distanceToPolygon(zone.area, u.x, u.z)
  // Relief leaves before capture on the same tick. Entry counts immediately.
  const entryTick = Math.max(1, Math.ceil(distance / (u.speed * INNER.tick)))
  const ticks = Math.ceil(lastWave(s) / INNER.tick) - entryTick
  if (ticks <= 0) return false

  const C = INNER.capture
  let crew = u.soldiers
  if (crew < C.crew) {
    if (hero?.up && inPolygon(zone.area, turned(hero.x), turned(hero.z))) crew += C.hero
    for (const ally of s.units) {
      if (ally !== u && ally.side === 'attacker' && inPolygon(zone.area, ally.x, ally.z)) crew += ally.soldiers
    }
  }
  return zone.progress + ticks * INNER.tick * Math.min(1, crew / C.crew) / C.zone >= 1 - 1e-6
}

// Leave at least half the soldiers on the main advance. Use the siege's
// street distances and capture rate so a short route through a wall never wins.
function detachment(s: InnerState, target: Target, hero: HeroView | null): InnerUnit | null {
  if (!useful(s, target)) return null
  const limit = troopsInside(s, 'attacker') / 2
  const remaining = (1 - zoneState(s, target).progress) * INNER.capture.zone
  let best: InnerUnit | null = null
  let time = INNER.limit - s.time
  for (const u of s.units) {
    if (u.side !== 'attacker' || !u.soldiers || u.soldiers > limit) continue
    const cell = cellAt(s.nav, u.x, u.z)
    if (cell < 0) continue
    const distance = s.fields[target][cell]
    const cost = distance / u.speed + remaining * Math.max(1, INNER.capture.crew / u.soldiers)
    if (cost < time && (target !== 'barracks' || canCutOffRelief(s, u, hero))) {
      best = u
      time = cost
    }
  }
  return best
}

// Reinforcements are appended on both sides. Consider only new arrivals,
// and budget the full street route while an abandoned capture drains.
function replacement(s: InnerState, first: number): InnerUnit | null {
  const deadline = Math.min(INNER.limit - s.time, lastWave(s))
  const ground = zoneState(s, 'barracks')
  for (let i = first; i < s.units.length; i++) {
    const u = s.units[i]
    if (u.side !== 'attacker' || !u.soldiers || u.soldiers * 2 > troopsInside(s, 'attacker')) continue
    const cell = cellAt(s.nav, u.x, u.z)
    if (cell < 0) continue
    // Movement and capture share the entry tick. A tie goes to the guards.
    const entry = Math.max(1, Math.ceil(s.fields.barracks[cell] / (u.speed * INNER.tick)))
    const progress = Math.max(0, ground.progress - (entry - 1) * INNER.tick / INNER.capture.drain)
    const capture = (1 - progress) * INNER.capture.zone * Math.max(1, INNER.capture.crew / u.soldiers)
    if (entry - 1 + Math.ceil(capture / INNER.tick) < Math.ceil(deadline / INNER.tick)) return u
  }
  return null
}

const plugin: FeaturePlugin = {
  id: 'siege-inner-flank',
  label: 'Flank the Workshop or Training Ground after a breach',
  mount() {
    let live = true
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      let squad: InnerUnit | null = null
      let target: Target = 'forge'
      // First unseen unit, or -1 when no replacement is owed.
      let next = -1
      const command = m.command

      // Inside the walls the Orders drawer sends an army-wide scatter
      // for Flank. The match first gives everyone the normal advance and
      // lets any opening plan know that the player has taken command.
      m.command = request => {
        const result = command.call(m, request)
        const s = m.inner
        if (!live || !result.ok || !s || s.result || m.stage !== 'inner') return result
        if (squad && (!request.squads || !squad.soldiers || result.squads.includes(squad.id))) squad = null
        if (request.command !== 'scatter' || request.squads) return result
        // Slow the guns first. If that can't help, cut off reinforcements.
        target = 'forge'
        let unit = detachment(s, target, m.hero)
        if (!unit) {
          target = 'barracks'
          unit = detachment(s, target, m.hero)
        }
        if (unit && orderUnit(s, unit.id, target)) squad = unit
        next = target === 'barracks' && s.reserve > 0 ? s.units.length : -1
        return result
      }

      return {
        figures: [],
        step() {
          if (!squad) return
          const s = m.inner
          // Direct orders such as Retreat can bypass match.command.
          if (!s || s.result || m.stage !== 'inner' || squad.order !== target) {
            squad = null
            return
          }
          if (!squad.soldiers) {
            if (!live || next < 0 || !useful(s, target)) {
              squad = null
              return
            }
            // Retreat and Focus Target may have redirected the survivors
            // since the wing fell. Never restart a cancelled flank.
            for (const u of s.units) {
              if (u.side === 'attacker' && u.soldiers && u.order !== 'auto') {
                squad = null
                return
              }
            }
            const fresh = replacement(s, next)
            next = s.units.length
            if (fresh && orderUnit(s, fresh.id, target)) {
              squad = fresh
              next = -1
            } else if (!s.reserve) squad = null
            return
          }
          if (next >= 0) next = s.units.length
          if (live && useful(s, target) && (target !== 'barracks' || canCutOffRelief(s, squad, m.hero))) {
            // Keep the same half-army limit after losses on the main route.
            const main = troopsInside(s, 'attacker') - squad.soldiers
            if (main >= squad.soldiers) return
            // Finish a capture already under way unless the main force is gone.
            const zone = zoneState(s, target)
            if (main > 0 && zone.progress > 0 && !zone.contested && inPolygon(zone.area, squad.x, squad.z)) return
          }
          orderUnit(s, squad.id, 'auto')
          squad = null
        },
      }
    })
    return () => {
      live = false
      leave()
    }
  },
}

export default plugin
