import assert from 'node:assert/strict'
import { RIPPLES, addRipple, inWater, makeRipples, makeWade, rippleAmp, rippleFront, stepWade } from './ripples.ts'

// the pool replaces the oldest ring
{
  const list = makeRipples()
  assert.equal(list.length, RIPPLES.max)
  for (let i = 0; i < RIPPLES.max; i++) addRipple(list, i, 0, i, 1)
  addRipple(list, 99, 0, 100, 1)
  assert.ok(list.some((r) => r.x === 99))
  assert.ok(!list.some((r) => r.x === 0), 'the oldest ring went first')
  assert.ok(list.some((r) => r.x === 1))
}

// a ring travels outward and fades to nothing
{
  assert.ok(rippleFront(1) > rippleFront(0.5))
  assert.ok(Math.abs(rippleFront(1) - rippleFront(0) - RIPPLES.speed) < 1e-9)
  assert.equal(rippleAmp(-0.1, 1), 0)
  assert.equal(rippleAmp(RIPPLES.life + 0.01, 1), 0)
  assert.ok(rippleAmp(0.1, 1) > rippleAmp(1.5, 1))
  assert.ok(rippleAmp(0, 2) > rippleAmp(0, 1))
}

// open water: inside the lagoon, not on a pad
{
  const lagoon = { x: 0, z: 0, r: 50 }
  const pads = [{ x: 10, z: 0, r: 13 }]
  assert.equal(inWater(-20, 0, lagoon, pads), true)
  assert.equal(inWater(12, 0, lagoon, pads), false)
  assert.equal(inWater(0, 49.9, lagoon, pads), false)
  assert.equal(inWater(80, 0, lagoon, pads), false)
}

// wading: rings at a steady pace while moving, none standing still, dry or on a teleport
{
  const w = makeWade()
  let rings = 0
  for (let i = 0; i <= 100; i++) {
    const t = i * 0.05
    if (stepWade(w, t * 3, 0, t, true) > 0) rings++
  }
  const expect = 5 / RIPPLES.stepEvery
  assert.ok(rings >= Math.floor(expect) - 1 && rings <= Math.ceil(expect) + 1, `walking rings ${rings}`)

  const still = makeWade()
  let n = 0
  for (let i = 0; i <= 100; i++) n += stepWade(still, 4, 4, i * 0.05, true) > 0 ? 1 : 0
  assert.equal(n, 0, 'no rings standing still')

  const dry = makeWade()
  n = 0
  for (let i = 0; i <= 100; i++) n += stepWade(dry, i * 0.15, 0, i * 0.05, false) > 0 ? 1 : 0
  assert.equal(n, 0, 'no rings on dry ground')

  const jump = makeWade()
  stepWade(jump, 0, 0, 0, true)
  assert.equal(stepWade(jump, 40, 0, 1, true), 0, 'a respawn is not a stride')
}

console.log('ripple tests ok')
