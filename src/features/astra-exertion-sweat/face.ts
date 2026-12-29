// Where on a face sweat shows, in millimetres on the body's own (bind) mesh: `x` across (either side alike), `y` up from the
// line through the eyes, `z` forward. The same table makes the GLSL (`AREAS_GLSL`) and the TypeScript mirror (`areas`) the
// tests hold to the real heads, so the two cannot drift apart. Film: the broad sheen (forehead, temples, nose, upper lip,
// a little on the cheeks, which keep their pores). Beads: only the upper forehead and the temples. Nothing within the lids.

/** Ramps: [from, to] rises from 0 to 1, a `fall` falls from 1 to 0. */
export const FACE = {
  /** the front of the head (z) */
  front: [8, 48],
  /** the eye: its centre `x` (the eyes' outer edge times `centre`), squashed in height, clear inside `clear` */
  eye: { centre: 0.72, lift: 2, squash: 1.25, clear: [17, 26] },
  forehead: { rise: [13, 24], fall: [60, 80], side: [44, 64] },
  /** the beads stand only from here up the forehead (y) */
  upper: [22, 36],
  temple: { x: [44, 55], out: [72, 84], y: [-16, -4], top: [34, 52], z: [-25, 15] },
  nose: { side: [9, 17], y: [-52, -38], top: [-6, 6], k: 0.6 },
  /** from the mouth line (y + mouth) up */
  lip: { y: [4, 8], top: [16, 22], side: [16, 26], k: 0.7 },
  cheek: { at: [42, -30], size: [30, 24], k: 0.35 },
  /** the whole head lies inside these (anything else is a hand, the neck or the body: no sweat) */
  head: { x: 95, low: -95, high: 90, back: -40 },
  /** a sideways run of bead cells round the head: radius (mm) and how far behind the front the axis stands */
  round: { radius: 86, axis: 12 },
} as const

function sstep(a: number, b: number, x: number): number {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a)
  return t * t * (3 - 2 * t)
}

/** The film's and the beads' share at a point of the bind mesh (mm; `y` from the eye line). `out` is filled and returned. */
export function areas(x: number, y: number, z: number, eyeX: number, mouth: number, out: { film: number; beads: number }): { film: number; beads: number } {
  out.film = 0
  out.beads = 0
  const ax = Math.abs(x)
  const H = FACE.head
  if (!(ax < H.x && y > H.low && y < H.high && z > H.back)) return out
  const front = sstep(FACE.front[0], FACE.front[1], z)
  const ex = ax - eyeX
  const ey = (y - FACE.eye.lift) * FACE.eye.squash
  const clear = sstep(FACE.eye.clear[0], FACE.eye.clear[1], Math.sqrt(ex * ex + ey * ey))
  const F = FACE.forehead
  const forehead = front * sstep(F.rise[0], F.rise[1], y) * (1 - sstep(F.fall[0], F.fall[1], y)) * (1 - sstep(F.side[0], F.side[1], ax))
  const T = FACE.temple
  const temple = sstep(T.x[0], T.x[1], ax) * (1 - sstep(T.out[0], T.out[1], ax)) * sstep(T.y[0], T.y[1], y)
    * (1 - sstep(T.top[0], T.top[1], y)) * sstep(T.z[0], T.z[1], z)
  const N = FACE.nose
  const nose = N.k * front * (1 - sstep(N.side[0], N.side[1], ax)) * sstep(N.y[0], N.y[1], y) * (1 - sstep(N.top[0], N.top[1], y))
  const L = FACE.lip
  const ly = y + mouth
  const lip = L.k * front * (1 - sstep(L.side[0], L.side[1], ax)) * sstep(L.y[0], L.y[1], ly) * (1 - sstep(L.top[0], L.top[1], ly))
  const C = FACE.cheek
  const cx = (ax - C.at[0]) / C.size[0]
  const cy = (y - C.at[1]) / C.size[1]
  const c = Math.max(0, 1 - cx * cx - cy * cy)
  const cheek = front * c * c
  const area = Math.max(Math.max(forehead, temple), Math.max(nose, lip))
  out.film = Math.min(1, Math.max(area, C.k * cheek)) * clear
  out.beads = Math.max(forehead * sstep(FACE.upper[0], FACE.upper[1], y), temple) * clear
  return out
}

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n))
const rise = (r: readonly number[], x: string): string => `smoothstep(${f(r[0])}, ${f(r[1])}, ${x})`
const fall = (r: readonly number[], x: string): string => `(1.0 - ${rise(r, x)})`

/** GLSL, inside `main`: reads `swP` (mm), `uSweatFace` (x eye line, y eye centre, z mouth) and sets `swArea` / `swBeadArea`. */
export const AREAS_GLSL = /* glsl */ `
  vec2 swF = vec2(abs(swP.x), swP.y - uSweatFace.x);
  if (swF.x < ${f(FACE.head.x)} && swF.y > ${f(FACE.head.low)} && swF.y < ${f(FACE.head.high)} && swP.z > ${f(FACE.head.back)}) {
    float swFront = ${rise(FACE.front, 'swP.z')};
    vec2 swE = vec2(swF.x - uSweatFace.y, (swF.y - ${f(FACE.eye.lift)}) * ${f(FACE.eye.squash)});
    float swClear = ${rise(FACE.eye.clear, 'length(swE)')};
    float swBrow = swFront * ${rise(FACE.forehead.rise, 'swF.y')} * ${fall(FACE.forehead.fall, 'swF.y')} * ${fall(FACE.forehead.side, 'swF.x')};
    float swTemple = ${rise(FACE.temple.x, 'swF.x')} * ${fall(FACE.temple.out, 'swF.x')} * ${rise(FACE.temple.y, 'swF.y')}
      * ${fall(FACE.temple.top, 'swF.y')} * ${rise(FACE.temple.z, 'swP.z')};
    float swNose = ${f(FACE.nose.k)} * swFront * ${fall(FACE.nose.side, 'swF.x')} * ${rise(FACE.nose.y, 'swF.y')} * ${fall(FACE.nose.top, 'swF.y')};
    float swLy = swF.y + uSweatFace.z;
    float swLip = ${f(FACE.lip.k)} * swFront * ${fall(FACE.lip.side, 'swF.x')} * ${rise(FACE.lip.y, 'swLy')} * ${fall(FACE.lip.top, 'swLy')};
    vec2 swC = (swF - vec2(${f(FACE.cheek.at[0])}, ${f(FACE.cheek.at[1])})) / vec2(${f(FACE.cheek.size[0])}, ${f(FACE.cheek.size[1])});
    float swCk = max(0.0, 1.0 - dot(swC, swC));
    float swCheek = swFront * swCk * swCk;
    float swMost = max(max(swBrow, swTemple), max(swNose, swLip));
    swArea = min(1.0, max(swMost, ${f(FACE.cheek.k)} * swCheek)) * swClear;
    swBeadArea = max(swBrow * ${rise(FACE.upper, 'swF.y')}, swTemple) * swClear;
  }
`
