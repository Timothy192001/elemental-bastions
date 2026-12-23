// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/motion-hooks.test.ts
import assert from 'node:assert/strict'
import { MOVE_FEEL, MarkWatch, SAME_FEEL, cueNames, cueOf, ownCue, feelK } from './motion-hooks.ts'
import { ROLES, isRole } from './motion-roles.ts'
import type { ClipMark, MotionClip } from './motion-types.ts'

// ---- 1. cue names, however an animator writes them
{
  const is = (name: string, kind: string | null, spot?: string, size?: number): void => {
    const c = cueOf(name)
    assert.equal(c?.kind ?? null, kind, name)
    if (spot) assert.equal(c!.spot, spot, name)
    if (size) assert.equal(c!.size, size, name)
  }
  is('dust', 'dust', 'feet', 0.6)
  is('Big_Dust_Foot.L', 'dust', 'feet', 1)
  is('small dust', 'dust', 'feet', 0.35)
  is('flame_hand_r', 'flame', 'handR')
  is('flameHandL', 'flame', 'handL')
  is('fx.splash', 'splash', 'hands')
  is('spark right hand', 'spark', 'handR')
  is('camera_shake', 'shake')
  is('cameraShake', 'shake')
  is('hit-stop', 'stop')
  is('foot_plant', 'step', 'feet')
  is('gust', 'gust')
  is('frost', 'ice')
  is('column', 'column', 'feet')
  // a move's own marks are its timing, never a cue as well
  for (const own of ['wedge', 'split', 'stomp', 'wall', 'release', 'slab', 'launch', 'gloves', 'uppercut', 'hammer', 'off', 'block', 'impact', 'push', 'spikes', 'wave2', 'ride', 'land',
    'slip', 'recover', 'gather', 'jet', 'waterWall', 'freeze', 'right', 'left', 'sphere', 'rush', 'shell', 'crack', 'burst', 'strike', 'rise', 'throw']) is(own, null)
  assert.equal(cueOf('dust'), cueOf('dust'), 'read once')
  assert.equal(cueNames().length, 15)
  for (const n of cueNames()) assert.ok(cueOf(n), n)
}

// ---- 2. marks are set off once each, on their frame, whatever the frame rate; loops go round
{
  const clip = (duration: number, fx: ClipMark[]): MotionClip =>
    ({ role: null, clip: { duration } as MotionClip['clip'], from: 'pack', feet: {} as MotionClip['feet'], fx, hit: null, cancel: null, combo: null, stamina: null, cooldown: null, strike: 0.2 })
  const run = (c: MotionClip, seconds: number, fps: number, loop: boolean, from = 0): string[] => {
    const w = new MarkWatch()
    const got: string[] = []
    for (let i = 0; i <= Math.round(seconds * fps); i++) {
      const t = from + i / fps
      w.step(c, loop ? t % c.clip.duration : Math.min(t, c.clip.duration), (m) => got.push(m.name))
    }
    return got
  }
  const c = clip(1, [{ t: 0, name: 'a' }, { t: 0.4, name: 'b' }, { t: 0.4, name: 'c' }, { t: 1, name: 'd' }])
  for (const fps of [15, 30, 60, 144]) assert.deepEqual(run(c, 1.5, fps, false), ['a', 'b', 'c', 'd'], `${fps} fps`)
  const step = clip(0.8, [{ t: 0.1, name: 'l' }, { t: 0.5, name: 'r' }])
  for (const fps of [15, 30, 60, 144]) assert.deepEqual(run(step, 2.3, fps, true), ['l', 'r', 'l', 'r', 'l', 'r'], `${fps} fps`)
  // cut into further on: what lies behind stays silent
  assert.deepEqual(run(c, 0.7, 60, false, 0.6), ['d'])
  // the same clip again from the start
  const w = new MarkWatch()
  const got: string[] = []
  const each = (m: ClipMark): void => void got.push(m.name)
  for (const t of [0, 0.2, 0.45, 0, 0.45]) w.step(c, t, each)
  assert.deepEqual(got, ['a', 'b', 'c', 'a', 'b', 'c'])
  w.step(null, 0, each)
  w.step(step, 0.12, each)
  assert.equal(got.length, 7)
}

// ---- 3. feel: every move of the three bending groups has its numbers; an export's own are measured against them
{
  for (const r of ROLES) {
    if (!['earth', 'water', 'fire'].includes(r.group) || /surf$|lean|dismount|emote/.test(r.id)) continue
    const f = MOVE_FEEL[r.id]!
    assert.ok(f, `${r.id} has its numbers`)
    assert.ok(f.stamina >= 0 && f.stamina <= 45 && f.cooldown > 0 && f.shake >= 0 && f.shake <= 1 && f.stop >= 0 && f.stop <= 0.15, r.id)
  }
  for (const id of Object.keys(MOVE_FEEL)) assert.ok(isRole(id), id)
  const none = { role: 'fire.ball' as const, stamina: null, cooldown: null }
  assert.equal(feelK(none), SAME_FEEL)
  assert.equal(feelK(null), SAME_FEEL)
  const k = feelK({ ...none, stamina: 28, shake: 0.2, hitStop: 5 })
  assert.deepEqual([k.cost, k.cooldown, k.shake, k.stop], [2, 1, 0.5, 2.5], 'bounded')
  assert.equal(feelK({ ...none, shake: 0 }).shake, 0, 'none at all is allowed')
  assert.equal(feelK({ ...none, role: null, shake: 1 }), SAME_FEEL)
}

// a borrowed kick shows its fighter's own element, never the one it was drawn for
assert.equal(ownCue('flame', 'fire'), 'flame')
assert.equal(ownCue('flame', 'earth'), 'grit')
assert.equal(ownCue('flame', 'water'), 'splash')
assert.equal(ownCue('gust', 'water'), 'splash')
assert.equal(ownCue('gust', 'earth'), 'grit')
assert.equal(ownCue('splash', 'air'), 'gust')
for (const el of ['earth', 'water', 'fire', 'air'] as const) for (const k of ['dust', 'swish', 'step', 'shake'] as const) assert.equal(ownCue(k, el), k)

console.log('motion hooks: ok')
