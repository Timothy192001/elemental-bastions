import { expect, it } from 'vitest'
import { isArenaResult, toDoors, type Fight } from '../src/features/arena-rematch-flow/rules.ts'

const arena = (mode: string, state = 'over'): Fight => ({ state, what: { kind: 'arena', config: { mode } } })

it('offers the two ways on after 1v1, 2v2 and 3v3', () => {
  for (const size of ['1v1', '2v2', '3v3']) expect(isArenaResult('duel', 'ended', arena(size))).toBe(true)
})

it('offers nothing anywhere else', () => {
  expect(isArenaResult('duel', 'ended', null)).toBe(false) // a duel from the main menu
  expect(isArenaResult('duel', 'ended', arena('training'))).toBe(false)
  expect(isArenaResult('duel', 'ended', { state: 'over', what: { kind: 'siege' } })).toBe(false)
  expect(isArenaResult('siege', 'ended', arena('1v1'))).toBe(false)
  for (const phase of ['menu', 'intro', 'play', 'ending']) expect(isArenaResult('duel', phase, arena('2v2'))).toBe(false)
  // Restart: 'ended' for a moment, with the next match queued
  expect(isArenaResult('duel', 'ended', arena('1v1', 'queued'))).toBe(false)
})

it('waits for the city, and gives up when the player goes elsewhere', () => {
  expect(toDoors('menu', 'city', false)).toBe('wait')
  expect(toDoors('menu', 'city', true)).toBe('open')
  expect(toDoors('menu', 'menu', true)).toBe('drop')
  expect(toDoors('menu', 'base', true)).toBe('drop')
  expect(toDoors('intro', 'duel', true)).toBe('drop')
})
