import type { Figure, Followers } from '../../bases/integration/stage3/index.ts'
import type { Orders, Party } from './orders.ts'

// Only the optional marching ranks have these buffers. Supply destinations,
// leaving their acceleration, foot cycles, clearance, casualties and kit intact.
interface Ranks extends Followers {
  figures: Figure[]
  goalX: Float32Array
  goalZ: Float32Array
  shape: string
  seconds: number
  active: number
  place(i: number): void
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))

export function guide(orders: Orders, followers: readonly Followers[]): (() => void) | undefined {
  const a = followers.find(f => {
    const r = f as Partial<Ranks>
    return typeof r.place === 'function' && r.goalX instanceof Float32Array && r.goalZ instanceof Float32Array
      && typeof r.seconds === 'number' && typeof r.active === 'number' && !!r.shape
  }) as Ranks | undefined
  if (!a) return
  const m = orders.match
  const field = m.ground.field
  const face = field.wall.faceZ
  const front = new Float64Array(4)
  const offset = new Int16Array(4)
  const seen: (Party['request'])[] = [null, null, null, null]
  const place = a.place
  const own = Object.hasOwn(a, 'place')
  // Four mixed companies, thinned evenly as the native crowd shrinks.
  // Split the central files, giving the outside squads their nearer wing.
  const company = new Uint8Array(a.figures.length)
  const rank = new Uint8Array(a.figures.length)
  const count = new Uint8Array(4)
  for (let i = 0; i < company.length; i += 4) {
    const file = (i >> 2) % 12
    const c = file === 1 || file === 4 || file === 7 ? 3 : file === 2 || file === 5 || file === 8 ? 0
      : file === 0 || file === 6 || file === 10 ? 2 : 1
    for (let k = 0; k < 4; k++) {
      company[i + k] = c
      rank[i + k] = count[c]
    }
    count[c]++
  }

  const advance = (): void => {
    orders.step()
    const list = orders.parties
    const depth = Math.ceil(a.active / 16)
    for (let j = 0; j < list.length; j++) {
      const p = list[j]
      if (p.request !== seen[j]) {
        seen[j] = p.request
        front[j] = field.bounds.minZ
        for (let k = 0; k < a.active; k += 4) {
          if (company[k] === j) front[j] = Math.max(front[j], a.figures[k].z)
        }
      }
      if (!p.lane) { offset[j] = 0; continue }
      let before = 0
      for (let k = 0; k < j; k++) if (list[k].lane === p.lane) before++
      offset[j] = before * depth * 4
      if (p.action === 'hold') continue
      const to = p.lane === 'center' ? field.lanes.center.line[2].z : face - 2.2
      const speed = (p.action === 'charge' ? 6.2 : 5.4) * (a.shape === 'phalanx' ? 0.78 : 1) * a.seconds
      front[j] += clamp(to - front[j], -speed, speed)
    }
  }

  const deploy = a.place = function (i: number) {
    if (m.stage !== 'outer' || m.result) return place.call(a, i)
    if (i === 0) advance()
    const j = company[i]
    const p = orders.parties[j]
    const lane = p.lane
    const hero = m.hero
    const gather = p.action === 'rally' && p.request?.squads && hero?.up
    if (!lane && !gather) return place.call(a, i)
    const tight = a.shape === 'phalanx' || p.action === 'hold'
    const wedge = a.shape === 'wedge'
    const width = tight ? 4 : 8
    const depth = Math.ceil(a.active / 16)
    const slot = offset[j] + rank[i] + (i % 4) * depth
    const file = slot % width
    const across = ((file >> 1) + 0.5) * (file % 2 ? -1 : 1)
    const back = Math.floor(slot / width) * (tight ? 1.08 : 1.42) + (wedge ? Math.abs(across) * 1.52 : 0)
    let z = (gather ? hero.z - 2 : front[j]) - back
    const line = field.lanes[lane === 'gate' || !lane ? 'center' : lane].line
    let k = 1
    while (k + 1 < line.length && z > line[k].z) k++
    const u = line[k - 1], v = line[k]
    let x = (gather ? hero.x : u.x + (v.x - u.x) * clamp((z - u.z) / (v.z - u.z), 0, 1))
      + across * (tight ? 1 : 1.27)
    // Change roads through a link, never aiming straight through a ridge.
    const f = a.figures[i]
    if (Math.abs(f.x - x) > 14 && ((f.x > 14) !== (x > 14) || (f.x < -14) !== (x < -14))) {
      const cross = f.z < face - 48 ? line[1].z : line[3].z
      z = cross + (file - width * 0.5) * 0.65
      if (Math.abs(f.z - z) > 4) x = f.x
    }
    a.goalX[i] = x
    a.goalZ[i] = z
  }
  return () => {
    if (a.place !== deploy) return
    if (own) a.place = place
    else Reflect.deleteProperty(a, 'place')
  }
}
