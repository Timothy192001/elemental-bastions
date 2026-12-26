// What everybody who commands the raid on the walkable city ("Defend") has to know of it each frame, worked out in one
// place: has it moved on, does another screen lie over it, and who still has to wait for the gate. Used by this folder,
// siege-commander-orders, squad-formations and army-march-orders-vfx. Allocates nothing in a frame.
import type { OrderPlan } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'

type Walls = Pick<CityDefense['walls'], 'cannons'>

/** The raid's own seconds. It has no clock to read; a cannon counts the seconds since it fired, and only while the raid moves. */
export class RaidClock {
  /** it moved between the last two looks */
  ran = false
  private at = -1

  /** One look; returns the raid's seconds since the last one. */
  tick(walls: Walls): number {
    const was = this.at
    const now = walls.cannons.list[0]?.since ?? 0
    this.at = now
    this.ran = now !== was
    // (it fired: its count began again)
    return was < 0 ? 0 : now >= was ? now - was : now
  }
}

let screens: HTMLCollectionOf<HTMLElement> | null = null

/** False while a base screen lies over the raid, or it is over. `page`: the wall's own page. */
export function raidShown(page: HTMLElement): boolean {
  if (!page.isConnected || page.hasAttribute('data-off')) return false
  // (a live list: the page is not searched each frame)
  screens ??= document.getElementsByClassName('ebst-root') as HTMLCollectionOf<HTMLElement>
  for (let i = 0; i < screens.length; i++) if (!screens[i].hidden) return false
  return true
}

type Gated = Pick<CityDefense, 'gate'> & { walls: Pick<CityDefense['walls'], 'cannons' | 'garrison' | 'posts' | 'space'> }
interface Led { posts: OrderPlan | null; at: number; free: boolean }
const led = new WeakMap<object, Led>()

/** Whoever is sent out into the field waits behind the gate until it is free: a way looked for while timber or portcullis
 *  still bars it leads round by the back of the city. True: it is free. Done once a tick, whoever asks. */
export function leaveByGate({ gate, walls }: Gated): boolean {
  const at = walls.cannons.list[0]?.since ?? 0
  let l = led.get(walls)
  if (!l) led.set(walls, (l = { posts: null, at: -1, free: false }))
  if (l.at === at && l.posts === walls.posts) return l.free
  l.at = at
  l.posts = walls.posts
  l.free = gate.doorsFree && gate.portcullis.state === 'raised' && walls.space.gateWay
  const { space } = walls
  const { minZ, maxZ } = space.plan.gate
  for (const s of walls.garrison.soldiers) {
    if (s.hp <= 0 || !s.post || s.post.up || s.arrived || s.post.z < maxZ) continue
    // (out already)
    if (s.z > minZ - 0.6 && !space.isUp(s.y)) continue
    s.path = null
    s.retry = l.free ? 0 : 1
  }
  return l.free
}
