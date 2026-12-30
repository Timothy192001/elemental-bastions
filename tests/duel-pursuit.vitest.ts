// The opponent of a duel sees the player across the whole ring; every other mode, and a team fight, keeps its own sight.
import { afterEach, expect, it } from 'vitest'
import plugin, { ACROSS } from '../src/features/duel-pursuit/register.ts'
import { MINDS, lace } from '../src/features/arena-team-modes/rules.ts'
import { modesOf } from '../src/features/registry.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { BRAIN, assess, type BrainUnit } from '../src/game/brain.ts'
import { DUEL } from '../src/game/duel.ts'

const at = (mode: string): FeatureContext => ({ mode }) as FeatureContext
const frame = (mode: string): void => plugin.update!(at(mode), 1 / 60)
const change = (mode: string): void => plugin.onModeChange!(at(mode), mode)
const sight = (): number[] => [BRAIN.engageRange, BRAIN.leashRange]
const body = (id: number, faction: BrainUnit['faction'], z: number): BrainUnit => ({ id, faction, role: 'captain', x: 0, z, hp: 100, maxHp: 100, alive: true })
/** whom an opponent on one side of the ring goes for when the player is `d` m away */
const goesFor = (d: number, currentId = -1): number | undefined => {
  const foe = body(2, 'water', d / 2)
  return assess(foe, [body(1, 'fire', -d / 2), foe], { currentId, seed: 3 }).target?.id
}

afterEach(() => {
  change('menu')
  expect(sight(), 'the brain is as it was').toEqual([11, 13])
})

it('goes after the player from anywhere in the ring', () => {
  expect(goesFor(14, 1), 'what was wrong: at 14 m they are forgotten').toBeUndefined()
  expect(goesFor(11.5)).toBeUndefined()
  for (const mode of ['duel', 'trial']) {
    change(mode)
    for (const d of [2, 9, 14, 25, 2 * DUEL.ring, 2 * DUEL.ring + 4]) expect(goesFor(d), `${mode}, ${d} m`).toBe(1)
    change('menu')
  }
})

it('leaves every other mode alone, and Trial 2', () => {
  for (const mode of ['menu', 'city', 'visit', 'base', 'siege', 'stand', 'conquest', 'assault', 'trial2']) {
    change('duel')
    change(mode)
    frame(mode)
    expect(sight(), mode).toEqual([11, 13])
  }
})

it('is asked in every duel, and once more on the way out', () => {
  expect(modesOf(plugin)).toEqual(expect.arrayContaining(['duel', 'trial']))
})

it('leaves a team fight its own sight, in whatever order the two come and go', () => {
  const table = BRAIN as unknown as Record<string, number>
  expect(MINDS.engageRange).not.toBe(ACROSS)
  // the teams are on before this looks, as in the game
  let off = lace(table, MINDS)
  change('duel')
  frame('duel')
  expect(sight()).toEqual([46, 46])
  off()
  change('menu')
  frame('menu')
  expect(sight()).toEqual([11, 13])
  // a duel first, then a team fight without leaving the mode
  change('duel')
  off = lace(table, MINDS)
  frame('duel')
  expect(sight()).toEqual([46, 46])
  change('menu') // the news of the menu comes first, then the teams' update, then this one's
  off()
  frame('menu')
  expect(sight()).toEqual([11, 13])
})

it('changes nothing else of the brain', () => {
  const was = { ...BRAIN }
  change('duel')
  expect({ ...BRAIN }).toEqual({ ...was, engageRange: ACROSS, leashRange: ACROSS })
})

it('puts the old sight back when it is taken away', () => {
  const off = plugin.mount!(at('duel')) as () => void
  change('duel')
  off()
  expect(sight()).toEqual([11, 13])
})
