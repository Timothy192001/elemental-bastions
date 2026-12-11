import assert from 'node:assert/strict'
import { SQUAD_BANNER, bannerKind, holdBanner, poleFor, streamBack } from './squad-banners.ts'

// officers always carry one; plain soldiers only while they lead
assert.equal(bannerKind('taisho', 0, 10), 'officer')
assert.equal(bannerKind('samurai', 0, 10), null)
assert.equal(bannerKind('samurai', 12, 10), 'leader')

// a leader of a big enough squad takes it, and keeps it for `hold` seconds
assert.equal(holdBanner(0, SQUAD_BANNER.minSquad, 0, 5), 5 + SQUAD_BANNER.hold)
assert.equal(holdBanner(0, SQUAD_BANNER.minSquad - 1, 0, 5), 0, 'too small a squad')
assert.equal(holdBanner(2, 6, 3, 5), 3, 'not the leader: unchanged')
const until = holdBanner(0, 5, 0, 1)
assert.equal(bannerKind('vanguard', until, 1 + SQUAD_BANNER.hold - 0.1), 'leader')
assert.equal(bannerKind('vanguard', until, 1 + SQUAD_BANNER.hold + 0.1), null)

// the flag streams back with speed, capped, never forwards
assert.equal(streamBack(0), 0)
assert.equal(streamBack(-3), 0)
assert.ok(streamBack(4) > streamBack(2))
assert.equal(streamBack(100), SQUAD_BANNER.streamMax)

// officers stand taller, both well over a soldier's head
assert.ok(poleFor('officer') > poleFor('leader'))
assert.ok(poleFor('leader') > 2.4)

console.log('squad-banners tests passed')
