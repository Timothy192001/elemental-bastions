// A squad sent up the wall against a squad that waits there, a dozen times: who is left.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-scaling-ladders/lab/duel.ts
import * as YUKA from 'yuka'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { WallStairs } from '../../siege-wall-stairs/siege.ts'
import { Escalade } from '../siege.ts'

type Role = 'vanguard' | 'ranged'
const men = (id: string, role: Role, count: number) => ({ id, troops: [{ role, tier: 2 as const, count }] })
for (const [who, count] of [['vanguard', 6], ['vanguard', 3], ['ranged', 6]] as [Role, number][]) {
  const sum = { got: 0, guards: 0, turrets: 0, own: 0, pushed: 0, seconds: 0 }
  const N = 12
  for (let seed = 1; seed <= N; seed++) {
    const m = new SiegeMatch({
      seed, attacker: 'flame', defender: 'stone', attackers: [men('a', 'vanguard', 6), men('b', 'vanguard', 6), men('c', 'vanguard', 6)], defenders: [men('f', who, 6), men('g', 'vanguard', 6)],
      wallLevel: 6, turretLevel: 6, player: 'attacker', trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
    })
    const e = new Escalade(m)
    const w = new WallStairs(m)
    m.begin()
    const guards = [...m.bands.values()].find((b) => b.q.side === 'defend')!
    const ours = [...m.bands.values()].find((b) => b.q.side === 'attack')!
    const step = (): void => {
      m.step(0.05)
      e.step(0.05)
      w.step(0.05)
      m.events.length = 0
      m.hero = null
    }
    for (let i = 0; i < 600; i++) {
      if (i % 20 === 0) m.send(guards.id, 'left', false)
      step()
    }
    for (const b of m.bands.values()) if (b !== guards && b.q.side === 'defend') for (const s of [...b.q.members]) m.strikeAt('attacker', s.id, 9999, 0, s.x, s.z)
    for (const s of guards.q.members.slice(count)) m.army.hit(s.id, { damage: 9999, knock: 0, fromX: 0, fromZ: 0, faction: null })
    m.command({ command: 'flank-left', squads: [ours.id] })
    ours.q.members.forEach((s, i) => Object.assign(s, { x: 33 + (i % 3), z: FACE - 9 }))
    Object.assign(ours.proxy, { x: 34, z: FACE - 9 })
    step()
    const no = e.give()
    if (no) console.log('refused', no)
    let t = 0
    for (; e.state === 'on' && t < 90; t += 0.05) step()
    sum.got += e.told.up
    sum.guards += e.told.guards
    sum.turrets += e.told.turrets
    sum.pushed += e.told.pushed
    sum.own += ours.q.members.length
    sum.seconds += t
  }
  console.log(`6 blades up against ${count} ${who}:`, Object.entries(sum).map(([k, v]) => `${k} ${(v / N).toFixed(1)}`).join(', '))
}
