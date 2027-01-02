// Where each of the ring's 20 lashings goes: on its post (ropePosts()), at the height the rope meets it (heightAt() +
// ropeDrop(0)), turned to face out of the ring, then raised and sheared so its crossed loops sit on the rope exactly as
// trial-visuals.ts draws it on that post's two spans. The rope is rebuilt here the same way (the same points, the same
// CatmullRom curve and TubeGeometry) and measured where the cords bear on it: a five-sided rope, sloping down into its
// sag and with the ground, so each junction is a little different, and the shared lashing is fitted to each.
import * as THREE from 'three'
import { heightAt } from '../../game/terrain.ts'
import { ropeDrop, ropePosts } from '../../game/trial-field.ts'
import { ROPE, SPAN, flatShare, wrapRadius, type Seat } from './rules.ts'

/** The rope's section where a cord bears on it, on one side of a post: centre and half height over the junction. */
export interface Side {
  m: number
  e: number
}

export interface Junction {
  x: number
  z: number
  /** the rope's junction height (world): the ground under the post + ropeDrop(0) */
  y: number
  /** the post's angle round the ring: the junction's frame faces out of the ring along it */
  yaw: number
  next: Side
  prev: Side
  /** what the instance adds to the shared lashing: a lift, and a slope across the post (m up per m towards the next
   *  post). A shear, not a turn: every cord stays as far from the post's axis as it was built, it only rises on one side
   *  and falls on the other with the rope */
  lift: number
  slope: number
}

export interface Placed {
  seat: Seat
  junctions: Junction[]
}

/** The rope's span from post `a` to post `b`, as trial-visuals.ts builds it. */
function ropeSpan(a: { x: number; z: number }, b: { x: number; z: number }): { tube: THREE.TubeGeometry; curve: THREE.CatmullRomCurve3 } {
  const pts: THREE.Vector3[] = []
  for (let u = 0; u <= 1.0001; u += 0.1) {
    const x = a.x + (b.x - a.x) * u
    const z = a.z + (b.z - a.z) * u
    pts.push(new THREE.Vector3(x, heightAt(x, z) + ropeDrop(u), z))
  }
  const curve = new THREE.CatmullRomCurve3(pts)
  return { tube: new THREE.TubeGeometry(curve, ROPE.segments, ROPE.r, ROPE.sides, false), curve }
}

/** The rope's section `d` m out from the post along a span, between the tube's ring at the post and the next one. */
function sideAt(tube: THREE.TubeGeometry, curve: THREE.CatmullRomCurve3, atEnd: boolean, d: number, y0: number): Side {
  const per = ROPE.sides + 1
  const ring0 = atEnd ? ROPE.segments : 0
  const ring1 = atEnd ? ROPE.segments - 1 : 1
  const c0 = curve.getPointAt(ring0 / ROPE.segments)
  const c1 = curve.getPointAt(ring1 / ROPE.segments)
  const dx = c1.x - c0.x
  const dz = c1.z - c0.z
  const t = d / Math.sqrt(dx * dx + dz * dz)
  const pos = tube.getAttribute('position')
  let top = -Infinity
  let bottom = Infinity
  for (let j = 0; j < ROPE.sides; j++) {
    const y = pos.getY(ring0 * per + j) * (1 - t) + pos.getY(ring1 * per + j) * t - y0
    if (y > top) top = y
    if (y < bottom) bottom = y
  }
  return { m: (top + bottom) / 2, e: (top - bottom) / 2 }
}

/** Every junction on the ring, and the seat the shared lashing is built for (the mean of all 40 sides). */
export function placeJunctions(): Placed {
  const posts = ropePosts()
  const n = posts.length
  const spans = posts.map((p, i) => ropeSpan(p, posts[(i + 1) % n]))
  // first guess at where the cords bear (they do not move far: the rope is near level and the wood barely tapers)
  const guess = wrapRadius(-0.02)
  const raw = posts.map((p, i) => {
    const y = heightAt(p.x, p.z) + ropeDrop(0)
    const yaw = Math.atan2(p.x, p.z)
    // how far out along each span the cord's centre is, on this post's flats
    const dNext = guess * flatShare(yaw + SPAN)
    const dPrev = guess * flatShare(yaw - SPAN)
    const out = spans[i]
    const back = spans[(i - 1 + n) % n]
    return { x: p.x, z: p.z, y, yaw, next: sideAt(out.tube, out.curve, false, dNext, y), prev: sideAt(back.tube, back.curve, true, dPrev, y) }
  })
  for (const s of spans) s.tube.dispose()
  let c = 0
  let e = 0
  for (const j of raw) {
    c += j.next.m + j.prev.m
    e += j.next.e + j.prev.e
  }
  const seat: Seat = { c: c / (2 * n), e: e / (2 * n) }
  const arm = wrapRadius(seat.c) * Math.sin(SPAN)
  const junctions = raw.map((j) => ({
    ...j,
    lift: (j.next.m + j.prev.m) / 2 - seat.c,
    // the next post's side is the frame's +x: up by half the difference there, down by as much on the other
    slope: Math.max(-0.3, Math.min(0.3, (j.next.m - j.prev.m) / (2 * arm))),
  }))
  return { seat, junctions }
}

/** A junction's instance matrix: at its post and height, faced out of the ring, lifted, and sheared onto its rope
 *  (y += slope x in its own frame, then turned by its yaw: the post's axis stays its axis). */
export function junctionMatrix(j: Junction, m: THREE.Matrix4): THREE.Matrix4 {
  const c = Math.cos(j.yaw)
  const s = Math.sin(j.yaw)
  // Ry(yaw) * shear, written out: the frame's x goes to (cos, slope, -sin), its y stays up, its z goes to (sin, 0, cos)
  return m.set(c, 0, s, j.x, j.slope, 1, 0, j.y + j.lift, -s, 0, c, j.z, 0, 0, 0, 1)
}
