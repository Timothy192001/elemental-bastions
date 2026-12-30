import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import { turned } from '../../bases/integration/stage3/ground.ts'
import { inPolygon } from '../../bases/layout/geometry.ts'
import type { InnerOrder, InnerUnit } from '../../bases/siege/inner/index.ts'
import type { FeaturePlugin } from '../types.ts'

interface Escort {
  unit: InnerUnit
  goal: InnerOrder
  release: (order: InnerOrder) => void
}

// Retreat and Focus Target write directly to a unit. Even an order for
// the very same place must end the escort, so observe the next write.
function enlist(group: Escort[], unit: InnerUnit, goal = unit.order): void {
  const escort: Escort = {
    unit,
    goal,
    release(order) {
      Object.defineProperty(unit, 'order', { configurable: true, enumerable: true, writable: true, value: order })
      const i = group.indexOf(escort)
      group[i] = group[group.length - 1]
      group.pop()
    },
  }
  group.push(escort)
  Object.defineProperty(unit, 'order', {
    configurable: true, enumerable: true, get: () => escort.goal, set: escort.release,
  })
}

function disband(group: Escort[]): void {
  while (group.length) {
    const e = group[group.length - 1]
    e.release(e.goal)
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-rally-escort',
  label: 'Rallied squads follow through the streets',
  mount() {
    let current: Escort[] | null = null
    const clear = () => {
      if (current) disband(current)
      current = null
    }
    const leave = joinSieges(m => {
      clear()
      if (m.o.player !== 'attacker') return null
      const group: Escort[] = []
      current = group
      // The street simulation appends both armies' reinforcements. Only
      // an army-wide Rally admits new squads to the current escort.
      let next = -1
      const reinforce = () => {
        const s = m.inner
        if (next < 0 || !group.length || !s || s.result || m.stage !== 'inner') return
        while (next < s.units.length) {
          const u = s.units[next++]
          if (u.side === 'attacker' && u.soldiers > 0 && u.order === 'auto') {
            enlist(group, u, group[0].goal)
          }
        }
      }
      const command = m.command
      m.command = request => {
        // A player can send a new squad straight back to the advance.
        // Enlist it first so even a write of its default order releases it.
        if (request.squads) reinforce()
        const result = command.call(m, request)
        const s = m.inner
        if (current !== group || !result.ok) return result
        if (!group.length || !request.squads) next = -1
        if (request.command !== 'follow-hero') return result
        if (m.stage !== 'inner' || !s || s.result || !m.hero?.up) return result
        if (!request.squads) next = s.units.length
        for (const u of s.units) {
          if (u.side === 'attacker' && u.soldiers > 0 && result.squads.includes(u.id)) enlist(group, u)
        }
        return result
      }
      return {
        figures: [],
        step(dt) {
          if (!group.length || !(dt > 0)) return
          const s = m.inner
          if (!s || s.result || m.stage !== 'inner') return disband(group)
          if (next >= 0 && next < s.units.length) reinforce()
          const hero = m.hero
          if (!hero?.up) return
          // Hold the last destination between districts. Crossing the
          // halfway point on a street shouldn't turn the army around.
          const x = turned(hero.x), z = turned(hero.z)
          for (let i = 0; i < s.zones.length; i++) {
            const zone = s.zones[i]
            if (!zone.open || !inPolygon(zone.area, x, z)) continue
            for (let j = group.length - 1; j >= 0; j--) {
              const e = group[j]
              if (e.unit.soldiers > 0) e.goal = zone.id
              else e.release(e.goal)
            }
            break
          }
        },
      }
    })
    return () => {
      leave()
      clear()
    }
  },
}

export default plugin
