// Is a defense easier with it, and is the place any better? Whole defenses without a picture: a stand-in for the player fights
// beside their guards and falls every 20 s inside the walls. Each siege is fought twice, getting up where the siege has it and
// where this has it. About half a minute a part, four parts side by side are all of them:
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-return-within/lab/balance.ts [seeds] [trophies] [part 0-3]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE, fixedCircles } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { placeWithin, type Spot } from '../rules.ts'

const DT = 1 / 20
/** m/s in a fight, damage twice a second, seconds between two falls, on the ground, and nobody can hurt them after it. */
const HERO = { speed: 5, blow: 16, every: 20, down: 4.2, guard: 1.8 }
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const seeds = Number(argv[2] ?? 2)
const trophies = Number(argv[3] ?? 800)
const part = argv[4] === undefined ? null : Number(argv[4])
const across = <T extends Spot>(p: T): T => ({ ...p, x: -p.x, z: -p.z })

function play(attacker: FactionId, defender: FactionId, seed: number, within: boolean) {
  const base = generateAiBase(trophies, seed, defender)
  const army = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'defender', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const solids = fixedCircles(m.ground).map(across)
  const hero: { x: number; z: number; yaw: number; up: boolean } = (m.hero = { x: 0, z: FACE + 9, yaw: 0, up: true })
  let [cool, life, since, t] = [0, HERO.every, 99, 0]
  const o = { falls: 0, crowd: 0, close: 0, struck: 0, alone: 0 }
  m.onHero = () => { if (since > HERO.guard && since < HERO.guard + 2 && !struck) { struck = true; o.struck++ } }
  let struck = false
  m.begin()
  for (; !m.result && t < 600; t += DT) {
    since += DT
    const foes = m.heroTargets('defender').filter((f) => !f.thing).map((f) => ({ ...f }))
    if (m.stage === 'inner' && m.inner) {
      const guards = m.inner.units.filter((u) => u.side === 'defender' && u.soldiers > 0)
      if ((life -= DT) <= 0 && hero.up) {
        hero.up = false
        life = -1e-9
      }
      if (!hero.up && life <= -HERO.down) {
        const at = within ? placeWithin(across(hero), { nav: m.inner.nav, home: m.inner.fields.citadel, foes: [...foes.map(across), m.inner.entry], squads: guards, solids }) : null
        Object.assign(hero, at ? across({ x: at.x, z: at.z }) : { x: 0, z: 14 }, { up: true })
        const away = foes.map((f) => Math.hypot(f.x - hero.x, f.z - hero.z))
        o.falls++
        if (Math.min(...away) < 5) o.close++
        if (away.filter((d) => d < 8).length >= 5) o.crowd++
        if (guards.every((g) => Math.hypot(g.x + hero.x, g.z + hero.z) > 15)) o.alone++
        life = HERO.every
        since = 0
        struck = false
      }
      if (hero.up) {
        let to: (typeof foes)[number] | null = null
        let near = 40
        for (const f of foes) {
          const d = Math.hypot(f.x - hero.x, f.z - hero.z)
          if (d < near) [near, to] = [d, f]
        }
        if (to && near > 1.8) {
          hero.x += ((to.x - hero.x) / near) * HERO.speed * DT
          hero.z += ((to.z - hero.z) / near) * HERO.speed * DT
        }
        if ((cool -= DT) <= 0 && to && near < 2.6) {
          cool = 0.5
          m.strikeAt('defender', to.id, HERO.blow, 4, hero.x, hero.z)
        }
      }
    }
    m.step(DT)
    m.events.length = 0
  }
  return { ...o, win: m.result?.winner === 'defender' }
}

for (const within of [false, true]) {
  const sum = { n: 0, won: 0, falls: 0, close: 0, crowd: 0, struck: 0, alone: 0 }
  let k = 0
  for (const attacker of FACTION_IDS) for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    if (part !== null && k++ % 4 !== part) continue
    const r = play(attacker, defender, 11 + i * 13, within)
    sum.n++
    if (r.win) sum.won++
    for (const key of ['falls', 'close', 'crowd', 'struck', 'alone'] as const) sum[key] += r[key]
  }
  console.log(within ? 'within' : 'before', JSON.stringify(sum))
}
