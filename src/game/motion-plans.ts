/**
 * From character-forge's export to the bending moves' timing (100-clip motion library). Pure, tested in
 * motion-plans.test.ts.
 *
 * bending-moves.ts knows by heart on which frames the two older kits strike. The export says it itself: every clip of
 * its animation-manifest.json names its effect frames (`{ "frame": 22, "name": "wall" }`). Here those become a
 * `BendPlan`, so the rock, the water and the blow go off on exactly the frames the animator marked. What a clip does
 * not say (when a foot is planted, until when the move still turns after the foe) is taken from the move's own plan,
 * stretched between the marks that are there. A move may be made of several clips (gauntlets on, uppercut, hammer);
 * they are joined into one plan where each lets go.
 */
import { BEND_MOVES, FPS, FREE_DASH, choosePlan, cleanClipName, defaultPlan, frameTime, markFrame, pathAt, type BendMark, type BendMoveId, type BendPart, type BendPlan, type ClipInfo } from './bending-moves.ts'
import type { PlanBook } from './bending.ts'
import { BEND_FOLLOW, withFollow } from './bending-follow.ts'
import { FIRE_AIR, type FireAirId } from './bending-fireair-moves.ts'
import { SIGNATURE_IDS, type SignatureId } from './bending-signature-moves.ts'
import type { PoseClip } from './motion-clip.ts'
import { feelK } from './motion-hooks.ts'
import { EXTRAS, type ExtraId, type RoleId } from './motion-roles.ts'
import type { ClipMark, MotionClip } from './motion-types.ts'

export const PLANS = {
  /** a new clip may play this much slower or faster than it was animated, to strike when the move should */
  rate: [0.85, 1.65],
  /** seconds the fighter is held at most, whatever the clip */
  hold: 1.95,
  /** frames a joined clip hands over after its last mark, when it does not say when it lets go */
  tail: 7,
  /** a joined clip loses at most this share of its lead-in, so that the next blow is not late */
  skip: 0.35,
  /** a follow-up's blow may come this much later than its own plan has it; past that its clip is cut into further on */
  second: 1.35,
  /** seconds the slab is ridden (surf loop), between setting off and braking */
  ride: 0.85,
  /** the export's stamina and cooldown count, but never further than this from the game's own number (a mistyped unit) */
  sane: [0.5, 2],
} as const

/** A clip as the export tells of it. Times are seconds from its start. */
export interface PlanClip {
  name: string
  role: RoleId | null
  /** it is one of the clips beside the 100 (motion-roles.ts EXTRAS) */
  extra?: ExtraId | null
  seconds: number
  fx: readonly ClipMark[]
  /** while the blow lands */
  hit?: readonly [number, number] | null
  cancel?: readonly [number, number] | null
  combo?: readonly [number, number] | null
  stamina?: number | null
  cooldown?: number | null
  shake?: number | null
  hitStop?: number | null
  /** where it carries the body (BendPlan.path, against its own frames) */
  path?: BendPlan['path']
}

/** One clip's share of a move: which marks it may carry, and the one that a nameless effect frame means. */
interface Part {
  role: RoleId | ExtraId
  marks: readonly BendMark[]
  main: BendMark
  /** plays round and round between its neighbours */
  loop?: boolean
}

/** What each move is made of: the first list whose clips are all there is taken. */
const MADE_OF: Record<Exclude<BendMoveId, FireAirId>, readonly (readonly Part[])[]> = {
  splitstone: [[{ role: 'earth.splitstone', marks: ['gather', 'raise', 'split'], main: 'split' }]],
  'stone-wall': [[{ role: 'earth.wall', marks: ['gather', 'stomp', 'rise'], main: 'rise' }]],
  'slab-shot': [[{ role: 'earth.slab', marks: ['rise', 'plant', 'launch'], main: 'launch' }]],
  'rock-gauntlets': [
    [
      { role: 'earth.gauntlets', marks: ['gather', 'gauntlets'], main: 'gauntlets' },
      { role: 'earth.gauntlets.uppercut', marks: ['plant', 'uppercut'], main: 'uppercut' },
      { role: 'earth.gauntlets.hammer', marks: ['hammer', 'drop'], main: 'hammer' },
    ],
    [{ role: 'earth.gauntlets', marks: ['gather', 'gauntlets', 'plant', 'uppercut', 'hammer', 'drop'], main: 'uppercut' }],
  ],
  'earth-block': [[{ role: 'stone.block', marks: ['gather', 'raise', 'plant', 'push', 'drop'], main: 'raise' }]],
  'mountain-spikes': [[{ role: 'stone.spikes', marks: ['gather', 'stomp', 'wave1', 'wave2'], main: 'wave1' }]],
  'stone-ride': [
    [
      { role: 'stone.ride.mount', marks: ['stomp', 'ride', 'go'], main: 'ride' },
      { role: 'stone.ride.surf', marks: [], main: 'go', loop: true },
      { role: 'stone.ride.dismount', marks: ['brake', 'down'], main: 'down' },
    ],
    [{ role: 'stone.ride.mount', marks: ['stomp', 'ride', 'go', 'brake', 'down'], main: 'ride' }],
  ],
  // (the game poses this one itself: seismic-slam-clip.ts)
  'seismic-slam': [],
  ...(Object.fromEntries(SIGNATURE_IDS.map((id) => [id, []])) as unknown as Record<SignatureId, readonly []>),
  dodge: [[{ role: 'dodge.spin', marks: ['immune', 'apex', 'vulnerable'], main: 'immune' }]],
  'stone-kick': [[{ role: 'stone.kick', marks: ['lunge', 'immune', 'vulnerable', 'kick', 'down'], main: 'kick' }]],
  'water-jet': [[{ role: 'water.jet', marks: ['gather', 'plant', 'jet', 'jetoff'], main: 'jet' }]],
  'ice-wall': [[{ role: 'ice.wall', marks: ['gather', 'plant', 'rise', 'freeze'], main: 'rise' }]],
  'ice-spikes': [[{ role: 'ice.spikes', marks: ['gather', 'wave1', 'wave2', 'wave3'], main: 'wave1' }]],
  'tidal-rush': [
    [
      { role: 'water.tide.sphere', marks: ['gather'], main: 'gather' },
      { role: 'water.tide.surge', marks: ['lunge', 'surge'], main: 'surge' },
    ],
    [{ role: 'water.tide.sphere', marks: ['gather', 'lunge', 'surge'], main: 'surge' }],
  ],
  'water-wall': [[{ role: 'water.ring', marks: ['gather', 'rise'], main: 'rise' }]],
  'water-whip': [[{ role: 'water.whip.1', marks: ['gather', 'lash'], main: 'lash' }]],
  'frost-nova': [[{ role: 'ice.nova', marks: ['gather', 'burst'], main: 'burst' }]],
  'ice-prison': [[{ role: 'ice.prison', marks: ['gather', 'swirl', 'freeze'], main: 'freeze' }]],
  'water-spout': [[{ role: 'water.spout', marks: ['gather', 'swirl', 'spout', 'jetoff'], main: 'spout' }]],
  'break-free': [[{ role: 'breakfree', marks: ['crack', 'burst'], main: 'burst' }]],
}

/** Fire and Air: one clip a move, and its marks are the ones of its own plan. (What the clip's own loop repeats, a
 *  ride or a glide, says nothing about when it ends: that stays with the plan known by heart.) */
function madeOf(id: BendMoveId): readonly (readonly Part[])[] {
  const f = FIRE_AIR[id as FireAirId]
  if (!f) return MADE_OF[id as keyof typeof MADE_OF]
  const marks = f.role === 'air.scooter' || f.role === 'air.glide' ? [] : [...new Set(defaultPlan(id).marks.map((m) => m[0]))].filter((m) => m !== 'immune' && m !== 'vulnerable')
  return [[{ role: f.role, marks, main: f.use?.main ?? 'b1' }]]
}

const BLOW = /jab|kick|slam|firearc(?!end)|fireball|firewhip|wall|push|disperse|shield|combust|^lightning|breath|blast|palm|^jet|land|gale|^cyclone|^pull|blade|vortex|return|updraft|^tornado|tunnel|catch|spiral|hurricane|hold/

/** The names an animator may give a mark. (`off` ends whatever the move holds.) */
const CALLED: Record<BendMark, RegExp> = {
  gather: /gather|charge|sphere|orb|pull|draw|overhead|windup/,
  plant: /plant|step|foot|root/,
  raise: /wedge|block|raise|rise|shield/,
  split: /split|tear|drive|burst|release|launch/,
  stomp: /stomp|stamp|kick/,
  rise: /waterwall|wall|rise|raise|erupt|slab|lift|tear|rip/,
  launch: /launch|throw|shot|shoot|fire|release|drive|push|strike|impact/,
  gauntlets: /glove|gauntlet|equip|armou?r/,
  uppercut: /uppercut|upper|strike|impact|hit/,
  hammer: /hammer|slam|smash|strike|impact|hit/,
  drop: /off|drop|shed|crumble|release|end/,
  push: /push|drive|shove|release/,
  wave1: /wave1|row1|spike|wave|fist|right|left|thrust|impact/,
  wave2: /wave2|row2|spike|wave|fist|right|left|thrust|impact/,
  wave3: /wave3|row3|spike|wave|fist|right|left|thrust|impact/,
  ride: /ride|mount|slab|rise/,
  go: /go|surf|launch|glide/,
  brake: /brake|slow/,
  down: /land|down|dismount|off|touch/,
  kick: /kick|strike|impact|hit/,
  swirl: /swirl|boil|rise|aim|^ring$/,
  lash: /whip|crack|lash|strike|impact|hit/,
  spout: /spout|column|erupt|geyser|burst|launch/,
  immune: /slip|immune|iframe|invuln|dodge|evade|start/,
  apex: /apex|mid|peak/,
  vulnerable: /recover|vulner|end|land|off/,
  jet: /jet|burst|fire|launch|release|stream|spray|shoot/,
  jetoff: /off|stop|end/,
  freeze: /freeze|frost|ice|solid|harden|prison/,
  lunge: /lunge|leap|jump|step|plant|takeoff|pivot|^raise|slip|^jet/,
  surge: /rush|surge|wave|launch|throw|release|forward|crash/,
  crack: /crack|shell|strain/,
  burst: /burst|break|free|shatter|explode/,
  b1: BLOW, b2: BLOW, b3: BLOW, b4: BLOW, b5: BLOW, b6: BLOW,
}

/**
 * Which frame of a clip each of a move's marks falls on, by the effects the clip names: in order, each effect taken by
 * the first mark still open that may be called so. An effect nobody knows by name counts for the part's main mark: the
 * one that goes off as the blow lands (`hit`, seconds), else the first of them.
 */
export function anchorsOf(fx: readonly ClipMark[], part: { marks: readonly BendMark[]; main: BendMark }, hit: readonly [number, number] | null = null): Map<BendMark, number> {
  const out = new Map<BendMark, number>()
  let from = 0
  const others: number[] = []
  const list = [...fx].sort((a, b) => a.t - b.t)
  for (const e of list) {
    // (the same thing from both hands at once is one)
    if (list.find((o) => o.name === e.name && o.t === e.t) !== e) continue
    const name = e.name.toLowerCase().replace(/[^a-z\d]/g, '')
    const frame = Math.round(e.t * FPS) + 1
    let at = -1
    for (let i = from; i < part.marks.length && at < 0; i++) if (CALLED[part.marks[i]].test(name)) at = i
    if (at >= 0) {
      out.set(part.marks[at], frame)
      from = at + 1
    } else others.push(frame)
  }
  const strange = others.find((f) => hit && f >= frameOf(hit[0]) - 2.5 && f <= frameOf(hit[1])) ?? others[0]
  if (!out.has(part.main) && strange !== undefined) {
    // it must still stand in its place among the ones that are known
    const i = part.marks.indexOf(part.main)
    const fits = [...out].every(([m, f]) => (part.marks.indexOf(m) < i ? f < strange : f > strange))
    if (i >= 0 && fits) out.set(part.main, strange)
  }
  return out
}

/** `x` read off a line through the points `from` -> `to` (both rising), on past the ends at the nearest slope. */
function along(from: readonly number[], to: readonly number[], x: number): number {
  let i = 1
  while (i < from.length - 1 && from[i] < x) i++
  const run = from[i] - from[i - 1] || 1
  return to[i - 1] + ((x - from[i - 1]) / run) * (to[i] - to[i - 1])
}

const clampTo = (x: number, [lo, hi]: readonly [number, number] | readonly number[]): number => Math.min(hi, Math.max(lo, x))

/**
 * Where a clip's own root goes, as a plan's path (every third frame), or undefined when it stays where it is. `size`:
 * how tall the body is against the one the clip was made on (longer legs take longer steps).
 */
export function pathFrom(c: PoseClip, size = 1): BendPlan['path'] {
  const r = c.root
  const row = (f: number): readonly [number, number, number, number, number] => {
    const i = f * 4
    return [f + 1, r[i + 2] * size, r[i] * size, r[i + 1] * size, (r[i + 3] * 180) / Math.PI]
  }
  const rows: (readonly [number, number, number, number, number])[] = []
  for (let f = 0; f < c.frames; f += 3) rows.push(row(f))
  if ((c.frames - 1) % 3) rows.push(row(c.frames - 1))
  const far = rows.some((k) => Math.hypot(k[1], k[2], k[3]) > 0.03 || Math.abs(k[4]) > 3)
  return far ? rows : undefined
}

/** A library clip as this file wants it. */
export function planClip(m: MotionClip, size = 1): PlanClip {
  const c = m.clip
  return {
    name: c.name,
    role: m.role,
    seconds: c.duration,
    // (a clip without marks of its own gets its strike as a stand-in: that says nothing here)
    fx: m.fx.filter((e) => e.name !== 'strike'),
    hit: m.hit,
    cancel: m.cancel,
    combo: m.combo,
    stamina: m.stamina,
    cooldown: m.cooldown,
    shake: m.shake,
    hitStop: m.hitStop,
    path: pathFrom(c, size),
  }
}

/** How much harder or softer than usual the export wants a move felt: the first of its clips that says so. */
function feelOf(clips: readonly PlanClip[]): BendPlan['feel'] {
  for (const c of clips) {
    if (c.shake == null && c.hitStop == null) continue
    const k = feelK({ role: c.role, stamina: null, cooldown: null, shake: c.shake, hitStop: c.hitStop })
    return { shake: k.shake, stop: k.stop }
  }
  return undefined
}

const framesOf = (c: PlanClip): number => Math.round(c.seconds * FPS) + 1
const frameOf = (t: number): number => t * FPS + 1

/** A plan from the clips the export has for a move, or null when they are not there or say nothing about their frames. */
export function planFrom(id: BendMoveId, clips: readonly PlanClip[]): BendPlan | null {
  for (const parts of madeOf(id)) {
    const found = parts.map((p) => clips.find((c) => (c.role ?? c.extra) === p.role))
    if (found.some((c) => !c)) continue
    const own = found as PlanClip[]
    // a list of parts whose first clip already does the whole move is not one
    if (parts.length > 1 && whole(own[0], id)) continue
    if (!own.some((c) => c.fx.length)) return null
    const plan = parts.length > 1 ? joined(id, parts, own) : single(nearest(id, own[0]), parts[0], own[0])
    if (plan) return numbers(id, plan, own)
  }
  return null
}

/** Whether one clip carries the marks of all a move's parts. */
function whole(c: PlanClip, id: BendMoveId): boolean {
  const rows = madeOf(id)
  const all = rows[rows.length - 1][0]
  const last = all.marks[all.marks.length - 1]
  const got = anchorsOf(c.fx, all, c.hit)
  return got.has(all.main) && (got.has(last) || got.size > rows[0][0].marks.length)
}

/** Every mark of a move's own plan on the new clip: the named ones where the clip has them, the rest between them. */
function placed(base: BendPlan, frames: number, anchors: ReadonlyMap<BendMark, number>): { at: (f: number) => number; marks: [BendMark, number][] } {
  const from = [1]
  const to = [1]
  for (const [m, f] of base.marks) {
    const a = anchors.get(m)
    // (in order on both clips, or it is not an anchor; that also passes over a mark's second time)
    if (a === undefined || f <= from[from.length - 1] || a <= to[to.length - 1]) continue
    from.push(f)
    to.push(a)
  }
  if (frames > to[to.length - 1]) {
    from.push(Math.max(base.frames, from[from.length - 1] + 1))
    to.push(frames)
  }
  if (from.length < 2) {
    from.push(base.frames)
    to.push(frames)
  }
  const at = (f: number): number => along(from, to, f)
  // (a mark that comes again keeps its distance: only the first one is where the clip says)
  const first = (m: BendMark, i: number): boolean => base.marks.findIndex((k) => k[0] === m) === i
  return { at, marks: base.marks.map(([m, f], i) => [m, (first(m, i) ? anchors.get(m) : undefined) ?? at(f)]) }
}

function single(base: BendPlan, part: { marks: readonly BendMark[]; main: BendMark }, c: PlanClip): BendPlan | null {
  const frames = framesOf(c)
  if (frames < 8) return null
  const got = anchorsOf(c.fx, part, c.hit)
  if (!got.size) return null
  const p = placed(base, frames, got)
  return {
    clip: c.name, frames, rate: 1, marks: inOrder(p.marks, frames),
    cancel: c.cancel ? frameOf(c.cancel[0]) : p.at(base.cancel),
    aim: p.at(base.aim), path: c.path, combo: window(c, 0),
  }
}

/** Of a move's own plans, the one whose clip this is, else the nearest in length. */
function nearest(id: BendMoveId, c: PlanClip): BendPlan {
  const plans = BEND_MOVES[id].plans.filter((p) => !p.splice && !p.early)
  const same = plans.find((p) => cleanClipName(c.name) === p.clip)
  return same ?? plans.reduce((a, b) => (Math.abs(b.frames - framesOf(c)) < Math.abs(a.frames - framesOf(c)) ? b : a), plans[0])
}

const window = (c: PlanClip, off: number): readonly [number, number] | undefined => (c.combo ? [frameOf(c.combo[0]) + off, frameOf(c.combo[1]) + off] : undefined)

/** Several clips as one move: each plays until it lets go (or a little after its last mark), then the next takes over. */
function joined(id: BendMoveId, parts: readonly Part[], clips: readonly PlanClip[]): BendPlan | null {
  const base = defaultPlan(id)
  const marks: [BendMark, number][] = []
  const then: BendPart[] = []
  const path: (readonly [number, number, number, number, number])[] = []
  let start = 1 // the move's frame on which this clip shows its first one
  let cancel = 0
  let combo: readonly [number, number] | undefined
  const place: [number, number, number, number] = [0, 0, 0, 0]
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    const c = clips[i]
    const last = i === parts.length - 1
    const frames = framesOf(c)
    if (part.loop) {
      // ridden for as long as the move wants, whatever the loop's own length
      if (i) then.push({ at: start, clip: c.name, back: start - 1 })
      start += Math.round(PLANS.ride * FPS)
      continue
    }
    const got = anchorsOf(c.fx, part, c.hit)
    const known = [...got.values()]
    const blow = got.get(part.main) ?? frames * 0.4
    // the lead-in of a follow-on clip is cut so that its blow does not lag
    const skip = i && !parts[i - 1].loop ? Math.floor(Math.min(PLANS.skip * blow, Math.max(0, blow - 6))) : 0
    const off = start - 1 - skip // the move's frame = the clip's frame + off
    if (i) then.push({ at: start, clip: c.name, back: off })
    // the marks this clip has, and those it leaves out, spaced as in the move's own plan
    const mine = base.marks.filter(([m]) => part.marks.includes(m))
    const mainAt = markFrame(base, part.main)
    for (const [m, f] of mine) {
      const a = got.get(m) ?? blow + (f - mainAt) * 0.8
      marks.push([m, Math.max(start, Math.min(off + frames, off + a))])
    }
    const end = c.cancel ? frameOf(c.cancel[0]) : Math.min(frames, Math.max(blow, ...known) + PLANS.tail)
    if (c.path) carry(path, place, c.path, off, start, last ? frames : end)
    if (last) {
      cancel = off + end
      combo = window(c, off)
      start = off + frames
    } else start = Math.max(start + 1, Math.round(off + end))
  }
  const frames = start
  const list = inOrder(marks, frames)
  return { clip: clips[0].name, then, frames, rate: 1, marks: list, cancel, aim: 0, path: path.length ? path : undefined, combo }
}

/** Adds one clip's travel to the path so far: its own frames `from - off` to `to`, shown `off` later. */
function carry(path: (readonly [number, number, number, number, number])[], place: [number, number, number, number], add: NonNullable<BendPlan['path']>, off: number, from: number, to: number): void {
  const of = { path: add } as BendPlan
  const first = pathAt(of, from - off)
  const put = (f: number): void => {
    const k = pathAt(of, f)
    path.push([f + off, place[0] + k.fwd - first.fwd, place[1] + k.left - first.left, place[2] + k.up - first.up, place[3] + k.turn - first.turn])
  }
  put(from - off)
  for (const k of add) if (k[0] > from - off && k[0] < to) put(k[0])
  put(to)
  const end = path[path.length - 1]
  for (let i = 0; i < 4; i++) place[i] = end[i + 1]
}

/** Marks in time order, on whole frames, never two of them out of the order the move does them in. */
function inOrder(marks: readonly (readonly [BendMark, number])[], frames: number): [BendMark, number][] {
  let was = 1
  return marks.map(([m, f]) => {
    was = Math.min(frames - 1, Math.max(was, Math.round(f)))
    return [m, was]
  })
}

/** Speed, aim, when it lets go, and the export's own cost: what the clips leave to the game. */
function numbers(id: BendMoveId, p: BendPlan, clips: readonly PlanClip[]): BendPlan {
  const base = defaultPlan(id)
  const rows = madeOf(id)
  const main = rows[rows.length - 1][0].main
  const at = markFrame(p, main)
  // the blow comes when the move's blow should (the foe's chance to see it coming), as far as the clip bears it
  const want = frameTime(markFrame(base, main)) / base.rate
  let rate = clampTo(frameTime(at) / want, PLANS.rate)
  // nothing is left to fire once the fighter is let go
  const last = p.marks[p.marks.length - 1][1]
  const cancel = Math.min(p.frames, Math.max(p.cancel, last))
  rate = Math.max(rate, Math.min(PLANS.rate[1], frameTime(cancel) / PLANS.hold))
  const k = (at - 1) / Math.max(1, markFrame(base, main) - 1)
  const aim = id === 'dodge' ? p.frames : Math.min(p.frames, p.aim || 1 + (base.aim - 1) * k)
  const def = BEND_MOVES[id]
  const cost = sum(clips.map((c) => c.stamina))
  const cooldown = clips.reduce<number | null>((m, c) => (c.cooldown == null ? m : Math.max(m ?? 0, c.cooldown)), null)
  return {
    ...p, rate, cancel, aim, feel: feelOf(clips),
    cost: cost === null || !def.cost ? undefined : clampTo(cost, PLANS.sane.map((s) => s * def.cost)),
    cooldown: cooldown === null ? undefined : clampTo(cooldown, PLANS.sane.map((s) => s * def.cooldown)),
  }
}

const sum = (list: readonly (number | null | undefined)[]): number | null => {
  const there = list.filter((n): n is number => n != null)
  return there.length ? there.reduce((a, b) => a + b, 0) : null
}

/**
 * A move's follow-up on a clip: the export's, or the library's stand-in (whose `strike` is the blow). It keeps the beat
 * of the follow-up's own plan (bending-follow.ts).
 */
export function followFrom(id: BendMoveId, c: PlanClip): BendPlan | null {
  const f = BEND_FOLLOW[id]
  if (!f) return null
  // (a mark that comes twice, like the Barrage's lines, is only named once: the others keep their spacing)
  const marks = [...new Set(f.plan.marks.map((m) => m[0]))]
  const p = single(f.plan, { marks, main: f.main }, c)
  if (!p) return null
  const usual = frameTime(markFrame(f.plan, f.main)) / f.plan.rate
  const cost = c.stamina == null ? f.plan.cost : clampTo(c.stamina, PLANS.sane.map((k) => k * (f.plan.cost ?? 10)))
  const last = p.marks[p.marks.length - 1][1]
  const whole = {
    ...p, cost, feel: feelOf([c]), sweep: f.plan.sweep, path: p.path ?? f.plan.path, combo: undefined,
    cancel: Math.min(p.frames, Math.max(p.cancel, last)), aim: Math.min(p.frames, p.aim),
  }
  // a big, slow gesture is cut into further on: the first blow has wound the body up already
  const blow = markFrame(p, f.main)
  const late = frameTime(blow) / PLANS.rate[1] - usual * PLANS.second
  const skip = late > 0 ? Math.min(Math.round((blow - 1) * PLANS.skip), Math.ceil(late * PLANS.rate[1] * FPS)) : 0
  const q = skip ? later(whole, skip) : whole
  return { ...q, rate: clampTo(frameTime(markFrame(q, f.main)) / usual, PLANS.rate) }
}

/** The same plan without its clip's first `by` frames. */
function later(p: BendPlan, by: number): BendPlan {
  const back = (f: number): number => Math.max(1, f - by)
  const path: (readonly [number, number, number, number, number])[] = []
  if (p.path) carry(path, [0, 0, 0, 0], p.path, -by, 1, p.frames)
  return {
    ...p, frames: p.frames - by, marks: p.marks.map(([m, f]) => [m, back(f)] as const), cancel: back(p.cancel), aim: back(p.aim),
    path: path.length ? path : undefined, then: [{ at: 1, clip: p.clip, back: -by }],
  }
}

/**
 * The timing of all eighteen moves (and the Break-Free) for a body: from the export where it says its frames, else from
 * the clips' names as before (`choosePlan`: the older kits' plans by heart), else the move's first plan. `standIn`: the
 * motion library's clip for a role the export leaves out, for the follow-ups (they have no clip of their own).
 */
export function bookFrom(exported: readonly PlanClip[], others: readonly ClipInfo[] = [], standIn?: (role: RoleId | ExtraId) => PlanClip | null): { book: PlanBook; made: BendMoveId[] } {
  const book = {} as PlanBook
  const made: BendMoveId[] = []
  const named: ClipInfo[] = [...exported.map((c) => ({ name: c.name, seconds: c.seconds })), ...others]
  for (const id of Object.keys(BEND_MOVES) as BendMoveId[]) {
    const p = planFrom(id, exported)
    if (p) {
      if (id === 'dodge') p.mirror = mirrorOf(p.clip, exported)
      if (id === 'break-free') p.dash = dashFrom(exported)
      made.push(id)
    }
    book[id] = withFollow(id, p ?? choosePlan(id, named) ?? defaultPlan(id))
    const f = BEND_FOLLOW[id]
    if (!f) continue
    const c = exported.find((k) => (k.role ?? k.extra) === f.role) ?? standIn?.(f.role)
    const next = c && followFrom(id, c.fx.length ? c : { ...c, fx: [{ t: c.seconds * 0.38, name: 'blow' }] })
    if (next) book[id] = { ...book[id], next }
  }
  return { book, made }
}

/** The Break-Free to the side, when the export has its clip: it bursts out no later than the ordinary one. */
function dashFrom(clips: readonly PlanClip[]): BendPlan | undefined {
  const c = clips.find((k) => k.extra === 'breakfree.dash')
  const p = c && single(FREE_DASH, { marks: ['crack', 'burst', 'immune', 'down', 'vulnerable'], main: 'burst' }, c)
  if (!p) return undefined
  const want = frameTime(markFrame(FREE_DASH, 'burst')) / FREE_DASH.rate
  return { ...p, rate: clampTo(frameTime(markFrame(p, 'burst')) / want, PLANS.rate), aim: 1, mirror: mirrorOf(p.clip, clips), path: p.path ?? FREE_DASH.path, feel: feelOf([c]), combo: undefined }
}

/** A library clip under the name of its role, with its blow marked: what a stand-in needs for a follow-up. */
export function standInClip(m: MotionClip, role: RoleId): PlanClip {
  const c = planClip(m)
  return { ...c, name: role, role, fx: c.fx.length ? c.fx : [{ t: m.strike, name: 'blow' }] }
}

/**
 * The same book with its follow-ups timed on the clips that will really be shown (`get`: the library's clip for a role,
 * stand-ins too): the rock goes when that body's hands let it go. What the export has timed itself stays as it is.
 */
export function timeFollows(book: PlanBook, get: (role: RoleId) => PlanClip | null): PlanBook {
  const out = { ...book }
  for (const id of Object.keys(book) as BendMoveId[]) {
    const f = BEND_FOLLOW[id]
    if (!f || f.role in EXTRAS || (book[id].next && book[id].next!.clip !== f.plan.clip)) continue
    const c = get(f.role as RoleId) // (an extra has no stand-in: its plan is known by heart)
    const next = c && followFrom(id, c)
    if (next) out[id] = { ...book[id], next }
  }
  return out
}

/** The same clip for the other side: one of its own when the export has it, else the library turns it round itself. */
function mirrorOf(name: string, clips: readonly PlanClip[]): string {
  const own = cleanClipName(name).replace(/_v\d+$/i, '').toLowerCase()
  const other = clips.find((c) => /mirror/i.test(c.name) && cleanClipName(c.name).toLowerCase().replace(/_?mirror(ed)?/, '').replace(/_v\d+$/, '') === own)
  return other?.name ?? `${name}~mirror`
}
