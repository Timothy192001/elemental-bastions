import assert from 'node:assert/strict'
import { BOT_MIX, CLASSES, CLASS_ORDER, DEFAULT_CLASS, applyClass, auraDamage, normalizeClass, pickBotClass, swordDps } from './classes.ts'
import { ELEMENTS, ORDER, STAT } from './elements.ts'

// every class against every element: a real trade-off, never strictly better
for (const el of ORDER) {
  const e = ELEMENTS[el]
  const base = { hp: e.playerHp, speed: e.playerSpeed, damage: e.playerDamage, period: e.attackPeriod, reach: STAT.attackReach }
  const sam = applyClass(base, 'samurai')
  assert.deepEqual(sam, { ...base, hp: Math.round(base.hp) }, 'Samurai is the element unchanged')
  for (const id of CLASS_ORDER) {
    const c = applyClass(base, id)
    const dps = swordDps(c) / swordDps(base)
    assert.ok(dps > 0.85 && dps < 1.15, `${el} ${id} sword dps ${dps.toFixed(2)}`)
    // toughness times damage: within a band, so no class wins every fight
    const power = (c.hp / base.hp) * dps
    assert.ok(power > 0.7 && power < 1.4, `${el} ${id} power ${power.toFixed(2)}`)
    assert.ok(c.reach > 1.8 && c.reach < 3, `${el} ${id} reach`)
    if (id !== 'samurai') {
      const better = c.hp >= base.hp && c.speed >= base.speed && dps >= 1
      assert.ok(!better, `${id} has a weakness`)
    }
  }
}
// the heavy is tougher and slower, the scout faster and frailer
assert.ok(CLASSES.vanguard.hp > 1 && CLASSES.vanguard.speed < 1 && CLASSES.vanguard.knockTaken < 1)
assert.ok(CLASSES.shinobi.hp < 1 && CLASSES.shinobi.speed > 1 && CLASSES.shinobi.dodgeCd < 1)
// the officer pays for its aura with a little less damage of its own
assert.ok(CLASSES.taisho.damage < 1 && CLASSES.taisho.aura && CLASSES.taisho.summonCost < 1)
for (const id of CLASS_ORDER) assert.equal(CLASSES[id].id, id)

// bot mix adds up and every class turns up
assert.ok(Math.abs(Object.values(BOT_MIX).reduce((a, b) => a + b, 0) - 1) < 1e-9)
const seen = new Map<string, number>()
for (let i = 0; i < 1000; i++) {
  const c = pickBotClass(i / 1000)
  seen.set(c, (seen.get(c) ?? 0) + 1)
}
for (const id of CLASS_ORDER) assert.ok(Math.abs((seen.get(id) ?? 0) / 1000 - BOT_MIX[id]) < 0.01, id)

// saved setups
assert.equal(normalizeClass('shinobi'), 'shinobi')
assert.equal(normalizeClass('rifleman'), DEFAULT_CLASS)
assert.equal(normalizeClass(undefined), DEFAULT_CLASS)

// officer aura: inside the radius only, and it does not stack
assert.equal(auraDamage([]), 1)
assert.equal(auraDamage([25]), 1)
assert.equal(auraDamage([4]), CLASSES.taisho.aura!.damage)
assert.equal(auraDamage([4, 6, 2]), CLASSES.taisho.aura!.damage)

console.log('class tests passed')
