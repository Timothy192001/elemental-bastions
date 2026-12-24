/**
 * The motion library (100-clip motion library): a clip for every one of the 100 roles, always. Exported clips win (the
 * manifest's own word first, then a name that says the role), a move that only came in one piece is cut where its marks
 * are, and whatever is still missing is worked out from the clips the game has (motion-fallback.ts). A new export
 * replaces a stand-in without a line of code. Pure, tested in motion-library.test.ts.
 *
 * Nothing is converted before it is asked for. Clips are kept in leg lengths, so every body shares the converted ones;
 * only the feet (when they stand, how fast the ground goes by) are measured per body.
 */
import { cleanClipName, BEND_MOVES, frameTime, type BendPlan } from './bending-moves.ts'
import { clipFeet, closeLoop, cutClip, FPS, mirrorClip, reachAt, samplePose, toPoseClip, travels, turnIn, type ClipFeet, type PoseClip, type TrackClip } from './motion-clip.ts'
import { cutWhole, standIn, wholeParts, type StandIn } from './motion-fallback.ts'
import { fitToGame } from './motion-fit.ts'
import { quatApart } from './motion-math.ts'
import { makePose } from './motion-pose.ts'
import { BONE, BONE_COUNT, FINGER_START, type RigRest } from './motion-rig.ts'
import { EXTRAS, extraFor, guessRole, idleRole, isRole, roleById, ROLES, twinRole, type ExtraId, type RoleId } from './motion-roles.ts'
import type { ClipMark, Manifest, ManifestClip, MotionClip, MotionLibrary } from './motion-types.ts'
import { CALM_CLIP, calmClip } from './calm-stance.ts'
import { makePoundClip, makeSlamClip } from './seismic-slam-clip.ts'
import { POUND_CLIP } from './pound-pose.ts'
import { SLAM_CLIP, SLAM_FRAME } from './seismic-slam-move.ts'
import { SIGNATURE_CLIPS, makeSignatureClip, type SignatureClip } from './bending-signature-clips.ts'

export type SourceClip = TrackClip & { extras?: Record<string, unknown> }

/** Clips that came in one file, with the measurements of the body they were made on. */
export interface LibrarySource {
  /** pack: character-forge's clip packs · character: inside a character's own GLB · game: what the game has always had */
  from: 'pack' | 'character' | 'game'
  rest: RigRest
  /** the armature's scale the pelvis is written in */
  scale: number
  clips: readonly SourceClip[]
}

export interface FullLibrary extends MotionLibrary {
  /** a pack that arrived late */
  add(source: LibrarySource, manifest?: Manifest | null): void
  /** get clips ready for about `budgetMs`; true once everything is */
  warm(budgetMs: number): boolean
}

export const LIBRARY = {
  /** a loop's last frame may be this far from its first (radians, worst joint) before it is mended */
  seam: 0.06,
  /** a loop exported one frame short: the gap is no bigger than this many of its own steps */
  missingFrame: 1.8,
  /** the body's size against the clip's own: under this difference a clip's travel is left as it is */
  sameSize: 0.01,
  /** windows for a move whose export names none, against the strike (s) and the time left after it (share) */
  hitBefore: 0.03,
  hitAfter: 0.12,
  cancelAfter: 0.45,
  /** seconds a water bender takes up a column of water: about as long as the second jump rises */
  column: 0.42,
}

interface Entry {
  from: LibrarySource['from']
  rest: RigRest
  scale: number
  src: SourceClip
  /** its name without what an exporter put round it, in small letters */
  key: string
}

const keyOf = (name: string): string => cleanClipName(name).toLowerCase()
const versionOf = (name: string): number => Number(/_v(\d+)/i.exec(name)?.[1] ?? 0)

// ---- shared between the libraries of every body ------------------------------------------------------------

const POSED = new WeakMap<object, PoseClip>()
const MIRRORED = new WeakMap<PoseClip, PoseClip>()
const FEET_OF = new WeakMap<PoseClip, WeakMap<RigRest, ClipFeet>>()
/** stand-ins, by the set of game clips they were made from */
const MADE = new Map<string, Map<RoleId, StandIn>>()
const IDS = new WeakMap<object, number>()
let nextId = 1
const idOf = (o: object): number => {
  let i = IDS.get(o)
  if (!i) IDS.set(o, (i = nextId++))
  return i
}

/** The converted clip. Every body shares it, so whoever loads a file should hand the same clip objects to every library. */
function posed(e: Entry, loop?: boolean): PoseClip {
  let c = POSED.get(e.src)
  if (!c) {
    c = toPoseClip(e.src, { rest: e.rest, scale: e.scale, name: cleanClipName(e.src.name), loop })
    if (c.loop) mendLoop(c)
    POSED.set(e.src, c)
  } else if (loop && !c.loop) mendLoop(c)
  return c
}

function mirrored(c: PoseClip): PoseClip {
  let m = MIRRORED.get(c)
  if (!m) {
    m = mirrorClip(c, `${c.name}~mirror`)
    MIRRORED.set(c, m)
    MIRRORED.set(m, c)
  }
  return m
}

function feetOf(c: PoseClip, rest: RigRest): ClipFeet {
  let by = FEET_OF.get(c)
  if (!by) FEET_OF.set(c, (by = new WeakMap()))
  let f = by.get(rest)
  if (!f) by.set(rest, (f = clipFeet(c, rest)))
  return f
}

/** The furthest any body joint turns from frame a to frame b. */
function apart(c: PoseClip, a: number, b: number): number {
  let most = 0
  for (let i = 1; i < FINGER_START; i++) most = Math.max(most, quatApart(c.rot, (a * BONE_COUNT + i) * 4, c.rot, (b * BONE_COUNT + i) * 4))
  return most
}

/** A clip meant to loop: some exports stop one frame short of the start, some do not quite meet it. */
function mendLoop(c: PoseClip): void {
  c.loop = true
  if (c.frames < 4) return
  const gap = apart(c, c.frames - 1, 0)
  if (gap <= LIBRARY.seam) return
  let step = 0
  for (let f = 1; f < c.frames; f++) step = Math.max(step, apart(c, f - 1, f))
  if (gap > step * LIBRARY.missingFrame) {
    closeLoop(c, 0.35)
    return
  }
  // the first frame again at the end, and the travel goes on as it did
  const n = c.frames
  const add = (a: Float32Array, size: number): Float32Array => {
    const o = new Float32Array((n + 1) * size)
    o.set(a)
    o.set(a.subarray(0, size), n * size)
    return o
  }
  const root = add(c.root, 4)
  for (let k = 0; k < 4; k++) root[n * 4 + k] = c.root[(n - 1) * 4 + k] * 2 - c.root[(n - 2) * 4 + k]
  c.rot = add(c.rot, BONE_COUNT * 4)
  c.hips = add(c.hips, 3)
  c.root = root
  c.frames = n + 1
  c.duration = n / FPS
}

/** The same clip with its travel fitted to a taller or shorter body: longer legs carry the same steps further. */
function fitted(c: PoseClip, k: number): PoseClip {
  if (Math.abs(k - 1) < LIBRARY.sameSize || !travels(c)) return c
  const root = Float32Array.from(c.root, (v, i) => (i % 4 === 3 ? v : v * k))
  return { ...c, root }
}

// ---- what is known about a clip ----------------------------------------------------------------------------

interface Facts {
  fx: ClipMark[]
  hit: readonly [number, number] | null
  cancel: readonly [number, number] | null
  combo: readonly [number, number] | null
  stamina: number | null
  cooldown: number | null
  shake: number | null
  hitStop: number | null
  hold?: readonly [number, number] | null
  go?: readonly [number, number] | null
}

const CUT = new WeakMap<PoseClip, Map<number, PoseClip>>()
/** The same clip from `from` on (every body shares it), and what is known of it moved along. */
function startAt(c: PoseClip, f: Facts, from: number): [PoseClip, Facts] {
  if (from < 0.5 / FPS) return [c, f]
  let by = CUT.get(c)
  if (!by) CUT.set(c, (by = new Map()))
  let clip = by.get(from)
  if (!clip) by.set(from, (clip = cutClip(c, c.name, from, c.duration)))
  const window = (w: readonly [number, number] | null | undefined): readonly [number, number] | null => (w && w[1] > from ? [Math.max(0, w[0] - from), w[1] - from] : null)
  return [clip, { ...f, fx: f.fx.filter((m) => m.t >= from - 1e-6).map((m) => ({ ...m, t: Math.max(0, m.t - from) })), hit: window(f.hit), cancel: window(f.cancel), combo: window(f.combo), hold: window(f.hold), go: window(f.go) }]
}

/** An exported clip as the game's clock needs it (motion-fit.ts). */
function onTheClock(role: RoleId, c: PoseClip, f: Facts): [PoseClip, Facts] {
  const { from, hold, go } = fitToGame(role, c, f.fx, f.cancel, f.hold ?? null)
  return startAt(c, { ...f, hold, go }, from)
}

/** `extras.events` as Blender's exporter writes it: { "20": "wedge" } or [{ frame: 20, name: "wedge" }]; frame 1 = the start. */
function eventsOf(extras: Record<string, unknown> | undefined): ClipMark[] {
  const e = extras?.events ?? extras?.fx
  const out: ClipMark[] = []
  const put = (frame: unknown, name: unknown) => {
    const f = Number(frame)
    if (Number.isFinite(f)) out.push({ t: Math.max(0, (f - 1) / FPS), name: String(name ?? 'fx') })
  }
  if (Array.isArray(e)) for (const v of e as Record<string, unknown>[]) put(v?.frame, v?.name ?? v?.event)
  else if (e && typeof e === 'object') for (const [f, name] of Object.entries(e)) put(f, name)
  return out.sort((a, b) => a.t - b.t)
}

let plans: Map<string, BendPlan> | null = null
/** The marks of the two move kits the game already knows (bending-moves.ts), for clips that came without any. */
function planOf(key: string): BendPlan | null {
  if (!plans) {
    plans = new Map()
    for (const m of Object.values(BEND_MOVES))
      for (const p of m.plans)
        if (!p.splice)
          for (const n of [p.clip, p.mirror]) if (n && !plans.has(n.toLowerCase())) plans.set(n.toLowerCase(), p)
  }
  return plans.get(key) ?? null
}

function factsOf(e: Entry, manifest: ManifestClip | null, seconds: number): Facts {
  const none: Facts = { fx: [], hit: null, cancel: null, combo: null, stamina: null, cooldown: null, shake: null, hitStop: null }
  if (manifest) {
    const { hit, cancel, combo, stamina, cooldown, shake = null, hitStop = null } = manifest
    const { hold = null } = manifest
    const fx = manifest.fx.length ? [...manifest.fx].sort((a, b) => a.t - b.t) : eventsOf(e.src.extras)
    if (fx.length) return { fx, hit, cancel, combo, stamina, cooldown, shake, hitStop, hold }
    Object.assign(none, { hit, cancel, combo, stamina, cooldown, shake, hitStop, hold })
  } else {
    const fx = eventsOf(e.src.extras)
    if (fx.length) return { ...none, fx }
  }
  const plan = planOf(e.key)
  if (!plan) return none
  const k = seconds / frameTime(plan.frames) || 1
  const time = (f: number) => frameTime(f) * k
  return {
    ...none,
    fx: plan.marks.map(([name, f]) => ({ t: time(f), name })),
    cancel: none.cancel ?? [time(plan.cancel), seconds],
    combo: none.combo ?? (plan.combo ? [time(plan.combo[0]), time(plan.combo[1])] : null),
  }
}

/** Clips whose turn the graph itself plays against the figure's: everything else shows its turn in the body. */
const TURNS = /^(pivot|start|stop)/
const TURNED = new WeakMap<PoseClip, PoseClip>()
function shown(c: PoseClip, rest: RigRest, role: RoleId | null): PoseClip {
  if (c.loop || (role && TURNS.test(role))) return c
  let t = TURNED.get(c)
  if (!t) TURNED.set(c, (t = turnIn(c, rest)))
  return t
}

/** Is this role a blow or a casting: something with a moment that matters? */
const isMove = (role: RoleId | null): boolean => {
  const r = role ? roleById(role) : null
  return !!r && !r.loop && (r.group === 'earth' || r.group === 'water' || r.group === 'fire')
}

interface Known extends Facts {
  role: RoleId | null
  from: MotionClip['from']
  strike: number | null
}
/** What is known of a clip, for the same move mirrored. */
const known = (m: MotionClip, role: RoleId | null): Known => ({
  role, from: 'made', strike: m.strike, fx: [...m.fx], hit: m.hit, cancel: m.cancel, combo: m.combo, stamina: m.stamina, cooldown: m.cooldown,
  shake: m.shake ?? null, hitStop: m.hitStop ?? null, hold: m.hold, go: m.go,
})

function motionClip(clip: PoseClip, rest: RigRest, k: Known): MotionClip {
  let strike = k.strike ?? k.fx[0]?.t ?? null
  if (strike === null) {
    const l = reachAt(clip, rest, BONE.handL)
    const r = reachAt(clip, rest, BONE.handR)
    strike = (l.far > r.far ? l.at : r.at) * clip.duration
  }
  const move = isMove(k.role)
  const end = clip.duration
  return {
    role: k.role,
    clip,
    from: k.from,
    get feet() {
      return feetOf(clip, rest)
    },
    fx: k.fx.length || !move ? k.fx : [{ t: strike, name: 'strike' }],
    hit: k.hit ?? (move ? [Math.max(0, strike - LIBRARY.hitBefore), Math.min(end, strike + LIBRARY.hitAfter)] : null),
    cancel: k.cancel ?? (move ? [strike + (end - strike) * LIBRARY.cancelAfter, end] : null),
    combo: k.combo,
    stamina: k.stamina,
    cooldown: k.cooldown,
    shake: k.shake,
    hitStop: k.hitStop,
    hold: k.hold ?? null,
    go: k.go ?? null,
    strike,
  }
}

// ---- the library -------------------------------------------------------------------------------------------

export function buildLibrary(rest: RigRest, sources: readonly LibrarySource[], manifest?: Manifest | null): FullLibrary {
  const entries: Record<LibrarySource['from'], Entry[]> = { pack: [], character: [], game: [] }
  const told = new Map<string, ManifestClip>()
  let byRole = new Map<RoleId, MotionClip>()
  let byName = new Map<string, MotionClip | null>()
  let picks: Map<RoleId, Entry> | null = null
  let warmed = 0
  let version = 1
  /** which game clips there are: bodies with the same ones share the stand-ins made from them */
  let gameSet = ''

  const take = (source: LibrarySource, m?: Manifest | null) => {
    if (m) for (const c of m.clips) told.set(keyOf(c.name), c)
    const { from, rest: made, scale } = source
    if (from === 'game' && source.clips.length) gameSet += `${idOf(source.clips[0])}x${source.clips.length} `
    // a later pack of the same kind goes first: it is the newer export
    entries[from].unshift(...source.clips.map((src) => ({ from, rest: made, scale, src, key: keyOf(src.name) })))
  }
  // the first source of a kind stays first
  for (const s of [...sources].reverse()) take(s)
  if (manifest) for (const c of manifest.clips) told.set(keyOf(c.name), c)

  const find = (key: string): Entry | null => {
    for (const from of ['pack', 'character', 'game'] as const) {
      const e = entries[from].find((x) => x.key === key)
      if (e) return e
    }
    return null
  }

  /** Which exported clip plays which role. */
  const choose = (): Map<RoleId, Entry> => {
    if (picks) return picks
    picks = new Map()
    for (const [key, c] of told) {
      if (!c.role) continue
      const e = find(key)
      const old = picks.get(c.role)
      // two clips for one role: the higher version
      if (e && (!old || versionOf(e.key) > versionOf(old.key))) picks.set(c.role, e)
    }
    for (const from of ['pack', 'character'] as const) {
      const best = new Map<RoleId, { e: Entry; sure: number }>()
      for (const e of entries[from]) {
        if (told.get(e.key)?.role) continue // the manifest has already said what this one is
        const g = extraFor(cleanClipName(e.src.name)) ? null : guessRole(cleanClipName(e.src.name))
        if (!g || picks.has(g.role)) continue
        const old = best.get(g.role)
        if (!old || g.sure > old.sure || (g.sure === old.sure && versionOf(e.key) > versionOf(old.e.key))) best.set(g.role, { e, sure: g.sure })
      }
      for (const [role, b] of best) picks.set(role, b.e)
    }
    return picks
  }

  const factsFor = (e: Entry, seconds: number): Facts => factsOf(e, told.get(e.key) ?? null, seconds)
  const fit = (c: PoseClip, made: RigRest): PoseClip => fitted(c, rest.leg / made.leg)

  /** A role cut out of an exported move that came in one piece. */
  const fromWhole = (role: RoleId): MotionClip | null => {
    for (const from of ['pack', 'character'] as const)
      for (const e of entries[from]) {
        if (!wholeParts(e.src.name)?.includes(role)) continue
        const whole = posed(e)
        const f = factsFor(e, whole.duration)
        const cut = cutWhole(whole, role, f.fx)
        if (!cut) continue
        const inside = (w: readonly [number, number] | null): readonly [number, number] | null => {
          if (!w || w[1] <= cut.from || w[0] >= cut.to) return null
          return [Math.max(0, w[0] - cut.from), Math.min(cut.to, w[1]) - cut.from]
        }
        return motionClip(shown(fit(cut.clip, e.rest), rest, role), rest, {
          role, from, strike: cut.strike, fx: cut.fx,
          hit: inside(f.hit), cancel: inside(f.cancel), combo: inside(f.combo), stamina: f.stamina, cooldown: f.cooldown,
          shake: f.shake, hitStop: f.hitStop,
        })
      }
    return null
  }

  const exported = (role: RoleId): MotionClip | null => {
    const cut = fromWhole(role)
    const e = choose().get(role)
    // a clip of its own beats a cut; the one-piece move itself does not count as one
    if (!e || (cut && wholeParts(e.src.name))) return cut
    const loop = told.get(e.key)?.loop ?? roleById(role)!.loop
    const whole = posed(e, loop)
    const [c, facts] = onTheClock(role, whole, factsFor(e, whole.duration))
    return motionClip(shown(fit(c, e.rest), rest, role), rest, { role, from: e.from, strike: null, ...facts })
  }

  const made = (role: RoleId): MotionClip => {
    let set = MADE.get(gameSet)
    if (!set) MADE.set(gameSet, (set = new Map()))
    const on = entries.game[0]?.rest ?? rest
    let s = set.get(role)
    if (!s) {
      s = standIn(role, on, (name) => {
        const e = entries.game.find((x) => x.key === name.toLowerCase())
        return e ? posed(e) : null
      })
      set.set(role, s)
    }
    return motionClip(shown(fit(s.clip, on), rest, role), rest, { role, from: 'made', strike: s.strike, fx: [...s.fx], hit: null, cancel: null, combo: s.combo, stamina: null, cooldown: null, shake: null, hitStop: null })
  }

  const get = (role: RoleId): MotionClip => {
    let m = byRole.get(role)
    if (m) return m
    m = exported(role) ?? undefined
    if (!m) {
      // the other side of an exported move is that move mirrored
      const twin = twinRole(role)
      const t = twin ? exported(twin) : null
      if (t) m = motionClip(mirrored(t.clip), rest, known(t, role))
    }
    m ??= made(role)
    byRole.set(role, m)
    return m
  }

  const named = (name: string): MotionClip | null => {
    // (a clip beside the 100 is asked for by its id as well)
    if (name in EXTRAS) return extra(name as ExtraId)
    const flip = /~mirror$/i.test(name)
    const key = keyOf(name.replace(/~mirror$/i, ''))
    const at = flip ? `${key}~mirror` : key
    const had = byName.get(at)
    if (had !== undefined) return had
    let m: MotionClip | null = null
    if (flip) {
      const plain = named(key)
      if (plain) m = motionClip(mirrored(plain.clip), rest, known(plain, null))
    } else {
      const e = find(key)
      if (e) {
        const role = told.get(e.key)?.role ?? (e.from === 'game' ? null : (guessRole(cleanClipName(e.src.name))?.role ?? null))
        const c = posed(e, told.get(e.key)?.loop ?? undefined)
        m = motionClip(shown(fit(c, e.rest), rest, role), rest, { role, from: e.from, strike: null, ...factsFor(e, c.duration) })
      } else if (isRole(name.replace(/~mirror$/i, ''))) m = get(name.replace(/~mirror$/i, '') as RoleId)
      else if (key === SLAM_CLIP.toLowerCase()) m = blow(makeSlamClip, frameTime(SLAM_FRAME.land))
      else if (key === CALM_CLIP.toLowerCase()) m = motionClip(calmClip(get('walk.f').clip, rest), rest, { ...known(get('walk.f'), null), strike: 0, fx: [] })
      else if (key === POUND_CLIP.toLowerCase()) m = blow(makePoundClip, 0)
      else {
        const s = SIGNATURE_CLIPS.find((o) => o.name.toLowerCase() === key)
        if (s) m = signature(s)
      }
    }
    byName.set(at, m)
    return m
  }

  /** The Seismic Slam and the Ground Pound's landing, posed on this body's own stance (seismic-slam-clip.ts). */
  const blow = (make: typeof makeSlamClip, strike: number): MotionClip => {
    const hammer = get('earth.gauntlets.hammer')
    const clip = make(rest, samplePose(makePose(), get('idle.earth').clip, 0), samplePose(makePose(), hammer.clip, hammer.strike))
    return motionClip(clip, rest, { role: null, from: 'made', strike, fx: [], hit: null, cancel: null, combo: null, stamina: null, cooldown: null, shake: null, hitStop: null })
  }

  /** A signature move, posed the same way on its element's stance (bending-signature-clips.ts). */
  const signature = (s: SignatureClip): MotionClip => {
    const hammer = get('earth.gauntlets.hammer')
    const clip = makeSignatureClip(s.id, rest, samplePose(makePose(), get(idleRole(s.el)).clip, 0), samplePose(makePose(), hammer.clip, hammer.strike))
    return motionClip(clip, rest, { role: null, from: 'made', strike: s.strike, fx: [], hit: null, cancel: null, combo: null, stamina: null, cooldown: null, shake: null, hitStop: null })
  }

  let extras = new Map<ExtraId, MotionClip | null>()
  const extra = (id: ExtraId): MotionClip | null => {
    let m = extras.get(id)
    if (m !== undefined) return m
    m = null
    const e = [...entries.pack, ...entries.character].find((x) => extraFor(cleanClipName(x.src.name)) === id)
    if (e) {
      const whole = posed(e, false)
      const f = factsFor(e, whole.duration)
      if (id !== 'water.column') {
        // (as it is, with whatever the export says of it)
        m = named(e.key)
        extras.set(id, m)
        return m
      }
      // from the push to the top of the rise, in the time a second jump takes to get there
      const at = (is: RegExp, or: number): number => f.fx.find((x) => is.test(x.name))?.t ?? or * whole.duration
      const from = Math.max(0, at(/^(column|rise|spout)/i, 0.12) - 0.1)
      const to = Math.min(whole.duration, Math.max(from + 0.2, at(/^(top|apex|peak)/i, 0.38)))
      const cut = cutClip(whole, id, from, to, LIBRARY.column)
      m = motionClip(shown(fit(cut, e.rest), rest, null), rest, { role: null, from: e.from, strike: null, fx: [{ t: 0.03, name: 'column' }], hit: null, cancel: null, combo: null, stamina: null, cooldown: null, shake: null, hitStop: null })
    }
    extras.set(id, m)
    return m
  }

  return {
    rest,
    get version() {
      return version
    },
    get,
    named,
    extra,
    real: (role) => {
      const from = get(role).from
      return from === 'pack' || from === 'character'
    },
    add(source, m) {
      take(source, m)
      byRole = new Map()
      byName = new Map()
      extras = new Map()
      picks = null
      warmed = 0
      version++
    },
    warm(budgetMs) {
      const until = performance.now() + budgetMs
      const others = [...entries.pack, ...entries.character]
      const ids = Object.keys(EXTRAS) as ExtraId[]
      const some = ROLES.length + ids.length
      const posedAt = some + others.length
      const all = posedAt + SIGNATURE_CLIPS.length
      if (warmed === 0) {
        named(SLAM_CLIP)
        named(POUND_CLIP)
      }
      while (warmed < all) {
        const m = warmed >= posedAt ? named(SIGNATURE_CLIPS[warmed - posedAt].name) : warmed < ROLES.length ? get(ROLES[warmed].id) : warmed < some ? extra(ids[warmed - ROLES.length]) : named(others[warmed - some].key)
        if (m) void m.feet
        warmed++
        if (performance.now() >= until) break
      }
      return warmed >= all
    },
  }
}
