import assert from 'node:assert/strict'
import { FLOW, canPause, countdownDone, countdownLabel, endScreen, formatTime, type MatchRecord } from './flow.ts'

// the countdown: 3, 2, 1, then the go word, then nothing; play starts at the go word
assert.equal(countdownLabel(0), '3')
assert.equal(countdownLabel(0.99), '3')
assert.equal(countdownLabel(1), '2')
assert.equal(countdownLabel(2.5), '1')
assert.equal(countdownLabel(FLOW.count + 0.1), FLOW.goWord)
assert.equal(countdownLabel(FLOW.count + FLOW.goHold + 0.01), '')
assert.equal(countdownLabel(-1), '')
assert.ok(!countdownDone(FLOW.count - 0.01))
assert.ok(countdownDone(FLOW.count))

// pausing: only in play, and not over another overlay
assert.ok(canPause('play', false))
assert.ok(!canPause('play', true))
for (const p of ['menu', 'intro', 'ending', 'ended'] as const) assert.ok(!canPause(p, false))

assert.equal(formatTime(0), '0:00')
assert.equal(formatTime(65.9), '1:05')
assert.equal(formatTime(-3), '0:00')

// end screens: each mode its own words and stats
const rec: MatchRecord = {
  mode: 'siege', win: true, seconds: 300, kills: 12, deaths: 2, damage: 2345.6, cores: 3,
  postsTaken: 4, ticketsLeft: 37, ticketsStart: 60, bastion: 'Ashmark', className: 'Vanguard',
}
const siege = endScreen(rec, 'Every rival core is dark.')
assert.equal(siege.body, 'Every rival core is dark.')
const labels = (e: ReturnType<typeof endScreen>) => e.rows.map((r) => r.label)
assert.ok(labels(siege).includes('Cores broken') && !labels(siege).includes('Tickets left'))
assert.equal(siege.rows.find((r) => r.label === 'Damage dealt')!.value, '2345')
assert.equal(siege.rows.find((r) => r.label === 'Class')!.value, 'Vanguard')
const lost = endScreen({ ...rec, win: false }, '')
assert.equal(lost.kicker, 'Core lost')
assert.ok(lost.body.includes('Ashmark'))
const conq = endScreen({ ...rec, mode: 'conquest' }, '')
assert.ok(labels(conq).includes('Posts taken') && labels(conq).includes('Tickets left') && !labels(conq).includes('Cores broken'))
assert.equal(conq.rows.find((r) => r.label === 'Tickets left')!.value, '37 / 60')
assert.ok(conq.body.includes('37 of 60'))
assert.equal(endScreen({ ...rec, mode: 'conquest', win: false }, '').kicker, 'Out of tickets')
// Fortress Siege (10.6): lines, tickets alone, the war band's dead; seven boxes at most
const as = endScreen({ ...rec, mode: 'assault', lines: 5, ticketsLeft: 169, ticketsStart: 150, bandLost: 7, why: 'throne' }, '')
assert.equal(as.title, 'The Hollow Throne is broken')
assert.equal(as.rows.find((r) => r.label === 'Lines taken')!.value, '5 / 5')
assert.equal(as.rows.find((r) => r.label === 'Tickets left')!.value, '169')
assert.equal(as.rows.find((r) => r.label === 'War band fallen')!.value, '7')
assert.ok(as.rows.length <= 7 && !labels(as).includes('Cores broken'))
assert.equal(endScreen({ ...rec, mode: 'assault', win: false, lines: 2, why: 'time' }, '').kicker, 'Out of time')
// Trial 2: the rounds and what the player's bending did
const bent = endScreen({ ...rec, mode: 'trial2', duel: { won: 2, lost: 1, foe: 'the Water captain', perfectParries: 0, perfectDodges: 0, reactions: 0, endings: 0, bestCombo: 0 }, bend: { thrown: 31, landed: 14, stopped: 6, freezes: 1, best: 'Mountain Spikes' } }, '')
assert.equal(bent.title, 'You beat the Water captain')
assert.equal(bent.rows.find((r) => r.label === 'Stopped by your walls')!.value, '6')
assert.equal(bent.rows.find((r) => r.label === 'Hardest hitter')!.value, 'Mountain Spikes')
assert.ok(!labels(bent).includes('Class') && !labels(bent).includes('Perfect parries'))
// every screen fits the same box: no more than 7 rows
for (const e of [siege, lost, conq, bent]) assert.ok(e.rows.length <= 7)

console.log('flow tests passed')
