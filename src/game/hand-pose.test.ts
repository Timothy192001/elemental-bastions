import assert from 'node:assert/strict'
import { FINGERS, SHAPES, blendCurls, copyCurls, pickHandShapes, type HandContext } from './hand-pose.ts'

const base: HandContext = {
  alive: true,
  swordDrawn: false,
  kata: '',
  charging: false,
  grounded: true,
  flying: '',
  speed: 0,
  blocking: false,
}
const pick = (c: Partial<HandContext>) => pickHandShapes({ ...base, ...c })

// The sword hand grips whenever the katana is out; the free hand never grips (there is no sword in it).
for (const c of [{ swordDrawn: true }, { swordDrawn: true, blocking: true }, { swordDrawn: true, speed: 7 }]) {
  const h = pick(c)
  assert.equal(h.right, 'grip', 'right hand grips the drawn katana')
  assert.notEqual(h.left, 'grip', 'left hand has nothing to grip')
}

// Punches and kicks are thrown with fists; palm strikes and plain casts with open hands.
for (const k of ['Kata_Punch', 'Kata_StompPunch', 'Kata_FrontKick', 'Kata_SpinKick', 'Kata_FlyKick']) {
  assert.deepEqual(pick({ kata: k }), { left: 'fist', right: 'fist' }, `${k}: fists`)
}
assert.deepEqual(pick({ kata: 'Kata_Palm' }), { left: 'palm', right: 'palm' }, 'palm strike: open hands')
// A kata wins over a drawn sword (bending is bare-handed).
assert.equal(pick({ kata: 'Kata_Punch', swordDrawn: true }).right, 'fist', 'kata beats the sword')

// Gathering a bend: open hands, on the ground and in the air.
assert.deepEqual(pick({ charging: true }), { left: 'palm', right: 'palm' }, 'charging on the ground')
assert.deepEqual(pick({ charging: true, grounded: false }), { left: 'palm', right: 'palm' }, 'charging in the air')

// Flight: open hands, except the slab surfer who balances with loose hands.
for (const f of ['jet', 'glide', 'spout'] as const) assert.equal(pick({ flying: f, grounded: false }).right, 'palm', `${f}: palm`)
assert.equal(pick({ flying: 'surf', grounded: false }).right, 'loose', 'surf: loose hands')

// Standing kamae: fists up. Walking: relaxed. Sprinting: loose. Dead: relaxed.
assert.deepEqual(pick({}), { left: 'fist', right: 'fist' }, 'kamae fists')
assert.deepEqual(pick({ speed: 3 }), { left: 'relaxed', right: 'relaxed' }, 'walking relaxed')
assert.deepEqual(pick({ speed: 7 }), { left: 'loose', right: 'loose' }, 'sprinting loose')
assert.deepEqual(pick({ alive: false, swordDrawn: true, kata: 'Kata_Punch' }), { left: 'relaxed', right: 'relaxed' }, 'dead hands go slack')

// Shapes make sense: a fist is curled further than a relaxed hand at every joint, an open palm is
// nearly flat, and outer fingers of a relaxed hand curl at least as much as inner ones (cascade).
for (const f of FINGERS) {
  const r = SHAPES.relaxed.fingers[f]
  const x = SHAPES.fist.fingers[f]
  const p = SHAPES.palm.fingers[f]
  assert.ok(x.c1 > r.c1 && x.c2 > r.c2 && x.c3 > r.c3, `${f}: fist curls more than relaxed`)
  assert.ok(Math.abs(p.c1) < 0.15 && Math.abs(p.c2) < 0.15 && Math.abs(p.c3) < 0.15, `${f}: palm is flat`)
  // joints never bend backwards past ~10 degrees or curl past ~110 degrees
  for (const s of Object.values(SHAPES)) {
    for (const c of [s.fingers[f].c1, s.fingers[f].c2, s.fingers[f].c3]) assert.ok(c > -0.2 && c < 1.95, `${f}: joint in range`)
  }
}
for (let i = 1; i < FINGERS.length; i++) {
  assert.ok(SHAPES.relaxed.fingers[FINGERS[i]].c1 >= SHAPES.relaxed.fingers[FINGERS[i - 1]].c1, 'relaxed cascade')
}

// Blending: moves toward the target, reaches it at k = 1, and copies do not share state.
{
  const cur = copyCurls(SHAPES.relaxed)
  blendCurls(cur, SHAPES.fist, 0.5)
  const mid = (SHAPES.relaxed.fingers.index.c2 + SHAPES.fist.fingers.index.c2) / 2
  assert.ok(Math.abs(cur.fingers.index.c2 - mid) < 1e-9, 'half way')
  blendCurls(cur, SHAPES.fist, 1)
  assert.deepEqual(cur, SHAPES.fist, 'reaches the target')
  cur.fingers.index.c1 = 9
  assert.notEqual(SHAPES.fist.fingers.index.c1, 9, 'copy does not alias the table')
}

assert.deepEqual(pick({ blocking: true }), { left: 'fist', right: 'fist' }, 'bare-handed guard: fists up')
console.log('hand-pose tests passed')
