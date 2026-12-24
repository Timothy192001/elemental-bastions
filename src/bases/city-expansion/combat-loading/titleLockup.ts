// "ELEMENTAL BASES" as if cut in metal: our own letters, drawn as strokes with a ridge down the middle and two faces
// that take the light differently. Plain SVG, so it is sharp at any size and needs no font file. Pure.

type P = [number, number]
/** How a stroke ends: free (it flares and is cut to a point), or running into another stroke's middle. */
type End = 'free' | 'into'
interface Stroke {
  points: P[]
  from: End
  to: End
}

/** Half a stroke's width; letters are 100 high, y runs down. */
const HALF = 8.4
const FLARE = 1.32

const s = (from: End, to: End, ...points: P[]): Stroke => ({ points, from, to })
const GLYPHS: Record<string, { width: number; strokes: Stroke[] }> = {
  A: { width: 74, strokes: [s('into', 'into', [18, 67], [56, 67]), s('free', 'free', [37, 0], [6, 100]), s('free', 'free', [35, 0], [68, 100])] },
  B: {
    width: 66,
    strokes: [
      s('free', 'free', [9, 0], [9, 100]),
      s('into', 'into', [9, 9], [41, 9], [53, 20], [53, 36], [42, 47], [9, 47]),
      s('into', 'into', [9, 47], [45, 47], [58, 60], [58, 78], [45, 91], [9, 91]),
    ],
  },
  E: { width: 58, strokes: [s('free', 'free', [9, 0], [9, 100]), s('into', 'free', [9, 9], [54, 9]), s('into', 'free', [9, 49], [46, 49]), s('into', 'free', [9, 91], [56, 91])] },
  L: { width: 55, strokes: [s('free', 'free', [9, 0], [9, 100]), s('into', 'free', [9, 91], [54, 91])] },
  M: { width: 88, strokes: [s('into', 'free', [9, 3], [46, 82]), s('into', 'free', [79, 3], [42, 82]), s('free', 'free', [9, 0], [9, 100]), s('free', 'free', [79, 0], [79, 100])] },
  N: { width: 75, strokes: [s('into', 'into', [9, 4], [66, 96]), s('free', 'free', [9, 0], [9, 100]), s('free', 'free', [66, 0], [66, 100])] },
  S: { width: 64, strokes: [s('free', 'free', [58, 25], [45, 9], [21, 9], [9, 20], [9, 34], [20, 45], [46, 53], [56, 64], [56, 79], [44, 91], [20, 91], [5, 74])] },
  T: { width: 64, strokes: [s('free', 'free', [1, 9], [63, 9]), s('into', 'free', [32, 9], [32, 100])] },
}
const GAP = 13

/** One flat face: its corners and which way it looks (outward, on the page). */
interface Face {
  corners: P[]
  out: P
}

const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k]

function facesOf({ points, from, to }: Stroke): Face[] {
  const n = points.length
  const dir: P[] = []
  for (let i = 0; i < n - 1; i++) {
    const [x, y] = [points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]]
    const l = Math.hypot(x, y)
    dir.push([x / l, y / l])
  }
  const side = (d: P): P => [-d[1], d[0]]
  /** the stroke's edge beside point i, on side k (1 or -1) */
  const edge = (i: number, k: number): P => {
    if (i > 0 && i < n - 1) {
      const [a, b] = [side(dir[i - 1]), side(dir[i])]
      const m = 1 + a[0] * b[0] + a[1] * b[1]
      return add(points[i], [(a[0] + b[0]) / m, (a[1] + b[1]) / m], HALF * k)
    }
    const first = i === 0
    const d = first ? dir[0] : dir[n - 2]
    const end = first ? from : to
    if (end === 'free') return add(points[i], side(d), HALF * FLARE * k)
    return add(add(points[i], d, first ? HALF : -HALF), side(d), HALF * k)
  }
  const ridge = (i: number): P => {
    if (i === 0 && from === 'free') return add(points[0], dir[0], HALF * 1.1)
    if (i === n - 1 && to === 'free') return add(points[i], dir[n - 2], -HALF * 1.1)
    return points[i]
  }
  const faces: Face[] = []
  for (let i = 0; i < n - 1; i++) for (const k of [1, -1]) faces.push({ corners: [ridge(i), ridge(i + 1), edge(i + 1, k), edge(i, k)], out: [side(dir[i])[0] * k, side(dir[i])[1] * k] })
  if (from === 'free') faces.push({ corners: [ridge(0), edge(0, 1), edge(0, -1)], out: [-dir[0][0], -dir[0][1]] })
  if (to === 'free') faces.push({ corners: [ridge(n - 1), edge(n - 1, 1), edge(n - 1, -1)], out: dir[n - 2] })
  return faces
}

const RAMP: [number, number, number][] = [[47, 27, 16], [122, 74, 36], [205, 146, 74], [255, 229, 176]]

/** A face's colour: bronze under a light from the upper left. */
export function faceColor(out: P): string {
  const lit = (out[0] * -0.5 + out[1] * -0.866 + 1) / 2
  const f = Math.min(0.999, lit) * (RAMP.length - 1)
  const i = Math.floor(f)
  return `#${RAMP[i].map((c, j) => Math.round(c + (RAMP[i + 1][j] - c) * (f - i)).toString(16).padStart(2, '0')).join('')}`
}

const path = (c: P[]) => `M${c.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`

/** The letters this file can cut. */
export const canCarve = (word: string) => [...word].every((c) => c in GLYPHS)

/** One word as SVG text: `svg` the carved letters, `shape` only their outline (a mask for the glint). */
export function carve(word: string): { svg: string; shape: string; width: number } {
  let x = 4
  let faces = ''
  let all = ''
  for (const letter of word) {
    const g = GLYPHS[letter]
    if (!g) throw new Error(`no letter ${letter}`)
    for (const stroke of g.strokes) {
      for (const face of facesOf(stroke)) {
        const d = path(face.corners.map((p): P => [p[0] + x, p[1] + 4]))
        const c = faceColor(face.out)
        // (a hair of the same colour closes the seam between two faces)
        faces += `<path d="${d}" fill="${c}" stroke="${c}" stroke-width=".5"/>`
        all += d
      }
    }
    x += g.width + GAP
  }
  const width = x - GAP + 4
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 108"`
  const id = `ebcl-${word.toLowerCase()}`
  return {
    width,
    svg: `${open} aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6de" stop-opacity=".34"/><stop offset=".47" stop-color="#fff" stop-opacity="0"/><stop offset=".53" stop-color="#1a0c06" stop-opacity=".34"/><stop offset="1" stop-color="#ff9a4a" stop-opacity=".16"/></linearGradient></defs><path d="${all}" fill="#120a06" stroke="#120a06" stroke-width="5" stroke-linejoin="round"/>${faces}<path d="${all}" fill="url(#${id})"/></svg>`,
    shape: `${open}><path d="${all}"/></svg>`,
  }
}
