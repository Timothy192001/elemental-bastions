import { describe, expect, it } from 'vitest'
import {
  AbilityState,
  CLASS_DEFS,
  CLASS_TUNING,
  botPickClass,
  type ClassId,
} from './classes'

const classIds: ClassId[] = ['trooper', 'heavy', 'scout', 'medic', 'engineer']

describe('class definitions', () => {
  it('gives each class a distinct strength', () => {
    expect(CLASS_DEFS.heavy.maxHp).toBeGreaterThan(
      CLASS_DEFS.trooper.maxHp,
    )
    expect(CLASS_DEFS.scout.moveSpeed).toBeGreaterThan(
      CLASS_DEFS.medic.moveSpeed,
    )
    expect(CLASS_DEFS.trooper.damage).toBeGreaterThan(
      CLASS_DEFS.heavy.damage,
    )

    const abilityIds = classIds.map((id) => CLASS_DEFS[id].ability.id)
    expect(new Set(abilityIds).size).toBe(classIds.length)
    expect(CLASS_DEFS.medic.ability.id).toBe('mend')
    expect(CLASS_DEFS.engineer.ability.id).toBe('barricade')
  })
})

describe('AbilityState', () => {
  it('tracks cooldown, active timing, and the ready fraction', () => {
    const state = new AbilityState('trooper')
    const cooldown = CLASS_TUNING.trooper.ability.cooldown
    const duration = CLASS_TUNING.trooper.ability.duration

    expect(state.cooldownLeft(10)).toBe(0)
    expect(state.fraction(10)).toBe(1)
    expect(state.tryUse(10)).toBe(true)
    expect(state.tryUse(10)).toBe(false)
    expect(state.isActive(10)).toBe(true)
    expect(state.isActive(10 + duration - 0.01)).toBe(true)
    expect(state.isActive(10 + duration)).toBe(false)
    expect(state.cooldownLeft(10 + cooldown / 2)).toBeCloseTo(cooldown / 2)
    expect(state.fraction(10 + cooldown / 2)).toBeCloseTo(0.5)
    expect(state.cooldownLeft(10 + cooldown)).toBe(0)
    expect(state.fraction(10 + cooldown)).toBe(1)
    expect(state.tryUse(10 + cooldown)).toBe(true)
  })
})

describe('botPickClass', () => {
  it('keeps a growing team mixed', () => {
    const counts: Record<ClassId, number> = {
      trooper: 0,
      heavy: 0,
      scout: 0,
      medic: 0,
      engineer: 0,
    }

    for (let index = 0; index < classIds.length; index += 1) {
      const picked = botPickClass(counts, index)
      counts[picked] += 1
    }

    expect(Object.values(counts)).toEqual([1, 1, 1, 1, 1])
  })

  it('is deterministic for the same team and seed', () => {
    const counts: Record<ClassId, number> = {
      trooper: 2,
      heavy: 1,
      scout: 1,
      medic: 3,
      engineer: 1,
    }

    expect(botPickClass(counts, 12345)).toBe(botPickClass(counts, 12345))
  })
})
