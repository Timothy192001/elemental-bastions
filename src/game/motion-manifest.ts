/**
 * character-forge's notes about its export, read (100-clip motion library): `animation-manifest.json`, and the
 * `NAME.clips.json` that sits beside its single files. What docs/forge-drop-in.md promises is read to the letter; past
 * that the reader takes what a person or a script most likely meant, because an odd key must never cost a move. Frames
 * become seconds, Blender's axes the figure's own (left, up, forward). Nothing here throws: what cannot be read is left
 * out, with a plain line in `notes`. Pure, tested in motion-manifest.test.ts.
 *
 *   parseManifest / parseSidecar -> mergeManifests -> fitManifest (against the clips really in the files) -> rolesFrom
 */
import { ROLES, extraFor, guessRole, isRole, nameWords, type Bend, type RoleId } from './motion-roles.ts'
import type { ClipMark, Manifest, ManifestCharacter, ManifestClip } from './motion-types.ts'

type Obj = Record<string, unknown>
type Pair = readonly [number, number]
/** What a number counts: frames, seconds or milliseconds. */
type Unit = 'f' | 's' | 'ms'

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const words = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** Text to JSON the way exporters write it: a byte-order mark, and the NaN / Infinity Python puts for "no number". */
export function readJson(text: string): unknown {
  const s = text.replace(/^\uFEFF/, '')
  try {
    return JSON.parse(s)
  } catch {
    try {
      return JSON.parse(s.replace(/([[,:]\s*)-?(?:NaN|Infinity)\b/g, '$1null').replace(/,(\s*[\]}])/g, '$1'))
    } catch {
      return undefined
    }
  }
}

// ---------------------------------------------------------------------------------------------- keys however spelled

interface Field {
  value: unknown
  /** what its own key says it counts (`hit_window_frames`, `cooldown_s`) */
  unit: Unit | null
}
type Fields = Map<string, Field>

const UNITS: Record<string, Unit> = {
  frame: 'f', frames: 'f', s: 's', sec: 's', secs: 's', second: 's', seconds: 's', time: 's', times: 's', t: 's',
  ms: 'ms', millis: 'ms', milliseconds: 'ms',
}
/** Boxes that only group a clip's numbers. */
const HOLDERS = 'windows|window|timing|timings|gameplay|combat|stats|cost|costs|meta|metadata|data|props|properties|params|game|extras'

/**
 * An object by what its keys mean: `fx_spawn_frame`, `fxSpawnFrame` and "FX spawn frame" are all `fxspawnframe`, and
 * also `fxspawn` counted in frames.
 */
function fieldsOf(o: Obj, deep = true): Fields {
  const f: Fields = new Map()
  const short: [string, Field][] = []
  const put = (k: string, x: Field) => void (f.has(k) || f.set(k, x))
  for (const [key, value] of Object.entries(o)) {
    if (value === null || value === undefined) continue
    const parts = key.replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z\d]+/).filter(Boolean)
    let unit: Unit | null = null
    const rest = parts.filter((w) => {
      const u = UNITS[w]
      if (u && (!unit || u === 'ms')) unit = u // ("time_ms")
      return !u
    })
    put(parts.join(''), { value, unit })
    if (rest.length && rest.length < parts.length) short.push([rest.join(''), { value, unit }])
  }
  for (const [k, x] of short) put(k, x)
  if (deep) for (const k of HOLDERS.split('|')) {
    const inner = f.get(k)?.value
    if (isObj(inner)) for (const [n, x] of fieldsOf(inner, false)) put(n, x)
  }
  return f
}

const find = (f: Fields, keys: string): Field | undefined => {
  for (const k of keys.split('|')) {
    const x = f.get(k)
    if (x) return x
  }
  return undefined
}
const textOf = (f: Fields, keys: string): string | null => {
  for (const k of keys.split('|')) {
    const v = f.get(k)?.value
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return null
}

/** A number and, when it says so itself ("1.2 s", "36f"), what it counts. */
function amount(v: unknown): { n: number; unit: Unit | null } | null {
  if (typeof v === 'number') return Number.isFinite(v) ? { n: v, unit: null } : null
  if (typeof v !== 'string') return null
  const m = /(-?\d+(?:\.\d+)?)\s*(ms|s(?:ec(?:onds?|s)?)?|f(?:rames?)?)?\b/i.exec(v)
  if (!m) return null
  const u = (m[2] ?? '').toLowerCase()
  return { n: Number(m[1]), unit: u === 'ms' ? 'ms' : u[0] === 's' ? 's' : u[0] === 'f' || /^\s*f(rame)?\W*\d/i.test(v) ? 'f' : null }
}
const numberOf = (v: unknown): number | null => amount(v)?.n ?? null

function yes(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v !== 0
  if (typeof v !== 'string') return null
  if (/^(true|yes|y|1|on|loop|looping|loops|repeat|cycle|cyclic)$/i.test(v.trim())) return true
  return /^(false|no|n|0|off|once|none|clamp|hold|oneshot|one[- _]shot|single)$/i.test(v.trim()) ? false : null
}

// ---------------------------------------------------------------------------------------------- times

interface Clock {
  fps: number
  /** the number of a clip's first frame */
  base: number
  /** what bare numbers count, when the manifest says so */
  unit: Unit | null
}

const seconds = (n: number, unit: Unit, c: Clock): number => (unit === 'f' ? (n - c.base) / c.fps : unit === 'ms' ? n / 1000 : n)

/** What a bunch of bare numbers counts: a fraction among them means seconds, whole numbers are frames. */
const guessUnit = (n: readonly number[], c: Clock): Unit => c.unit ?? (n.some((x) => !Number.isInteger(x)) && n.every((x) => x < 30) ? 's' : 'f')

/**
 * The keys of an entry that say when it is, where it has any: `{ start: 24, end: 27, time: [0.77, 0.87], radius: 0.4 }`
 * speaks of 24 and 27 (the radius is no time, and the seconds say themselves that they are seconds).
 */
function whenOf(o: Obj): Field[] | null {
  const f = fieldsOf(o, false)
  const says = WHEN.filter((k) => f.has(k)).map((k) => f.get(k)!)
  return says.length ? says : null
}

/** Every plain number of a value that may be a time, so its unit can be told from all of them together. */
function bareNumbers(v: unknown, out: number[] = []): number[] {
  if (typeof v === 'number') out.push(v)
  else if (Array.isArray(v)) for (const x of v) bareNumbers(x, out)
  else if (isObj(v)) {
    const says = whenOf(v)
    for (const x of says ? says.filter((y) => !y.unit).map((y) => y.value) : Object.values(v)) bareNumbers(x, out)
  }
  return out
}

function timeOf(v: unknown, unit: Unit | null, c: Clock): number | null {
  const a = amount(v)
  return a ? Math.max(0, seconds(a.n, a.unit ?? unit ?? guessUnit([a.n], c), c)) : null
}

// ---- effect frames ----

const FRAME_KEYS = 'frame|frames|f|at|time|t|seconds|second|ms|start|spawn|on|value'
const FX_NAME = 'name|event|effect|fx|vfx|type|label|kind|tag|id|cue|marker|action|note'

/** Effect frames in any of their shapes: 22, [14, 22], [{frame, name}], {"22": "wall"}, {wall: 22}, "22:wall". */
function marksOf(v: unknown, unit: Unit | null, c: Clock): ClipMark[] {
  const u = unit ?? guessUnit(bareNumbers(v), c)
  const out: ClipMark[] = []
  const add = (t: number | null, name: unknown) => {
    if (t !== null) out.push({ t, name: (typeof name === 'string' && name.trim()) || 'fx' })
  }
  const isTime = (x: unknown): boolean => typeof x === 'number' || (typeof x === 'string' && /^\s*(?:f(?:rame)?[ _]?)?-?\d+(?:\.\d+)?\s*(?:ms|s|f|frames?|sec\w*)?\s*$/i.test(x))
  const read = (x: unknown): void => {
    if (typeof x === 'number') add(timeOf(x, u, c), '')
    else if (typeof x === 'string') {
      if (isTime(x)) return add(timeOf(x, u, c), '')
      for (const part of x.split(/[,;|]/)) {
        const m = /^\s*(\d+(?:\.\d+)?)\s*[:=@ ]\s*(.+?)\s*$/.exec(part)
        const w = m ? null : /^\s*(.+?)\s*[:=@ ]\s*(\d+(?:\.\d+)?)\s*$/.exec(part)
        if (m) add(timeOf(Number(m[1]), u, c), m[2])
        else if (w) add(timeOf(Number(w[2]), u, c), w[1])
      }
    } else if (Array.isArray(x)) {
      // [22, "wall"] or ["wall", 22] is one mark, anything else a list of them
      const label = x.filter((y) => typeof y === 'string' && !isTime(y))
      if (x.length === 2 && label.length === 1 && x.some(isTime)) add(timeOf(x.find(isTime), u, c), label[0])
      else x.forEach(read)
    } else if (isObj(x)) {
      const f = fieldsOf(x, false)
      const when = find(f, FRAME_KEYS)
      const name = textOf(f, FX_NAME)
      if (when && !isObj(when.value)) {
        for (const w of Array.isArray(when.value) ? when.value : [when.value]) add(timeOf(w, when.unit ?? u, c), name)
        return
      }
      for (const [k, y] of Object.entries(x)) {
        if (isTime(k)) for (const n of Array.isArray(y) ? y : [y]) add(timeOf(k, u, c), isObj(n) ? textOf(fieldsOf(n, false), FX_NAME) : n)
        else if (typeof y === 'number' || typeof y === 'string') add(timeOf(y, u, c), k)
        else if (Array.isArray(y) && y.every(isTime)) for (const n of y) add(timeOf(n, u, c), k)
        else if (isObj(y)) {
          const at = find(fieldsOf(y, false), FRAME_KEYS)
          add(timeOf(at?.value, at?.unit ?? u, c), k)
        }
      }
    }
  }
  read(v)
  return out
}

const FX_KEYS = 'fx|fxspawn|fxspawns|effect|effects|effectspawn|events|event|fxevents|fxevent|effectevents|animevents|animationevents|vfx|vfxspawn|vfxevents|spawn|spawns|marks|marker|markers|cues|cue|fxcues|fxmarks|notifies|notify'
/** Single effect frames that carry their name in the key: `impact_frame: 22`. */
const LONE_MARKS = 'impact|strike|contact|release|launch|cast|burst'

function fxOf(f: Fields, c: Clock): ClipMark[] {
  const all: ClipMark[] = []
  for (const k of FX_KEYS.split('|')) {
    const x = f.get(k)
    if (x) all.push(...marksOf(x.value, x.unit, c))
  }
  for (const k of LONE_MARKS.split('|')) {
    const x = f.get(k)
    if (x?.unit && amount(x.value)) all.push(...marksOf(x.value, x.unit, c).map((m) => ({ ...m, name: k })))
  }
  // the same frame said twice (a spawn frame and an event) is one mark: the one with a name of its own
  const out: ClipMark[] = []
  for (const m of all.sort((a, b) => a.t - b.t || Number(a.name === 'fx') - Number(b.name === 'fx'))) {
    const same = out.find((o) => Math.abs(o.t - m.t) < 0.5 / c.fps && (o.name === m.name || o.name === 'fx' || m.name === 'fx'))
    if (!same) out.push(m)
    else if (same.name === 'fx') same.name = m.name
  }
  return out
}

// ---- windows ----

const FROM = 'start|from|begin|open|opens|in|first|min|on|a'
const TO = 'end|to|until|close|closes|out|last|max|stop|off|b'
const WHEN = [...new Set(`${FRAME_KEYS}|${FROM}|${TO}|duration|length|for|window|range|active`.split('|'))].filter((k) => k !== 'value')

/** A window in any of its shapes, in seconds. `open` is how long one lasts that only says when it starts. */
function windowOf(x: Field | undefined, c: Clock, open: number): [number, number] | null {
  if (!x || typeof x.value === 'boolean') return null
  const unit = x.unit ?? guessUnit(bareNumbers(x.value), c)
  const hull = (n: (number | null)[], single: boolean): [number, number] | null => {
    const t = n.filter((y): y is number => y !== null)
    if (!t.length) return null
    const a = Math.min(...t)
    return [a, single ? a + open : Math.max(...t)]
  }
  const join = (w: ([number, number] | null)[]): [number, number] | null => {
    const all = w.filter((y): y is [number, number] => y !== null)
    return all.length ? [Math.min(...all.map((y) => y[0])), Math.max(...all.map((y) => y[1]))] : null
  }
  const span = (v: unknown): [number, number] | null => {
    if (typeof v === 'string') {
      const n = v.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? []
      const u = amount(v)?.unit ?? unit
      return n.length ? hull(n.slice(0, 2).map((y) => timeOf(y, u, c)), n.length < 2) : null
    }
    if (typeof v === 'number') return hull([timeOf(v, unit, c)], true)
    if (Array.isArray(v)) {
      if (!v.length) return null
      if (v.every((y) => amount(y))) return hull(v.map((y) => timeOf(y, unit, c)), v.length === 1)
      return join(v.map(span))
    }
    if (!isObj(v)) return null
    const f = fieldsOf(v, false)
    const a = find(f, FROM)
    const b = find(f, TO)
    if (a || b) {
      const t0 = a ? timeOf(a.value, a.unit ?? unit, c) : 0
      const t1 = b ? timeOf(b.value, b.unit ?? unit, c) : null
      if (t0 === null) return null
      if (t1 !== null) return hull([t0, t1], false)
      const lasts = find(f, 'duration|length|for')
      const d = lasts && amount(lasts.value)
      const u = d?.unit ?? lasts?.unit ?? unit
      return d ? [t0, t0 + (u === 'f' ? d.n / c.fps : u === 'ms' ? d.n / 1000 : d.n)] : hull([t0], true)
    }
    const inner = find(f, 'frames|frame|window|range|seconds|time|value|active')
    if (inner) return windowOf({ value: inner.value, unit: inner.unit ?? unit }, c, open)
    return join(Object.values(v).map(span)) // one window per blow: from the first to the last
  }
  return span(x.value)
}

/** A list of cancel windows that say what they let in: the ones open to anything, and the ones only for the next blow. */
function sortWindows(x: Field | undefined): { free: Field | undefined; chain: Field | undefined } {
  const all = Array.isArray(x?.value) ? x.value : []
  const into = (w: unknown): string => (isObj(w) ? (textOf(fieldsOf(w, false), 'into|for|allows') ?? '') : '').toLowerCase()
  if (!x || !all.some(into)) return { free: x, chain: undefined }
  const pick = (is: RegExp): Field | undefined => {
    const those = all.filter((w) => is.test(into(w)))
    return those.length ? { value: those, unit: x.unit } : undefined
  }
  const chain = pick(/combo|chain|next/)
  return { free: pick(/^(any|all|anything|everything|free|idle|)$/) ?? pick(/^(move|walk|run|dodge|evade)/) ?? (chain ? undefined : x), chain }
}

const BOTH = 'cancelcombowindow|combocancelwindow|cancelcombo|combocancel|cancelorcombo'
const WINDOWS = {
  hit: 'hit|hitwindow|hitbox|hitboxwindow|hits|hitboxes|hitwindows|hitboxactive|active|activewindow|damagewindow|attackwindow',
  cancel: `cancel|cancelwindow|cancelable|cancellable|cancelfrom|cancelafter|${BOTH}`,
  combo: `combo|combowindow|chainwindow|chain|comboinput|combofrom|nextwindow|linkwindow|${BOTH}`,
} as const

function namedWindow(f: Fields, which: keyof typeof WINDOWS, c: Clock): [number, number] | null {
  const open = which === 'hit' ? 3 / c.fps : Infinity
  const said = find(f, WINDOWS[which])
  const at = windowOf(which === 'cancel' ? sortWindows(said).free : said, c, open) ?? (which === 'combo' ? windowOf(sortWindows(find(f, WINDOWS.cancel)).chain, c, open) : null)
  if (at) return at
  // hit_start_frame and hit_end_frame as two keys
  for (const k of WINDOWS[which].split('|').slice(0, 4)) {
    const a = find(f, FROM.split('|').map((w) => k + w).join('|'))
    // ("hit_stop" without a "hit_start" is the short freeze on a hit)
    const b = find(f, TO.split('|').filter((w) => a || which !== 'hit' || w !== 'stop').map((w) => k + w).join('|'))
    if (!a && !b) continue
    const t0 = a ? timeOf(a.value, a.unit, c) : 0
    const t1 = b ? timeOf(b.value, b.unit, c) : null
    if (t0 !== null) return [t0, t1 === null ? t0 + open : Math.max(t0, t1)]
  }
  return null
}

// ---- length, travel ----

const LENGTH = 'seconds|duration|length|len|clipseconds|clipduration|cliplength|runtime|durationseconds'
const FRAMES = 'frames|framecount|numframes|nframes|totalframes|framelength|framerange|range'

/** "frames": [1, 61]: the first and the last one. */
function rangeOf(f: Fields): [number, number] | null {
  const v = find(f, FRAMES)?.value
  if (!Array.isArray(v) || v.length !== 2) return null
  const [a, b] = v.map(numberOf)
  return a === null || b === null ? null : [a, b]
}

function secondsOf(f: Fields, c: Clock): number | null {
  const said = find(f, LENGTH)
  const n = said && amount(said.value)
  if (said && n && n.n > 0) {
    // (no clip lasts twelve seconds: a big whole number under "duration" counts frames)
    const u = n.unit ?? said.unit ?? (n.n > 12 && Number.isInteger(n.n) ? 'f' : 's')
    return u === 'f' ? Math.max(0, n.n - 1) / c.fps : u === 'ms' ? n.n / 1000 : n.n
  }
  const many = find(f, FRAMES)?.value
  const range = rangeOf(f)
  if (range) return Math.abs(range[1] - range[0]) / c.fps
  const count = isObj(many) ? null : numberOf(many)
  if (count !== null && count > 1) return (count - 1) / c.fps
  const a = f.get('start') ?? f.get('first')
  const b = f.get('end') ?? f.get('last')
  if (a?.unit === 'f' && b?.unit === 'f') {
    const d = (numberOf(b.value) ?? 0) - (numberOf(a.value) ?? 0)
    if (d > 0) return d / c.fps
  }
  return null
}

interface Axes {
  /** Blender's: z up, the figure facing -y */
  blender: boolean
  /** metres per unit */
  metre: number
  /** yaw in degrees / radians, null = not said */
  degrees: boolean | null
}

const TRAVEL = 'rootmotion|rootmotiondelta|rootdelta|rootmotiontotal|rootmotionoffset|roottravel|rootoffset|rootdisplacement|travel|displacement|delta'

const turnOf = (v: unknown, key: string, ax: Axes): number => {
  const n = numberOf(v)
  if (n === null) return 0
  const deg = /deg/.test(key) ? true : /rad/.test(key) ? false : (ax.degrees ?? Math.abs(n) > 6.3)
  return deg ? (n * Math.PI) / 180 : n
}

/** Root motion as left, up, forward (metres) and yaw (radians), all from the figure's own point of view. */
function travelOf(v: unknown, ax: Axes): [number, number, number, number] | null {
  if (v === false) return [0, 0, 0, 0]
  const m = ax.metre
  if (typeof v === 'number') return Number.isFinite(v) ? [0, 0, v * m, 0] : null
  const place = (p: readonly number[]): [number, number, number] =>
    ax.blender ? [p[0] * m, (p[2] ?? 0) * m, -(p[1] ?? 0) * m] : p.length === 2 ? [p[0] * m, 0, p[1] * m] : [p[0] * m, p[1] * m, p[2] * m]
  if (Array.isArray(v)) {
    const n = v.map(numberOf)
    if (n.length < 2 || n.length > 4 || n.some((x) => x === null)) return null
    return [...place(n.slice(0, 3) as number[]), n.length === 4 ? turnOf(n[3], '', ax) : 0]
  }
  if (!isObj(v)) return null
  const f = fieldsOf(v, false)
  const yawKey = ['yawdeg', 'yawdegrees', 'yawrad', 'yawradians', 'yaw', 'turndeg', 'turn', 'heading', 'rotationdeg', 'rotdeg', 'rotation', 'rot', 'rz', 'ry'].find((k) => numberOf(f.get(k)?.value) !== null)
  let yaw = yawKey ? turnOf(f.get(yawKey)?.value, yawKey, ax) : 0
  const spin = yawKey ? null : find(f, 'rotation|rotationdeg|rot|euler')?.value
  if (Array.isArray(spin) && spin.length === 3) yaw = turnOf(spin[ax.blender ? 2 : 1], '', ax)
  const n = (keys: string): number | null => numberOf(find(f, keys)?.value)
  const fwd = n('forward|fwd|ahead|front|forwardm')
  const back = n('backward|back|bwd')
  const left = n('left|side|strafe|lateral|leftm')
  const right = n('right|rightm')
  const up = n('up|height|rise|vertical|upm')
  if (fwd !== null || back !== null || left !== null || right !== null || up !== null) return [(left ?? -(right ?? 0)) * m, (up ?? 0) * m, (fwd ?? -(back ?? 0)) * m, yaw]
  const x = n('x|dx'), y = n('y|dy'), z = n('z|dz')
  if (x !== null || y !== null || z !== null) return [...place([x ?? 0, y ?? 0, z ?? 0]), yaw]
  const inner = find(f, 'delta|translation|position|location|offset|total|meters|metres|distance|m')?.value
  const got = inner === undefined ? null : travelOf(inner, ax)
  if (got) return [got[0], got[1], got[2], got[3] || yaw]
  return yes(f.get('enabled')?.value) === false ? [0, 0, 0, 0] : yaw ? [0, 0, 0, yaw] : null
}

const AXES_IN = ['axes', 'axis', 'up', 'upaxis', 'forwardaxis', 'coordinatesystem', 'coordinates', 'space', 'convention', 'orientation', 'rig', 'skeleton', 'meta', 'rootmotionaxes', 'rootmotionspace', 'units', 'unit']

/** What the manifest says of its axes and units, wherever it says it. */
function axesOf(f: Fields): Axes {
  const said = JSON.stringify(AXES_IN.map((k) => [k, f.get(k)?.value ?? ''])).toLowerCase()
  return {
    blender: /z[^a-z\d]{0,4}up|up[^a-z\d]{0,6}(?:axis[^a-z\d]{0,6})?z|\bblender\b/.test(said),
    metre: /\b(?:cm|centimet(?:er|re)s?)\b/.test(said) ? 0.01 : 1,
    degrees: /\bdeg(?:ree)?s?\b/.test(said) ? true : /\brad(?:ian)?s?\b/.test(said) ? false : null,
  }
}

// ---------------------------------------------------------------------------------------------- roles, bends, files

const flat = (s: string): string => s.toLowerCase().replace(/[^a-z\d]+/g, '')
const BY_FLAT = new Map<string, RoleId>()
for (const r of ROLES) BY_FLAT.set(flat(r.title), r.id)
for (const r of ROLES) BY_FLAT.set(flat(r.id), r.id) // (an id beats a title that reads the same)

/** One of the 100 however it is written: `earth.wall`, `EARTH_WALL`, "Stone Wall". */
export function readRole(v: unknown): RoleId | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  return isRole(s) ? s : (BY_FLAT.get(flat(s)) ?? null)
}

const BENDS: Record<string, Bend> = {
  earth: 'earth', rock: 'earth', metal: 'earth', sand: 'earth', lava: 'earth', stone: 'stone', water: 'water', tide: 'water', wave: 'water',
  ice: 'ice', frost: 'ice', fire: 'fire', flame: 'fire', lightning: 'fire', air: 'air', wind: 'air', gale: 'air',
}
function bendsOf(v: unknown): Bend[] {
  const list = Array.isArray(v) ? v : isObj(v) ? Object.keys(v).filter((k) => v[k]) : [v]
  const out = new Set<Bend>()
  for (const x of list) if (typeof x === 'string') for (const w of x.toLowerCase().split(/[^a-z]+/)) if (BENDS[w]) out.add(BENDS[w])
  return [...out]
}

const isGlbName = (s: string): boolean => /\.(?:glb|gltf)(?:[?#].*)?$/i.test(s.trim())
/** A file's place as the game writes it: `packs\Earth.glb`, `./packs/Earth.glb` are both packs/Earth.glb. */
export const tidyPath = (s: string): string => s.trim().replace(/\\/g, '/').replace(/[?#].*$/, '').replace(/^(?:\.?\/)+/, '')
const FILE = 'file|glb|filename|path|glbfile|glbpath|pack|packfile|url|source|src|model|mesh'
const fileOf = (f: Fields): string | null => {
  for (const k of FILE.split('|')) {
    const v = f.get(k)?.value
    if (typeof v === 'string' && isGlbName(v)) return tidyPath(v)
  }
  return null
}
export const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(/\.(?:glb|gltf)$/i, '')
/** `Earth V2.glb` -> earth-v2: a character's id when the manifest gives none. */
export const idFrom = (name: string): string => baseName(name).toLowerCase().replace(/[^a-z\d]+/g, '-').replace(/^-+|-+$/g, '') || 'character'

// ---------------------------------------------------------------------------------------------- one clip

const NAME = 'clipname|clip|animationname|animation|actionname|action|glbname|name|id|key'
/** An object with one of these is about a clip, not a box of clips. */
const TELLS = new Set(
  `${NAME}|role|roleid|loop|looping|loops|isloop|loopflag|${LENGTH}|frames|framecount|${FX_KEYS}|${WINDOWS.hit}|${WINDOWS.cancel}|${WINDOWS.combo}|${TRAVEL}|stamina|staminacost|cooldown|shake|camerashake|screenshake|hitstop|hitpause|freezeframes`.split('|'),
)
/** What names a clip even at the top of a document (a "name" there may be the whole library's). */
const CLIP_NAME = 'clipname|clip|animationname|animation|actionname|action'
const CLIPS = 'clips|animations|actions|motions|moves|library|entries|items|animationclips|cliplist'
const LISTS = `${CLIPS}|children|members`

/**
 * `spare`: the export has it beside the clips made for the game ("needed_by_game": false), so it plays only where no
 * other clip does. `also`: other names the same clip goes by in some of the files.
 */
export interface ForgeClip extends ManifestClip {
  spare?: boolean
  also?: readonly string[]
}

interface Reading {
  clock: Clock
  axes: Axes
  clips: ForgeClip[]
  notes: string[]
  /** the document itself says which frame is the first */
  told: boolean
}

function cost(x: Field | undefined, c: Clock): number | null {
  if (!x) return null
  if (isObj(x.value)) return cost(find(fieldsOf(x.value, false), 'cost|value|amount|use|seconds|duration'), c)
  if (typeof x.value === 'string' && /^(none|free|unlimited|no|zero)$/i.test(x.value.trim())) return 0
  const a = amount(x.value)
  if (!a || a.n < 0) return null
  const u = a.unit ?? x.unit
  return u === 'f' ? a.n / c.fps : u === 'ms' ? a.n / 1000 : a.n
}

const SHAKE = 'shake|camerashake|screenshake|camshake'
const HIT_STOP = 'hitstop|hitpause|freeze|hitfreeze|impactpause'

/** How hard the picture shakes (0..1): a share, or a percent when it is above 1. */
function shakeOf(x: Field | undefined): number | null {
  if (!x) return null
  if (x.value === false) return 0
  const n = isObj(x.value) ? numberOf(find(fieldsOf(x.value, false), 'strength|amount|intensity|power|value|trauma')?.value) : numberOf(x.value)
  return n === null || n < 0 ? null : Math.min(1, n > 1 ? n / 100 : n)
}

/** How long the world stands still on the hit (s): a whole number is frames, unless it says otherwise. */
function pauseOf(x: Field | undefined, c: Clock): number | null {
  if (!x) return null
  if (x.value === false) return 0
  if (isObj(x.value)) return pauseOf(find(fieldsOf(x.value, false), 'frames|seconds|duration|time|length|value|amount'), c)
  const a = amount(x.value)
  if (!a || a.n < 0) return null
  const u = a.unit ?? x.unit ?? (a.n >= 1 ? 'f' : 's')
  return u === 'f' ? a.n / c.fps : u === 'ms' ? a.n / 1000 : a.n
}

function readClip(o: Obj, key: string | null, file: string | null, r: Reading): void {
  const f = fieldsOf(o)
  const fps = numberOf(find(f, 'fps|framerate|framespersecond')?.value)
  const first = f.get('framebase') ?? f.get('firstframe') ?? (f.has('endframe') || f.has('frameend') ? (f.get('startframe') ?? f.get('framestart')) : undefined)
  const clock: Clock = { ...r.clock, fps: fps && fps > 0 ? fps : r.clock.fps, base: numberOf(first?.value) ?? r.clock.base }
  // "frames": [0, 60] counts from 0; so does [101, 146] from 101, when its effects lie in there too
  const from = !first && !r.told ? rangeOf(f)?.[0] : undefined
  if (from !== undefined && from >= 0 && (from <= 1 || fxOf(f, clock).every((x) => x.t * clock.fps + clock.base > from - 0.5))) clock.base = from
  // of several names the one inside the GLB: a title has spaces in it, that one seldom has
  const said = NAME.split('|').map((k) => f.get(k)?.value).filter((v): v is string => typeof v === 'string' && v.trim() !== '').map((s) => s.trim())
  const keyRole = key ? readRole(key) : null
  const name = said.find((s) => !/\s/.test(s) && !isRole(s)) ?? said.find((s) => !isRole(s)) ?? (keyRole ? said[0] : null) ?? key ?? said[0]
  if (!name) {
    r.notes.push(`A clip without a name was left out (${JSON.stringify(o).slice(0, 60)}...).`)
    return
  }
  const wanted = textOf(f, 'role|roleid|gamerole|animationrole|slot|use|state')
  let role = readRole(wanted) ?? keyRole
  if (!role) for (const s of said) if (isRole(s)) role ??= s
  if (!role && wanted) {
    role = guessRole(wanted)?.role ?? null
    if (!role) r.notes.push(`"${name}": "${wanted}" is not one of the 100 roles, so its name decides.`)
  }
  const also = [find(f, 'aliases|alias|also|othernames|oldname|oldnames')?.value].flat().filter((v): v is string => typeof v === 'string' && v.trim() !== '' && v !== name)
  const hold = windowOf(find(f, 'hold|block|blocks|blocking|guard|guarding'), clock, Infinity)
  const root = find(f, TRAVEL)
  const rootFields = isObj(root?.value) ? fieldsOf(root.value, false) : null
  const own = rootFields && ['axes', 'space', 'units', 'unit'].some((k) => typeof rootFields.get(k)?.value === 'string') ? axesOf(rootFields) : r.axes
  const meant = yes(find(f, 'neededbygame|forgame|forthegame|usedbygame|ingame')?.value)
  r.clips.push({
    ...(meant === null ? {} : { spare: !meant }),
    ...(also.length ? { also } : {}),
    ...(hold ? { hold } : {}),
    name, role,
    file: fileOf(f) ?? file,
    seconds: secondsOf(f, clock),
    loop: yes(find(f, 'loop|looping|loops|isloop|loopflag|loopable|cyclic|playback|wrap|wrapmode|playmode')?.value),
    travel: root ? travelOf(root.value, own) : null,
    fx: fxOf(f, clock),
    hit: namedWindow(f, 'hit', clock),
    cancel: namedWindow(f, 'cancel', clock),
    combo: namedWindow(f, 'combo', clock),
    stamina: cost(find(f, 'stamina|staminacost|staminause|energy|energycost|cost'), clock),
    cooldown: cost(find(f, 'cooldown|cooldowns|cd|recharge'), clock),
    shake: shakeOf(find(f, SHAKE)),
    // ("hit_start" beside it: then "hit_stop" is where the window ends)
    hitStop: f.has('hitstart') || f.has('hitstartframe') ? pauseOf(find(f, HIT_STOP.replace('hitstop|', '')), clock) : pauseOf(find(f, HIT_STOP), clock),
  })
}

/** Clips wherever they are: a list, an object by name or by role, groups of either, packs with their own lists. */
function readClips(v: unknown, file: string | null, r: Reading, key: string | null = null, deep = 0): void {
  if (deep > 6) return
  if (typeof v === 'string') {
    // "Bend_E02_StoneWall_v03" in a list, or {"earth.wall": "Bend_E02_StoneWall_v03"}
    if (v.trim() && !isGlbName(v)) readClip({ clip: v }, key, file, r)
    return
  }
  if (Array.isArray(v)) {
    for (const x of v) readClips(x, file, r, null, deep + 1)
    return
  }
  if (!isObj(v)) return
  const f = fieldsOf(v, false)
  const inner = find(f, LISTS)
  if (inner && typeof inner.value === 'object') {
    readClips(inner.value, fileOf(f) ?? file, r, null, deep + 1)
    return
  }
  // a box of clips: no key of its own says anything of a clip, but its values do
  const values = Object.values(v)
  const boxes = values.filter((x) => isObj(x) || Array.isArray(x)).length
  const about = [...f.keys()].filter((k) => TELLS.has(k)).length
  if (about > 1 || (about > 0 && boxes < values.length)) {
    readClip(v, key, file, r)
    return
  }
  for (const [k, x] of Object.entries(v)) {
    if (isObj(x) && !Object.keys(x).length) readClip(x, k, file, r) // {"Walk_Loop": {}}: only its name
    else if (isObj(x) || Array.isArray(x)) readClips(x, isGlbName(k) ? tidyPath(k) : file, r, k, deep + 1)
    else if (typeof x === 'string' && (readRole(k) || guessRole(k))) readClips(x, file, r, k, deep + 1)
  }
}

// ---------------------------------------------------------------------------------------------- the whole file

/** Keys of a manifest that never hold clips. */
const NOT_CLIPS = /^(version|schema|fps|frame|first|start|generat|export|creat|date|author|tool|source|rig|skeleton|bones|joints|axes|axis|coord|space|units?|meta|notes?|credits?|licen[cs]e|characters?|fighters?|models?|bodies|avatars?|outfits?|gear|wardrobe|packs?|files?|roles_?missing|missing|counts?|totals?|summary|textures?|materials?)/i

/** The parts of a figure that are the figure itself, and the suit it is given until it has clothes. */
const BARE = /^(skin|body|head|face|eyes?|hair|brows?|eyebrows?|lashes|eyelashes|teeth|tongue|nails|beard|(under|body|training)?_?suit|underwear)$/i

function readCharacters(v: unknown, out: ManifestCharacter[], notes: string[]): void {
  const one = (x: unknown, key: string | null): void => {
    if (typeof x === 'string') {
      if (isGlbName(x)) out.push({ id: idFrom(key ?? x), name: key ?? baseName(x), file: tidyPath(x), bends: [] })
      return
    }
    if (!isObj(x)) return
    const f = fieldsOf(x)
    const file = fileOf(f)
    const name = textOf(f, 'name|title|label|displayname|character') ?? key ?? (file ? baseName(file) : null)
    if (!file) {
      notes.push(`The character ${name ? `"${name}"` : 'without a name'} names no .glb file, so it was left out.`)
      return
    }
    const parts = find(f, 'parts')?.value
    const plain = Array.isArray(parts) && parts.length > 0 && parts.every((x) => typeof x === 'string' && BARE.test(x.trim()))
    out.push({
      id: idFrom(textOf(f, 'id|key|slug') ?? name!), name: name!, file, bends: bendsOf(find(f, 'bends|bend|bending|elements|element|styles|style|disciplines|kits|kit')?.value),
      ...(plain ? { plain } : {}),
    })
  }
  if (Array.isArray(v)) v.forEach((x) => one(x, null))
  else if (isObj(v) && !fileOf(fieldsOf(v, false)) && Object.values(v).some((x) => isObj(x) || (typeof x === 'string' && isGlbName(x)))) for (const [k, x] of Object.entries(v)) one(x, k)
  else one(v, null)
}

function parse(json: unknown): Manifest {
  const notes: string[] = []
  if (Array.isArray(json)) json = { clips: json }
  if (!isObj(json)) return { fps: 30, clips: [], characters: [], packs: [], notes: ['The manifest is not a list of clips, so it was left out.'] }
  const f = fieldsOf(json, false)
  const meta = ['meta', 'metadata', 'settings', 'export', 'rig', 'info', 'header'].map((k) => f.get(k)?.value).filter(isObj).map((o) => fieldsOf(o, false))
  const top = (keys: string): unknown => find(f, keys)?.value ?? meta.map((m) => find(m, keys)?.value).find((v) => v !== undefined)
  const fps = numberOf(top('fps|framerate|framespersecond|samplerate'))
  const counted = top('framebase|firstframe|startframe|framestart|framezero|framenumbering|frameoffset')
  const base = numberOf(counted) ?? (typeof counted === 'string' ? (/zero/i.test(counted) ? 0 : /one/i.test(counted) ? 1 : null) : null)
  const units = top('timeunit|timeunits|units')
  const unit = typeof units === 'string' ? units : isObj(units) ? textOf(fieldsOf(units, false), 'time|times|windows|fx') : null
  const rate = fps && fps > 0 ? fps : 30
  const counts = base === null ? countedFrom(json, rate) : null
  const clock: Clock = { fps: rate, base: base ?? counts ?? 1, unit: unit && /^sec/i.test(unit) ? 's' : unit && /^frame/i.test(unit) ? 'f' : null }
  const r: Reading = { clock, axes: axesOf(new Map([...meta.flatMap((m) => [...m]), ...f])), clips: [], notes, told: base !== null || counts !== null }
  const file = fileOf(f)

  const characters: ManifestCharacter[] = []
  for (const k of ['characters', 'character', 'fighters', 'models', 'bodies', 'avatars']) {
    const v = f.get(k)?.value
    if (isObj(v) || Array.isArray(v)) readCharacters(v, characters, notes)
    else if (typeof v === 'string' && v.trim() && (isGlbName(v) || file)) characters.push({ id: idFrom(v), name: baseName(v), file: isGlbName(v) ? tidyPath(v) : file!, bends: bendsOf(find(f, 'bends|elements|element')?.value) })
  }

  const packs = new Set<string>()
  const pack = (v: unknown, key: string | null): void => {
    if (typeof v === 'string') {
      if (isGlbName(v)) packs.add(tidyPath(v))
      return
    }
    const list = Array.isArray(v) ? v : null
    const o = isObj(v) ? fieldsOf(v, false) : null
    const named = o ? textOf(o, 'name') : null
    const at = (o && fileOf(o)) ?? (named && isGlbName(named) ? tidyPath(named) : null) ?? (key && isGlbName(key) ? tidyPath(key) : null)
    if (at) packs.add(at)
    const inner = list ?? (o ? find(o, LISTS)?.value : undefined)
    if (inner !== undefined && (at || key || named)) readClips(inner, at, r)
  }
  for (const k of ['packs', 'pack', 'files', 'animationpacks', 'packfiles', 'modules', 'glbs', 'libraries']) {
    const v = f.get(k)?.value
    if (Array.isArray(v)) v.forEach((x) => pack(x, null))
    else if (isObj(v)) for (const [n, x] of Object.entries(v)) pack(x, n)
    else if (v !== undefined) pack(v, null)
  }

  const main = find(f, `${CLIPS}|roles`)
  if (main) readClips(main.value, file, r)
  // clips kept beside them for an older version of the game: they play only what the others leave out
  const old = main && find(f, 'gameclips|oldclips|legacyclips|extraclips')
  if (old) {
    const n = r.clips.length
    const at = textOf(f, 'gamepack|oldpack|legacypack|extrapack')
    readClips(old.value, at && isGlbName(at) ? tidyPath(at) : null, r)
    r.clips = r.clips.map((c, i) => (i < n ? c : { ...c, spare: c.spare ?? true }))
  }
  // a file for each clip: {"action": "BendWS_W04_TidalRush_v02", "frames": [1, 61], "events": [...]}
  const lone = find(f, CLIP_NAME)?.value ?? (find(f, `${LENGTH}|${FRAMES}`) ? f.get('name')?.value : undefined)
  if (!r.clips.length && typeof lone === 'string' && !isGlbName(lone) && [...f.keys()].filter((k) => TELLS.has(k)).length > 1) readClip(json, null, file, r)
  // no such list: groups right at the top ({"locomotion": [...], "earth_stone": {...}})
  if (!r.clips.length) for (const [k, v] of Object.entries(json)) if ((isObj(v) || Array.isArray(v)) && !NOT_CLIPS.test(k)) readClips(v, file, r, k, 1)

  if (base === null && counts === null && frameZero(json)) {
    const again = parse({ ...json, frame_base: 0 })
    return { ...again, notes: [...again.notes, 'A frame 0 is named, so frames were counted from 0. Say "frame_base": 1 if the first frame is 1.'] }
  }
  const known = new Set(characters.map((c) => c.file))
  for (const c of r.clips) if (c.file && !known.has(c.file)) packs.add(c.file)
  if (!r.clips.length && !characters.length && !packs.size) notes.push('The manifest names no clips and no files.')
  return { fps: clock.fps, clips: r.clips, characters, packs: [...packs].filter((p) => !known.has(p)), notes }
}

/**
 * The number of a clip's first frame, by the entries that say when they are twice, `{ "frame": 13, "time": 0.4 }`: at 30
 * a second that is a first frame of 1. Null when no entry does, or when they do not agree.
 */
function countedFrom(json: unknown, fps: number): number | null {
  const votes = new Map<number, number>()
  const look = (v: unknown, deep: number): void => {
    if (deep > 8 || typeof v !== 'object' || v === null) return
    if (isObj(v)) {
      const f = fieldsOf(v, false)
      const at = numberOf((f.get('frame') ?? f.get('start'))?.value)
      const said = (f.get('time') ?? f.get('seconds') ?? f.get('t'))?.value
      const t = Array.isArray(said) ? said[0] : said
      if (at !== null && typeof t === 'number') {
        const first = at - t * fps
        const whole = Math.round(first)
        if (whole >= 0 && whole <= 1 && Math.abs(first - whole) < 0.2) votes.set(whole, (votes.get(whole) ?? 0) + 1)
      }
    }
    for (const x of Object.values(v)) look(x, deep + 1)
  }
  look(json, 0)
  return votes.size === 1 ? [...votes.keys()][0] : null
}

/** Whether an effect or a window names frame 0 (a travel, a place, a cost or a length of 0 says nothing). */
function frameZero(v: unknown, about = false, deep = 0): boolean {
  if (deep > 8) return false
  if (typeof v === 'number') return about && v === 0
  if (Array.isArray(v)) {
    if (about && v.some((x) => typeof x === 'number' && !Number.isInteger(x))) return false // seconds
    return v.some((x) => frameZero(x, about, deep + 1))
  }
  if (!isObj(v)) return false
  const says = about ? whenOf(v) : null
  if (says) return says.some((x) => x.unit !== 's' && x.unit !== 'ms' && frameZero(x.value, true, deep + 1))
  return Object.entries(v).some(([k, x]) => {
    if (/root|travel|delta|cost|stamina|cooldown|loop|yaw|shake|stop|pause|freeze|sec|time|_s$|^t$|^(id|index|version)$/i.test(k)) return false
    return (about && k === '0') || frameZero(x, about || /fx|effect|event|hit|cancel|combo|window|mark|cue/i.test(k), deep + 1)
  })
}

/** Read an `animation-manifest.json`. Never throws; what was left out is in `notes`. */
export function parseManifest(json: unknown): Manifest {
  try {
    return parse(json)
  } catch (e) {
    return { fps: 30, clips: [], characters: [], packs: [], notes: [`The manifest could not be read (${e instanceof Error ? e.message : 'an unknown reason'}).`] }
  }
}

/** Read the `NAME.clips.json` beside one GLB: the same, all of it about that file. `path` is the sidecar's own place. */
export function parseSidecar(json: unknown, path = ''): Manifest {
  const m = parseManifest(json)
  const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : ''
  const beside = path ? path.replace(/(?:\.clips)?\.json$/i, '.glb') : null
  const put = (f: string | null): string | null => (f ? (f.includes('/') ? f : folder + f) : beside)
  return {
    ...m,
    clips: m.clips.map((c) => ({ ...c, file: put(c.file) })),
    // (a "character" that is no name, "Athlete_V68.blend" or "test body in its test robe": then the file's own name says who it is)
    characters: m.characters.map((c) => ({ ...c, ...(/\.blend$|\s\S+\s/i.test(c.name) ? { id: idFrom(c.file), name: baseName(c.file) } : {}), file: put(c.file)! })),
    packs: m.packs.map((p) => put(p)!),
  }
}

/** Several notes as one: the first to name a clip wins, later ones fill in what it does not say. */
export function mergeManifests(parts: readonly Manifest[]): Manifest {
  const clips = new Map<string, ForgeClip>()
  for (const m of parts)
    for (const c of m.clips as readonly ForgeClip[]) {
      const k = plainName(c.name)
      const was = clips.get(k)
      const spare = was?.spare ?? c.spare
      clips.set(k, !was ? c : {
        ...(spare === undefined ? {} : { spare }),
        ...(was.also ?? c.also ? { also: was.also ?? c.also } : {}),
        ...(was.hold ?? c.hold ? { hold: was.hold ?? c.hold } : {}),
        name: was.name, role: was.role ?? c.role, file: was.file ?? c.file, seconds: was.seconds ?? c.seconds, loop: was.loop ?? c.loop, travel: was.travel ?? c.travel,
        fx: was.fx.length ? was.fx : c.fx, hit: was.hit ?? c.hit, cancel: was.cancel ?? c.cancel, combo: was.combo ?? c.combo,
        stamina: was.stamina ?? c.stamina, cooldown: was.cooldown ?? c.cooldown, shake: was.shake ?? c.shake, hitStop: was.hitStop ?? c.hitStop,
      })
    }
  const characters = new Map<string, ManifestCharacter>()
  for (const m of parts) for (const c of m.characters) if (!characters.has(c.id)) characters.set(c.id, c)
  const bodies = new Set([...characters.values()].map((c) => c.file))
  return {
    fps: parts[0]?.fps ?? 30,
    clips: [...clips.values()],
    characters: [...characters.values()],
    packs: [...new Set(parts.flatMap((m) => m.packs))].filter((p) => !bodies.has(p)),
    notes: parts.flatMap((m) => m.notes),
  }
}

// ---------------------------------------------------------------------------------------------- against the files

/** The clips one GLB really holds. */
export interface FoundClips {
  file: string
  clips: readonly { name: string; seconds: number }[]
}

/** A clip's name without what exporters put round it, and in one case. */
export const plainName = (name: string): string => name.slice(name.lastIndexOf('|') + 1).replace(/\.\d{3}$/, '').trim().toLowerCase()
const looseName = (name: string): string => plainName(name).replace(/[^a-z\d]+/g, '').replace(/v\d+$/, '')
const versionOf = (name: string): number => Number(/_v(\d+)$/i.exec(plainName(name))?.[1] ?? 0)

/** "a, b and 7 more". */
export function sayList(names: readonly string[], most = 4): string {
  if (names.length > most) return `${names.slice(0, most - 1).join(', ')} and ${names.length - most + 1} more`
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * The file a manifest means: the one at that place, or, when the folders were moved about, the one of that name whose
 * folders agree the most (`packs/fire.glb` is never `fighters/fire.glb` while both are there).
 */
export function fileMeant<T>(name: string, files: readonly T[], path: (f: T) => string): T | undefined {
  const folders = (p: string): string[] => [...tidyPath(p).toLowerCase().split('/').slice(0, -1), baseName(p).toLowerCase()].reverse()
  const want = folders(name)
  let best: T | undefined
  let most = 0
  for (const f of files) {
    const has = folders(path(f))
    let n = 0
    while (n < want.length && n < has.length && want[n] === has[n]) n++
    if (n > most) {
      most = n
      best = f
    }
  }
  return best
}

/**
 * The manifest against what is really in the files: every clip there once, by its exact name in the GLB, with the
 * length it has there; marks and windows end where the clip does. Clips the manifest does not know are added bare.
 * With the same name in several files, the one the manifest names wins, else the first.
 */
export function fitManifest(m: Manifest, found: readonly FoundClips[]): Manifest {
  const notes = [...m.notes]
  const all = found.flatMap((f) => f.clips.map((c) => ({ ...c, file: f.file })))
  const used = new Set<(typeof all)[number]>()
  const pick = (c: ManifestClip, same: (a: string) => boolean) => {
    const those = all.filter((x) => !used.has(x) && same(x.name))
    return (c.file && fileMeant(c.file, those, (x) => x.file)) || those[0]
  }
  const clips: ManifestClip[] = []
  const lost: string[] = []
  const late: string[] = []
  const other: string[] = []
  const doubles = new Set<string>()
  for (const c of m.clips as readonly ForgeClip[]) {
    const plain = plainName(c.name)
    const at = pick(c, (n) => n === c.name) ?? pick(c, (n) => plainName(n) === plain) ?? pick(c, (n) => looseName(n) === looseName(c.name)) ?? pick(c, (n) => !!c.also?.some((a) => plainName(a) === plainName(n)))
    // the same clip once more under an older name says nothing new
    for (const a of c.also ?? []) if (at && plainName(a) !== plainName(at.name)) doubles.add(plainName(a))
    if (!at) {
      lost.push(c.name)
      continue
    }
    used.add(at)
    const end = at.seconds
    if (c.seconds !== null && Math.abs(c.seconds - end) > 2.5 / m.fps) other.push(`${at.name} (${c.seconds.toFixed(2)} s in the manifest, ${end.toFixed(2)} s in the file)`)
    const over = 1.5 / m.fps // (the frame after the last is what "to the end" often looks like)
    const cut = (w: Pair | null): Pair | null => {
      if (!w) return null
      if (w[0] > end + over || (w[1] > end + over && w[1] !== Infinity)) late.push(at.name)
      return [Math.min(w[0], end), Math.min(w[1], end)]
    }
    if (c.fx.some((x) => x.t > end + over)) late.push(at.name)
    clips.push({
      ...c, name: at.name, file: at.file, seconds: end,
      fx: c.fx.map((x) => ({ t: Math.min(x.t, end), name: x.name })),
      hit: cut(c.hit), cancel: cut(c.cancel), combo: cut(c.combo), ...(c.hold ? { hold: cut(c.hold) } : {}),
    })
  }
  const have = new Set(clips.map((c) => plainName(c.name)))
  const twice = new Set<string>()
  for (const x of all) {
    if (used.has(x)) continue
    const k = plainName(x.name)
    if (doubles.has(k) && !have.has(k)) continue
    if (have.has(k)) {
      twice.add(x.name)
      continue
    }
    have.add(k)
    clips.push({ name: x.name, role: null, file: x.file, seconds: x.seconds, loop: null, travel: null, fx: [], hit: null, cancel: null, combo: null, stamina: null, cooldown: null, shake: null, hitStop: null })
  }
  if (lost.length && found.length) notes.push(`${words(lost.length, 'clip')} of the manifest ${lost.length === 1 ? 'is' : 'are'} in none of the files: ${sayList(lost)}.`)
  if (late.length) notes.push(`Effect frames or windows after the end of the clip, moved to its end: ${sayList([...new Set(late)])}.`)
  if (other.length) notes.push(`Another length than the manifest says: ${sayList(other)}.`)
  if (twice.size) notes.push(`In more than one file, used once: ${sayList([...twice])}.`)
  return { ...m, clips, notes }
}

// ---------------------------------------------------------------------------------------------- clips to roles

/** The forge's own finished takes (`BendWS_W04_TidalRush_v02`): its GLB has the same moves once more, fitted to the game (`Bend_W04_TidalRush_v01`). */
const POLISHED = /^bendws_/

export interface RolePick {
  /** which clip plays each role that has one */
  roles: ReadonlyMap<RoleId, string>
  /** every given clip's role; clips that play none (chains, mirrors, doubles, unknown names) are not in it */
  by: ReadonlyMap<string, RoleId>
  /** clips whose names say nothing the game knows */
  unknown: readonly string[]
  notes: readonly string[]
}

/**
 * Which clip plays which of the 100 roles: a clip's own `role` first, else what its name says; one clip per role. Of
 * several that want the same one the manifest's word counts most, then the clearer name, then the newer version. Clips
 * the export does not mean for the game (`spare`) only play what nothing else does.
 */
export function rolesFrom(manifest: Manifest | null, clipNames: readonly string[]): RolePick {
  const told = new Map<string, ForgeClip>()
  const doubles = new Set<string>()
  for (const c of (manifest?.clips ?? []) as readonly ForgeClip[]) {
    for (const k of [c.name, plainName(c.name)]) if (!told.has(k)) told.set(k, c)
    for (const a of c.also ?? []) doubles.add(plainName(a))
  }
  interface Bid { clip: string; role: RoleId; sure: number; version: number; spare: boolean }
  const bids: Bid[] = []
  const unknown: string[] = []
  for (const clip of new Set(clipNames)) {
    const said = told.get(clip) ?? told.get(plainName(clip))
    if (!said && doubles.has(plainName(clip))) continue
    // (the clips beside the 100 are known by name: none of them is a second try at one of the roles)
    const guess = said?.role || extraFor(clip) ? null : guessRole(clip)
    if (said?.role) bids.push({ clip, role: said.role, sure: 1000, version: versionOf(clip), spare: false })
    else if (guess) bids.push({ clip, role: guess.role, sure: guess.sure, version: versionOf(clip), spare: said?.spare ?? POLISHED.test(plainName(clip)) })
    else if (!extraFor(clip) && !nameWords(clip).some((w) => /^(chain|mirror|mirrored)$/.test(w))) unknown.push(clip)
  }
  bids.sort((a, b) => Number(a.spare) - Number(b.spare) || b.sure - a.sure || b.version - a.version)
  const roles = new Map<RoleId, string>()
  const by = new Map<string, RoleId>()
  const beaten = new Map<RoleId, string[]>()
  for (const b of bids) {
    const has = roles.get(b.role)
    if (!has) {
      roles.set(b.role, b.clip)
      by.set(b.clip, b.role)
    } else if (!b.spare && looseName(has) !== looseName(b.clip)) beaten.set(b.role, [...(beaten.get(b.role) ?? []), b.clip]) // (an older version of the same clip is no clash)
  }
  const notes: string[] = []
  for (const [role, clips] of beaten) notes.push(`${role}: ${roles.get(role)} plays it, not ${sayList(clips)}.`)
  if (unknown.length) notes.push(`No role for ${sayList(unknown)}: give ${unknown.length === 1 ? 'it' : 'them'} a "role" in the manifest.`)
  return { roles, by, unknown, notes }
}
