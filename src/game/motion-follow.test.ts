// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/motion-follow.test.ts
import assert from 'node:assert/strict'
import { FOLLOW, Follow, breathAt, weightAt } from './motion-follow.ts'

const DT = 1 / 60
function run(f: Follow, seconds: number, push: (t: number) => [number, number, number, number], dt = DT, each?: (t: number) => void): void {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    f.update(dt, ...push(t))
    each?.(t)
  }
}
const rest = (): [number, number, number, number] => [0, 0, 0, 0]

// a blow from the front throws the chest back, it swings past once and is still again within a second
{
  const f = new Follow()
  f.blow('front', 1)
  let back = 0
  let on = 0
  let head = 0
  run(f, 1, rest, DT, () => {
    back = Math.min(back, f.chestZ)
    on = Math.max(on, f.chestZ)
    head = Math.max(head, Math.abs(f.headTipZ))
  })
  assert.ok(Math.abs(back + FOLLOW.blow.chest) < 0.03, `the chest goes ${back.toFixed(3)} rad`)
  assert.ok(on > 0.01 && on < -back * 0.5, `and swings past by ${on.toFixed(3)}`)
  assert.ok(head > 0.03, 'the head whips behind it')
  assert.ok(Math.abs(f.chestZ) < 0.003 && f.down < 0.002, 'then it is over')
  assert.equal(f.chestX, 0)
}
// from the left it goes to the right (left is +x), a lighter blow less far; many blows never fold the body
{
  const f = new Follow()
  const g = new Follow()
  f.blow('left', 1)
  g.blow('left', 0.2)
  run(f, 0.1, rest)
  run(g, 0.1, rest)
  assert.ok(f.chestX < g.chestX && g.chestX < -0.01)
  let most = 0
  for (let i = 0; i < 40; i++) {
    f.blow('front', 1)
    run(f, 0.05, rest, DT, () => void (most = Math.max(most, Math.abs(f.chestZ))))
  }
  assert.ok(most <= FOLLOW.blow.most + FOLLOW.swing.most, `forty blows bend it ${most.toFixed(2)} rad`)
}
// the chest stays behind a start and swings on over a stop; the same at any frame rate
{
  const at = (dt: number): number[] => {
    const f = new Follow()
    const out: number[] = []
    run(f, 0.2, () => [0, 20, 0, 0.5], dt)
    out.push(f.chestZ)
    run(f, 0.2, () => [0, -20, 0, 0.5], dt)
    out.push(f.chestZ)
    return out
  }
  const [a, b] = at(1 / 60)
  assert.ok(a < -0.02 && b > 0.02, `${a.toFixed(3)} then ${b.toFixed(3)}`)
  at(1 / 30).forEach((v, i) => assert.ok(Math.abs(v - [a, b][i]) < 0.012))
}
// the shoulders come late into a turn, the knees only ever give downward, and never far
{
  const f = new Follow()
  run(f, 0.15, () => [0, 0, 6, 0])
  assert.ok(f.twist < -0.03)
  for (let i = 0; i < 10; i++) f.give(FOLLOW.give.stop)
  let low = 0
  run(f, 0.8, rest, DT, () => {
    assert.ok(f.down >= 0)
    low = Math.max(low, f.down)
  })
  assert.ok(Math.abs(low - FOLLOW.give.stop) < 0.006, `ten at once are one: ${(low * 100).toFixed(1)} cm`)
}
// work tells after a while and wears off; the breath and the weight stay within bounds, the weight rests on each leg
{
  const f = new Follow()
  run(f, 10, () => [0, 0, 0, 1])
  assert.ok(f.effort > 0.5 && f.effort < 1)
  run(f, 25, rest)
  assert.ok(f.effort < 0.05)
  let up = 0
  let held = 0
  for (let i = 0; i < 1000; i++) {
    assert.ok(Math.abs(breathAt(i / 1000)) <= 1 && Math.abs(weightAt(i / 1000)) <= 1)
    if (breathAt((i + 1) / 1000) > breathAt(i / 1000)) up++
    if (Math.abs(weightAt(i / 1000)) > 0.8) held++
  }
  assert.ok(up < 480, `in takes ${up / 10}% of a breath`)
  assert.ok(held > 550, `the weight rests on a leg ${held / 10}% of the time`)
}
console.log('motion-follow ok')
