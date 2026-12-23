// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/motion-plans.test.ts
import { isSignature } from './bending-signature-moves.ts'
import assert from 'node:assert/strict'
import { BEND_MOVES, clipAt, defaultPlan, frameTime, markFrame, pathAt, planTime, type BendMark, type BendMoveId } from './bending-moves.ts'
import { newBend, planBook, press, stepBend } from './bending.ts'
import { anchorsOf, bookFrom, followFrom, planFrom, PLANS, type PlanClip } from './motion-plans.ts'
import { FIRE_AIR, type FireAirId } from './bending-fireair-moves.ts'
import { EXTRAS, type ExtraId, type RoleId } from './motion-roles.ts'

const clip = (role: RoleId, frames: number, fx: Record<number, string>, more: Partial<PlanClip> = {}): PlanClip => ({
  name: `Forge_${role}`, role, seconds: (frames - 1) / 30,
  fx: Object.entries(fx).map(([f, name]) => ({ t: (Number(f) - 1) / 30, name })), ...more,
})
const at = (id: BendMoveId, c: PlanClip | PlanClip[], mark: BendMark): number => markFrame(planFrom(id, Array.isArray(c) ? c : [c])!, mark)

// ---- 1. character-forge's own effect names land on the right marks, on exactly the frames they name
{
  const wall = clip('earth.wall', 49, { 14: 'stomp', 22: 'wall', 38: 'release' })
  assert.equal(at('stone-wall', wall, 'stomp'), 14)
  assert.equal(at('stone-wall', wall, 'rise'), 22)
  const split = clip('earth.splitstone', 46, { 20: 'wedge', 24: 'split' })
  assert.equal(at('splitstone', split, 'raise'), 20)
  assert.equal(at('splitstone', split, 'split'), 24)
  const slab = clip('earth.slab', 37, { 6: 'slab', 20: 'launch' })
  assert.equal(at('slab-shot', slab, 'rise'), 6)
  assert.equal(at('slab-shot', slab, 'launch'), 20)
  const block = clip('stone.block', 43, { 12: 'block', 22: 'impact', 30: 'push', 36: 'off' })
  assert.deepEqual(['raise', 'push', 'drop'].map((m) => at('earth-block', block, m as BendMark)), [12, 30, 36])
  const spikes = clip('stone.spikes', 50, { 18: 'spikes', 29: 'wave2', 40: 'off' })
  assert.deepEqual(['wave1', 'wave2'].map((m) => at('mountain-spikes', spikes, m as BendMark)), [18, 29])
  const ice = clip('ice.spikes', 46, { 6: 'gather', 16: 'right', 22: 'left', 29: 'right' })
  assert.deepEqual(['gather', 'wave1', 'wave2', 'wave3'].map((m) => at('ice-spikes', ice, m as BendMark)), [6, 16, 22, 29])
  const wallOfIce = clip('ice.wall', 49, { 8: 'gather', 18: 'waterWall', 23: 'freeze', 37: 'off' })
  assert.deepEqual(['gather', 'rise', 'freeze'].map((m) => at('ice-wall', wallOfIce, m as BendMark)), [8, 18, 23])
  const jet = clip('water.jet', 43, { 8: 'gather', 21: 'jet', 29: 'off' })
  assert.deepEqual(['gather', 'jet', 'jetoff'].map((m) => at('water-jet', jet, m as BendMark)), [8, 21, 29])
  const tide = clip('water.tide.sphere', 61, { 8: 'sphere', 27: 'rush', 40: 'off' })
  assert.deepEqual(['gather', 'surge'].map((m) => at('tidal-rush', tide, m as BendMark)), [8, 27])
  const dodge = clip('dodge.spin', 31, { 4: 'slip', 21: 'recover' })
  assert.deepEqual(['immune', 'vulnerable'].map((m) => at('dodge', dodge, m as BendMark)), [4, 21])
  const free = clip('breakfree', 54, { 1: 'shell', 6: 'crack', 16: 'crack', 26: 'burst' })
  assert.equal(at('break-free', free, 'burst'), 26)
  const gauntlets = clip('earth.gauntlets', 58, { 13: 'gloves', 25: 'uppercut', 41: 'hammer', 49: 'off' })
  assert.deepEqual(['gauntlets', 'uppercut', 'hammer', 'drop'].map((m) => at('rock-gauntlets', gauntlets, m as BendMark)), [13, 25, 41, 49])
  const ride = clip('stone.ride.mount', 73, { 11: 'ride', 63: 'land' })
  assert.deepEqual(['ride', 'down'].map((m) => at('stone-ride', ride, m as BendMark)), [11, 63])
}

// ---- 2. a clip of another length, with one nameless effect frame: that frame is the move's blow, on the usual beat
{
  const c = clip('ice.wall', 80, { 41: 'fx' })
  const p = planFrom('ice-wall', [c])!
  assert.equal(markFrame(p, 'rise'), 41)
  assert.equal(p.frames, 80)
  assert.ok(markFrame(p, 'gather') < 41 && markFrame(p, 'freeze') > 41)
  const usual = frameTime(markFrame(defaultPlan('ice-wall'), 'rise')) / defaultPlan('ice-wall').rate
  assert.ok(Math.abs(frameTime(41) / p.rate - usual) < 0.4, 'the wall comes about when it should')
  assert.ok(p.rate <= PLANS.rate[1])
}

// ---- 3. a move made of separate clips is one move: its marks in order, each on the frame its own clip names
{
  const parts = [
    clip('earth.gauntlets', 25, { 13: 'gloves' }, { cancel: [17 / 30, 24 / 30] }),
    clip('earth.gauntlets.uppercut', 24, { 12: 'impact' }, { cancel: [17 / 30, 23 / 30], stamina: 6 }),
    clip('earth.gauntlets.hook', 24, { 12: 'impact' }),
    clip('earth.gauntlets.hammer', 30, { 15: 'slam', 24: 'off' }, { cancel: [25 / 30, 29 / 30], combo: [16 / 30, 26 / 30], stamina: 14, cooldown: 3 }),
  ]
  const p = planFrom('rock-gauntlets', parts)!
  const shown = (m: BendMark): { clip: string; frame: number } => clipAt(p, markFrame(p, m))
  assert.deepEqual(shown('gauntlets'), { clip: 'Forge_earth.gauntlets', frame: 13 })
  assert.deepEqual(shown('uppercut'), { clip: 'Forge_earth.gauntlets.uppercut', frame: 12 })
  assert.deepEqual(shown('hammer'), { clip: 'Forge_earth.gauntlets.hammer', frame: 15 })
  assert.deepEqual(shown('drop'), { clip: 'Forge_earth.gauntlets.hammer', frame: 24 })
  for (let i = 1; i < p.marks.length; i++) assert.ok(p.marks[i][1] >= p.marks[i - 1][1], 'marks in order')
  assert.ok(planTime(p) < 2.4 && frameTime(p.cancel) / p.rate < 2)
  assert.equal(p.cost, 20)
  assert.equal(p.cooldown, 3)
  assert.ok(p.combo && p.combo[0] > markFrame(p, 'uppercut'))

  const ride = planFrom('stone-ride', [
    clip('stone.ride.mount', 22, { 9: 'stomp', 11: 'ride' }, { path: [[1, 0, 0, 0, 0], [22, 0.4, 0, 0.12, 0]] }),
    clip('stone.ride.surf', 31, {}),
    clip('stone.ride.dismount', 28, { 14: 'land' }, { path: [[1, 0, 0, 0, 0], [28, 0.6, 0, -0.12, 0]] }),
  ])!
  assert.equal(clipAt(ride, markFrame(ride, 'ride')).clip, 'Forge_stone.ride.mount')
  assert.equal(clipAt(ride, (markFrame(ride, 'go') + markFrame(ride, 'brake')) / 2).clip, 'Forge_stone.ride.surf')
  assert.deepEqual(clipAt(ride, markFrame(ride, 'down')), { clip: 'Forge_stone.ride.dismount', frame: 14 })
  assert.ok(markFrame(ride, 'go') < markFrame(ride, 'brake') && markFrame(ride, 'brake') < markFrame(ride, 'down'))
  assert.ok(Math.abs(ride.path!.at(-1)![1] - 1) < 0.15, `the steps add up: ${ride.path!.at(-1)![1]}`)

  const tide = planFrom('tidal-rush', [clip('water.tide.sphere', 31, { 8: 'sphere' }), clip('water.tide.surge', 34, { 10: 'rush' })])!
  assert.deepEqual(clipAt(tide, markFrame(tide, 'surge')), { clip: 'Forge_water.tide.surge', frame: 10 })
  assert.deepEqual(clipAt(tide, markFrame(tide, 'gather')), { clip: 'Forge_water.tide.sphere', frame: 8 })
}

// ---- 3b. the clips beside the 100: the kick's and the spout's own frames, and the Break-Free's leap to the side
{
  const extra = (x: 'stone.kick' | 'water.spout' | 'breakfree.dash', name: string, frames: number, fx: Record<number, string>, more: Partial<PlanClip> = {}): PlanClip => ({ ...clip('breakfree', frames, fx, more), name, role: null, extra: x })
  const { book, made } = bookFrom([
    clip('breakfree', 60, { 6: 'crack', 30: 'burst' }),
    extra('stone.kick', 'Stone_Aerial_Kick', 58, { 14: 'leap', 29: 'kick', 38: 'land' }, { stamina: 20, cooldown: 2.5 }),
    extra('water.spout', 'Water_Spout', 54, { 7: 'gather', 13: 'swirl', 26: 'spout', 37: 'off' }, { stamina: 22, cooldown: 5 }),
    extra('breakfree.dash', 'Break_Free_Dash', 47, { 1: 'shell', 6: 'crack', 16: 'crack', 26: 'burst', 28: 'evade', 35: 'land' }, { path: [[1, 0, 0, 0, 0], [47, 0, 2.2, 0, 0]] }),
  ])
  assert.deepEqual([...made].sort(), ['break-free', 'stone-kick', 'water-spout'])
  const marks = (p: { marks: readonly (readonly [BendMark, number])[] }, ...of: BendMark[]): number[] => of.map((m) => p.marks.find((k) => k[0] === m)?.[1] ?? -1)
  assert.deepEqual(marks(book['stone-kick'], 'lunge', 'kick', 'down'), [14, 29, 38])
  assert.deepEqual(marks(book['water-spout'], 'gather', 'swirl', 'spout', 'jetoff'), [7, 13, 26, 37])
  const dash = book['break-free'].dash!
  assert.deepEqual([dash.clip, dash.mirror], ['Break_Free_Dash', 'Break_Free_Dash~mirror'])
  assert.deepEqual(marks(dash, 'crack', 'burst', 'down'), [1, 26, 35])
  assert.equal(pathAt(dash, 47).left, 2.2)
  assert.equal(bookFrom([clip('breakfree', 60, { 6: 'crack', 30: 'burst' })]).book['break-free'].dash, undefined, 'no clip, no leap')
}

// ---- 4. every plan can be played by the controller: all marks fire, once each and in order, and it lets go in time
{
  const all: PlanClip[] = (Object.keys(BEND_MOVES) as BendMoveId[]).filter((id) => id !== 'seismic-slam' && !isSignature(id)).flatMap((id): PlanClip[] => {
    const role = { splitstone: 'earth.splitstone', 'stone-wall': 'earth.wall', 'slab-shot': 'earth.slab', 'rock-gauntlets': 'earth.gauntlets', 'earth-block': 'stone.block', 'mountain-spikes': 'stone.spikes', 'stone-ride': 'stone.ride.mount', dodge: 'dodge.spin', 'water-jet': 'water.jet', 'ice-wall': 'ice.wall', 'ice-spikes': 'ice.spikes', 'tidal-rush': 'water.tide.sphere', 'break-free': 'breakfree', 'stone-kick': 'stone.kick', 'water-spout': 'water.spout', 'water-wall': 'water.ring', 'water-whip': 'water.whip.1', 'frost-nova': 'ice.nova', 'ice-prison': 'ice.prison' }[id as 'dodge'] ?? FIRE_AIR[id as FireAirId].role
    const c = clip(role as RoleId, 70, { 30: 'fx' })
    return [role in EXTRAS ? { ...c, role: null, extra: role as ExtraId } : c]
  })
  const { book, made } = bookFrom(all)
  assert.equal(made.length, Object.keys(BEND_MOVES).length - 3 - 12, 'all but the slam and the twelve signatures the game poses itself, the ride and the glide, whose loops say nothing of when they end')
  for (const id of made) {
    if (id === 'break-free') continue
    const s = newBend(book)
    press(s, id, 1, 0)
    const fired: string[] = []
    let held = 0
    for (let t = 0; t < 4 && (t === 0 || s.id); t += 1 / 60) {
      const o = stepBend(s, 1 / 60, { grounded: true, stun: 0, live: true }, 0)
      for (const m of o.marks) fired.push(m.mark)
      if (s.plan && s.frame < s.plan.cancel) held = t
    }
    assert.deepEqual(fired, book[id].marks.map((m) => m[0]), `${id}: ${fired}`)
    assert.ok(held < 2, `${id} holds the fighter ${held.toFixed(2)} s`)
    for (const [m, f] of book[id].marks) assert.ok(f >= 1 && f < book[id].frames, `${id} ${m} on frame ${f}`)
  }
  assert.equal(book.dodge.mirror, 'Forge_dodge.spin~mirror')
}

// ---- 5. nothing exported: as before, by the clips' names, else each move's own first plan
{
  const { book, made } = bookFrom([], [{ name: 'Bend_E02_StoneWall_v01', seconds: 48 / 30 }])
  assert.equal(made.length, 0)
  assert.deepEqual(book, planBook([{ name: 'Bend_E02_StoneWall_v01', seconds: 48 / 30 }]))
  // a clip without a word about its frames is played by its name's own plan
  const bare = bookFrom([{ ...clip('earth.wall', 49, {}), name: 'Bend_E02_StoneWall_v03' }])
  assert.equal(markFrame(bare.book['stone-wall'], 'rise'), 22)
  assert.equal(bare.book['stone-wall'].clip, 'Bend_E02_StoneWall_v03')
}

// ---- 6. mistyped numbers cannot break the game
{
  const p = planFrom('slab-shot', [clip('earth.slab', 37, { 20: 'launch' }, { stamina: 900, cooldown: 0.01 })])!
  assert.equal(p.cost, BEND_MOVES['slab-shot'].cost * 2)
  assert.equal(p.cooldown, BEND_MOVES['slab-shot'].cooldown * 0.5)
  // effects out of order, or on the last frame, still leave a playable move
  const odd = planFrom('water-jet', [clip('water.jet', 20, { 20: 'gather', 3: 'jet' })])!
  assert.ok(markFrame(odd, 'gather') <= markFrame(odd, 'jet') && odd.cancel <= odd.frames)
  assert.deepEqual([...anchorsOf([{ t: 0.5, name: 'Water-Wall' }], { marks: ['gather', 'rise'], main: 'rise' })], [['rise', 16]])
}

// ---- 7. the follow-ups: on the exported clip where there is one, on the library's stand-in otherwise, on the same beat
{
  const boulder = clip('earth.boulder', 60, { 9: 'lift', 35: 'throw' })
  const seen: string[] = []
  const { book } = bookFrom([boulder], [], (role) => (seen.push(role), { ...clip(role as RoleId, 45, {}), name: role, fx: [{ t: 20 / 30, name: 'strike' }] }))
  const b = book['slab-shot'].next!
  assert.equal(b.clip, 'Forge_earth.boulder')
  assert.deepEqual([markFrame(b, 'rise'), markFrame(b, 'launch')], [9, 35])
  assert.ok(!seen.includes('earth.boulder') && seen.includes('water.tide.surge'))
  const off = book['ice-wall'].next!
  assert.equal(off.clip, 'water.tide.surge')
  assert.equal(markFrame(off, 'push'), 21)
  const barrage = book['ice-spikes'].next!
  assert.equal(barrage.marks.length, 6)
  for (let i = 1; i < 6; i++) assert.ok(barrage.marks[i][1] > barrage.marks[i - 1][1], 'five lines, one after the other')
  assert.deepEqual(book['water-jet'].next!.sweep, [34, -34])
  assert.equal(book.dodge.next, undefined)
}

// ---- 8. a follow-up that winds up for seconds (the bending library's Tsunami): the blow is the one its hit window means,
//         and the clip is cut into further on, its travel too
{
  const wave = clip('water.finisher', 104, { 6: 'gather', 27: 'draw', 44: 'rise', 51: 'hold', 72: 'fall', 84: 'off' }, {
    hit: [71 / 30, 79 / 30], path: [[1, 0, 0, 0, 0], [60, 0.2, 0, 0, 0], [80, 1, 0, 0, 0], [104, 1, 0, 0, 0]],
  })
  const n = followFrom('tidal-rush', wave)!
  const by = 104 - n.frames
  assert.equal(markFrame(n, 'surge'), 72 - by)
  assert.deepEqual(clipAt(n, markFrame(n, 'surge')), { clip: wave.name, frame: 72 })
  const wait = frameTime(markFrame(n, 'surge')) / n.rate
  assert.ok(by > 10 && wait > 0.8 && wait < 1.05, `${by} frames left out, the wave after ${wait.toFixed(2)} s`)
  const goes = pathAt(n, n.frames).fwd
  assert.ok(goes > 0.85 && goes < 1 && pathAt(n, 1).fwd === 0, `goes ${goes}`)
  assert.ok(n.cancel <= n.frames && n.aim <= n.frames && n.marks.every(([, f]) => f >= 1 && f <= n.frames))
  // a quick one keeps all of its clip
  const quick = followFrom('earth-block', clip('earth.pillar', 50, { 10: 'stomp', 20: 'pillar' }))!
  assert.deepEqual([quick.frames, quick.then], [50, undefined])
}

console.log('motion plans: ok')
