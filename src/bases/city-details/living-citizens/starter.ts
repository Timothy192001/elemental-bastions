// The citizens' places in a starter base, read off its blueprint (pure). Any other district brings its own list.
import type { BaseLayout } from '../../layout/index.ts'
import type { CitizenWaypoint } from './types.ts'

export function starterCitizenWaypoints(layout: BaseLayout): CitizenWaypoint[] {
  const street = (id: string): { side: number; z: number } => {
    const p = layout.paths.find((q) => q.id === `street-${id}`)
    if (!p) throw new Error(`no street to ${id}`)
    return { side: Math.sign(p.end.x), z: p.end.z }
  }
  const market = street('marketplace'), forge = street('workshop'), yard = street('training-ground'), arena = street('arena')
  const out: CitizenWaypoint[] = [
    { id: 'cross-front', x: 0, z: market.z, activity: 'pass' },
    { id: 'cross-back', x: 0, z: yard.z, activity: 'pass', links: ['cross-front'] },
    { id: 'market-way', x: market.side * 18, z: market.z, activity: 'pass', links: ['cross-front'] },
    { id: 'forge-way', x: forge.side * 17.5, z: forge.z, activity: 'pass', links: ['cross-front'] },
    { id: 'yard-way', x: yard.side * 17, z: yard.z, activity: 'pass', links: ['cross-back'] },
    // People about the plaza, the market and the streets.
    { id: 'plaza-talk-a', x: -5.6, z: -0.6, yaw: 0, activity: 'converse', links: ['cross-front'] },
    { id: 'plaza-talk-b', x: -5.3, z: 0.9, yaw: Math.PI, activity: 'converse', links: ['cross-front'] },
    { id: 'plaza-view', x: 5.2, z: 0.4, yaw: -1.2, activity: 'idle', links: ['cross-front'] },
    { id: 'market-talk-a', x: market.side * 20.5, z: market.z - 4.2, activity: 'converse', links: ['market-way'] },
    { id: 'market-talk-b', x: market.side * 22, z: market.z - 4.4, activity: 'converse', links: ['market-way'] },
    { id: 'forge-watch', x: forge.side * 17.4, z: forge.z + 3, yaw: Math.atan2(forge.side * 3, 1.6), activity: 'idle', links: ['forge-way'] },
    { id: 'yard-watch', x: yard.side * 17.4, z: yard.z - 3.4, yaw: yard.side * 1.35, activity: 'idle', links: ['yard-way'] },
    { id: 'arena-board', x: arena.side * 15.4, z: arena.z + 1.1, yaw: arena.side * 1.4, activity: 'idle', links: ['cross-back'] },
    { id: 'citadel-view', x: 3.6, z: -22.4, yaw: Math.PI, activity: 'idle', links: ['cross-back'] },
  ]
  for (const n of layout.npcs) {
    if (n.role === 'merchant') {
      // A step nearer the counter than the blueprint has them; the counter is the market's own.
      out.push({ id: n.id, x: n.x - market.side * 0.55, z: n.z, yaw: n.yaw, role: 'merchant', activity: 'work', prop: false })
      out.push({ id: `${n.id}-front`, x: market.side * 26.6, z: n.z + 0.6, yaw: (market.side * Math.PI) / 2, activity: 'idle', links: ['market-way'] })
    } else if (n.role === 'smith') out.push({ id: n.id, x: n.x, z: n.z, yaw: n.yaw, role: 'smith', activity: 'work' })
    else if (n.role === 'citadel-guard') out.push({ id: n.id, x: n.x, z: n.z, yaw: n.yaw, role: 'guard', activity: 'idle' })
  }
  for (let i = 0; i < 4; i++) {
    out.push({ id: `drill-${i + 1}`, x: yard.side * (20.4 + (i % 2) * 2.6), z: yard.z - 5.4 + (i >> 1) * 2.6, yaw: yard.side * (Math.PI / 2), role: 'recruit', activity: 'work' })
  }
  // The gate's two sentries change posts by way of the inner side.
  const beat: [string, number, number, number][] = [['gate-left', -5, 33, 0], ['gate-left-in', -4.4, 28, Math.PI], ['gate-right', 5, 33, 0], ['gate-right-in', 4.4, 28, Math.PI]]
  beat.forEach(([id, x, z, yaw], i) => out.push({ id, x, z, yaw, role: 'guard', patrol: 'gate', activity: 'idle', links: [beat[(i + 1) % 4][0]] }))
  return out
}
