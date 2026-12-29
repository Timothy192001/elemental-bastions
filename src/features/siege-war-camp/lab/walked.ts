// Whole sieges without a picture: does anybody walk where the camp stands? Prints, for each seed, how many places in the camp
// were looked at and how many of them lay in a tent, by what stands there. MAP=1 draws the camp from above with where they went.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-war-camp/lab/walked.ts [seconds] [first seed]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { planFor } from '../register.ts'
import { reach } from '../rules.ts'

export interface Walked { looks: number; inside: Map<string, number>; places: Map<string, number> }

/** `player`: whom nobody leads; the attackers are then called back to the camp now and then, as a player may. */
export function walked(attacker: FactionId, defender: FactionId, seed: number, trophies: number, player: 'attacker' | 'defender' | null): Walked {
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const plan = planFor(m)
  const edge = m.ground.field.camp.maxZ + 3
  const out: Walked = { looks: 0, inside: new Map(), places: new Map() }
  m.begin()
  let told = 0
  for (let t = 0; t < 420 && !m.result && m.stage === 'outer'; t += 1 / 20) {
    m.step(1 / 20)
    m.events.length = 0
    if (player === 'attacker' && t > told) {
      told = t + 25
      m.command({ command: Math.floor(t / 25) % 2 ? 'regroup' : 'attack-wall' } as never)
    }
    for (const f of m.figures()) {
      if (!f.alive || f.side !== 'attacker' || f.z > edge) continue
      out.looks++
      const at = `${Math.round(f.x / 2)},${Math.round(f.z / 2)}`
      out.places.set(at, (out.places.get(at) ?? 0) + 1)
      for (const p of plan) if (p.kind !== 'fire' && reach(p, f.x, f.z) === 0) {
        const at = `${p.kind} ${Math.round(p.x)}`
        out.inside.set(at, (out.inside.get(at) ?? 0) + 1)
      }
    }
  }
  return out
}

const env = (globalThis as { process?: { argv: string[]; env: Record<string, string | undefined> } }).process
if (env?.argv[1]?.endsWith('walked.ts')) {
  const end = performance.now() + Number(env.argv[2] ?? 30) * 1000
  const from = Number(env.argv[3] ?? 1)
  const all: Walked = { looks: 0, inside: new Map(), places: new Map() }
  let n = 0
  for (; performance.now() < end; n++) {
    const w = walked(FACTION_IDS[n % 4], FACTION_IDS[(n + 1 + (Math.floor(n / 4) % 3)) % 4], from * 1000 + n * 7, [400, 900, 1500, 2300][Math.floor(n / 2) % 4], ([null, 'attacker', 'defender'] as const)[n % 3])
    all.looks += w.looks
    for (const [k, v] of w.inside) all.inside.set(k, (all.inside.get(k) ?? 0) + v)
    for (const [k, v] of w.places) all.places.set(k, (all.places.get(k) ?? 0) + v)
  }
  console.log(`${n} sieges, ${all.looks} places in the camp looked at; in a thing: ${JSON.stringify(Object.fromEntries(all.inside))}`)
  if (env.env.MAP) for (let z = -87; z <= -74; z++) console.log(String(z * 2).padStart(5), Array.from({ length: 45 }, (_, i) => { const v = all.places.get(`${i - 22},${z}`) ?? 0; return v ? (v > 999 ? '#' : v > 99 ? '+' : '.') : ' ' }).join(''))
}
