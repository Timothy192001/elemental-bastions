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
function enlist(group: Escort[], unit: InnerUnit): void {
  const escort: Escort = {
    unit,
    goal: unit.order,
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
      const command = m.command
      m.command = request => {
        const result = command.call(m, request)
        const s = m.inner
        if (current !== group || !result.ok || request.command !== 'follow-hero') return result
        if (m.stage !== 'inner' || !s || s.result || !m.hero?.up) return result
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
