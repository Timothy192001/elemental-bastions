// Running into a wall at home (src/features/stopped-by-wall): the wall ahead, the walker braking for it at several frame rates, and
// the hero's palms on the stone, on the exported fighters' real skeletons and clips. `npm run test:features`
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { BaseHero } from '../src/bases/hero/index.ts'
import { BaseWalker, WALKER, buildShapes, noInput, type BaseCollider } from '../src/bases/walker/index.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { WallArms } from '../src/features/stopped-by-wall/arms.ts'
import plugin from '../src/features/stopped-by-wall/register.ts'
import { CATCH, Catch, mayRun, wallAhead } from '../src/features/stopped-by-wall/rules.ts'
import { drawnWall } from '../src/features/stopped-by-wall/surface.ts'
import type { FeatureContext } from '../src/features/types.ts'

const TOP = WALKER.speed * WALKER.sprint
const WALL: BaseCollider = { kind: 'box', minX: -8, maxX: 8, minZ: 12, maxZ: 13, height: 6 }
let off: (() => void) | void
const mount = (): void => { off = plugin.mount!({} as FeatureContext) }
afterEach(() => { off?.(); off = undefined })

const walkerOf = (colliders: BaseCollider[]): BaseWalker => new BaseWalker({ colliders, points: [], onInteract() {} })
interface Frame { x: number; z: number; v: number }
function push(w: BaseWalker, seconds: number, x: number, y: number, sprint: boolean, hz = 60, lookX = 0): Frame[] {
  const input = { ...noInput(), moveX: x, moveY: y, sprint, lookX }
  return Array.from({ length: Math.round(seconds * hz) }, () => {
    const { x: ax, z: az } = w.state
    w.update(1 / hz, input)
    // (what the hands do is theirs: nobody after the walker finds another stick than they pushed)
    expect([input.moveX, input.moveY, input.sprint]).toEqual([x, y, sprint])
    return { x: w.state.x, z: w.state.z, v: Math.hypot(w.state.x - ax, w.state.z - az) * hz }
  })
}

describe('the wall ahead', () => {
  const out = { off: 0, nx: 0, nz: 0 }
  it('is found with the way out of it, from every side and whichever way its corners go round', () => {
    const square: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    for (const points of [square, [...square].reverse()]) {
      const shapes = buildShapes([{ kind: 'poly', points }])
      for (const [x, z] of [[0, 3], [0, -3], [3, 0], [-3, 0]]) {
        expect(wallAhead(shapes, x, z, -x / 3, -z / 3, 5, CATCH.low, out)).toBe(true)
        expect([out.off, out.nx, out.nz].map((n) => +n.toFixed(9) + 0)).toEqual([2, x / 3, z / 3])
      }
      // at a slant: `off` is the straight way to it, not the way they run
      expect(wallAhead(shapes, 1.5, 3, -0.6, -0.8, 5, CATCH.low, out)).toBe(true)
      expect(out.off).toBeCloseTo(2, 9)
    }
  })
  it('is none that is too far off, behind, beside or too low', () => {
    const shapes = buildShapes([WALL])
    expect(wallAhead(shapes, 0, 0, 0, 1, 5, CATCH.low, out)).toBe(false)
    expect(wallAhead(shapes, 0, 10, 0, -1, 5, CATCH.low, out)).toBe(false)
    expect(wallAhead(shapes, 9, 10, 0, 1, 5, CATCH.low, out)).toBe(false)
    expect(wallAhead(buildShapes([{ ...WALL, height: 1.1 }]), 0, 10, 0, 1, 5, CATCH.low, out)).toBe(false)
  })
})

describe('the walker', () => {
  it('meets a wall at 2.2 m/s instead of 7.2, where it always stood, at any frame rate', () => {
    for (const hz of [20, 30, 60, 120]) {
      const met = (): { last: number; end: number; when: number; top: number } => {
        const way = push(walkerOf([WALL]), 5, 0, 1, true, hz)
        const at = way.findIndex((f) => f.z > 11.6 - 1e-3)
        return { last: way[at - 1].v, end: way.at(-1)!.z, when: at / hz, top: Math.max(...way.map((f) => f.v)) }
      }
      const was = met()
      mount()
      const now = met()
      expect(was.last).toBeGreaterThan(7)
      expect(now.last).toBeLessThan(3.1)
      expect(now.top).toBeCloseTo(TOP, 2)
      expect(now.end).toBeCloseTo(was.end, 2)
      expect(now.when - was.when).toBeLessThan(0.2)
      off?.()
    }
    expect(mayRun(-1)).toBe(CATCH.touch)
  })

  it('goes to the last digit as before without a wall in the way: along one, past it, at a low one, at a walk', () => {
    const play = (): number[] => {
      const all: number[] = []
      const note = (w: BaseWalker): void => void all.push(w.state.x, w.state.z, w.state.yaw, w.state.pace, w.state.speed)
      const open = walkerOf([])
      for (const [x, y, sprint, look] of [[0, 1, true, 0], [1, 0, true, 3], [0, -1, true, 0], [0.3, 0.4, false, 1], [0, 0, false, 0]] as const) { push(open, 1, x, y, sprint, 60, look); note(open) }
      // almost along the wall, and right against a crate
      const along = walkerOf([{ kind: 'box', minX: 0.5, maxX: 1, minZ: -5, maxZ: 60, height: 6 }]); push(along, 4, 0.12, 0.99, true); note(along)
      const crate = walkerOf([{ ...WALL, height: 1.1 }]); push(crate, 4, 0, 1, true); note(crate)
      const slow = walkerOf([{ ...WALL, minZ: 3, maxZ: 4 }]); push(slow, 3, 0, 1, false); note(slow)
      return all
    }
    const was = play()
    mount()
    expect(play()).toEqual(was)
  })

  it('loses nothing of the way along a wall it runs into at a slant, and turns off at once', () => {
    const slant = (): Frame => push(walkerOf([{ ...WALL, minX: -40, maxX: 40 }]), 3.2, -0.6, 0.8, true).at(-1)!
    const was = slant()
    mount()
    expect(Math.abs(slant().x - was.x)).toBeLessThan(0.45)
    const w = walkerOf([WALL])
    push(w, 2.5, 0, 1, true)
    const z = push(w, 0.4, 0, -1, true).at(-1)!.z
    expect(z).toBeLessThan(11.4)
  })

  it('and the hero are given back', () => {
    const [{ update }, pose] = [BaseWalker.prototype, BaseHero.prototype.update]
    mount()
    expect(BaseWalker.prototype.update).not.toBe(update)
    off!()
    off = undefined
    expect([BaseWalker.prototype.update === update, BaseHero.prototype.update === pose]).toEqual([true, true])
  })
})

describe('the stone', () => {
  it('is found where it is drawn, as three.js finds it, and nothing that swings, is seen through or is hidden', () => {
    const scene = new THREE.Scene()
    const stone = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    const add = (m: THREE.Object3D, x: number, z: number, turn = 0): void => { m.position.set(x, 1.3, z); m.rotation.y = turn; scene.add(m) }
    add(new THREE.Mesh(new THREE.BoxGeometry(6, 3, 0.4), stone), 0, 5, 0.3)
    add(new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 9).toNonIndexed(), stone), 3, 3)
    const many = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 3), stone, 3)
    for (let i = 0; i < 3; i++) many.setMatrixAt(i, new THREE.Matrix4().makeScale(1.4, 1, 0.8).setPosition(-2 + i, 0, 1 + i * 0.3))
    add(many, 0, 2)
    const far = scene.children.slice()
    const glass = new THREE.Mesh(new THREE.BoxGeometry(20, 9, 0.1), new THREE.MeshBasicMaterial({ transparent: true }))
    add(glass, 0, 0.6)
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(20, 9, 0.1), stone)
    hidden.visible = false
    add(hidden, 0, 0.7)
    const me = new THREE.Mesh(new THREE.BoxGeometry(20, 9, 0.1), stone)
    add(me, 0, 0.8)
    scene.updateMatrixWorld(true)
    let found = 0
    for (let x = -4; x <= 4; x += 0.17) for (const slant of [-0.4, 0, 0.3]) {
      const way = new THREE.Vector3(slant, 0, 1).normalize()
      const three = new THREE.Raycaster(new THREE.Vector3(x, 1.2, 0), way, 0, 20).intersectObjects(far, false)[0]?.distance ?? 20
      if (three < 20) found++
      expect(drawnWall(scene, me, x, 1.2, 0, way.x, way.z, 20)).toBeCloseTo(three, 4)
    }
    expect(found).toBeGreaterThan(80)
  })
})

describe('the hero', () => {
  const at = (h: TestHero, n: string): THREE.Vector3 => h.at(n)
  /** a hero who stands 0.4 m from a wall's foot, the wall's drawn face `deep` behind it, turned by `yaw` */
  function stand(name: string, deep: number, yaw: number): { hero: TestHero; arms: WallArms; k: Catch; n: THREE.Vector3; face: (p: THREE.Vector3) => number } {
    const hero = new TestHero(fighter(name), true)
    for (let i = 0; i < 20; i++) hero.frame(0)
    hero.holder.rotation.y = yaw
    const n = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))
    const scene = new THREE.Scene()
    const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 1), new THREE.MeshBasicMaterial())
    wall.rotation.y = yaw
    wall.position.copy(hero.holder.position).addScaledVector(n, -(0.4 + deep + 0.5))
    scene.add(hero.holder, wall)
    scene.updateMatrixWorld(true)
    const k = new Catch()
    Object.assign(k, { nx: n.x, nz: n.z, px: hero.holder.position.x - 0.4 * n.x, pz: hero.holder.position.z - 0.4 * n.z, sx: hero.holder.position.x, sz: hero.holder.position.z, coming: true, up: 1 })
    const arms = WallArms.of(hero.holder)!
    return { hero, arms, k, n, face: (p) => (p.x - k.px) * n.x + (p.z - k.pz) * n.z + deep }
  }

  for (const name of ['fire', 'water', 'earth', 'air']) {
    it(`${name}: both palms flat on the stone, fingers up, elbows down, no limb longer than it is`, () => {
      let least = 9
      for (const deep of [0, 0.1, 0.26]) for (const yaw of [0, 2, -1.2]) {
        const { hero, arms, k, n, face } = stand(name, deep, yaw)
        const long = ['l', 'r'].map((s) => at(hero, `upperarm_${s}`).distanceTo(at(hero, `lowerarm_${s}`)))
        const was = hero.turns()
        arms.lay(hero.holder, k)
        hero.holder.updateMatrixWorld(true)
        const right = new THREE.Vector3(-n.z, 0, n.x)
        for (const [i, s] of (['l', 'r'] as const).entries()) {
          const [upper, lower, hand, middle] = ['upperarm', 'lowerarm', 'hand', 'middle_01'].map((b) => at(hero, `${b}_${s}`))
          expect(face(hand)).toBeGreaterThan(0.045)
          expect(face(hand)).toBeLessThan(0.09)
          expect(Math.abs(face(middle) - face(hand))).toBeLessThan(0.01)
          expect(middle.clone().sub(hand).normalize().y).toBeGreaterThan(0.95)
          expect(lower.y).toBeLessThan((upper.y + hand.y) / 2)
          expect(upper.distanceTo(lower)).toBeCloseTo(long[i], 5)
          // (the left hand on the left: the arms are not crossed)
          expect(right.dot(hand.clone().sub(hero.holder.position)) * (s === 'l' ? 1 : -1)).toBeGreaterThan(0.15)
          // the palm looks at the wall
          const thumb = at(hero, `index_01_${s}`).sub(at(hero, `pinky_01_${s}`))
          const palm = middle.clone().sub(hand).cross(thumb).normalize().multiplyScalar(s === 'l' ? 1 : -1)
          expect(palm.dot(n)).toBeLessThan(-0.95)
        }
        // the face stays out of it
        least = Math.min(least, face(at(hero, 'Head')))
        expect(face(at(hero, 'Head'))).toBeGreaterThan(0.17)
        arms.lift()
        expect(hero.turns()).toEqual(was)
      }
      console.log(name, 'head off the wall', least.toFixed(2))
    })
  }

  it('keeps a hand down where there is no stone for it, and both at a post', () => {
    const { hero, arms, k, n } = stand('fire', 0, 0)
    const wall = hero.holder.parent!.children.find((o) => o !== hero.holder)!
    wall.position.x += 3.05
    wall.updateMatrixWorld(true)
    const was = at(hero, 'hand_r')
    arms.lay(hero.holder, k)
    hero.holder.updateMatrixWorld(true)
    expect(n.z).toBe(-1)
    expect(Number.isNaN(k.back[1])).toBe(true)
    expect(at(hero, 'hand_l').y).toBeGreaterThan(1.1)
    expect(at(hero, 'hand_r').distanceTo(was)).toBeLessThan(0.15)
    arms.lift()
    k.end()
    Object.assign(k, { coming: true, up: 1 })
    wall.position.x += 9
    wall.updateMatrixWorld(true)
    const all = hero.turns()
    arms.lay(hero.holder, k)
    expect(hero.turns()).toEqual(all)
  })

  it('has the hands up as the wall is met, down again within a second, and at once when they walk off', () => {
    const k = new Catch()
    const dt = 1 / 60
    let o = 1.6
    k.coming = true
    const log: number[] = []
    for (let i = 0; i < 70; i++) {
      const v = o > 0.4 ? mayRun(o - 0.4) : 0
      o = Math.max(0.4, o - v * dt)
      k.step(dt, o, v, 0.4)
      if (o === 0.4) log.push(k.eased)
    }
    expect(log[0]).toBeGreaterThan(0.8)
    for (let i = 1; i < log.length; i++) expect(Math.abs(log[i] - log[i - 1])).toBeLessThan(0.16)
    expect(log[59 - (70 - log.length)] ?? 0).toBe(0)
    expect(k.coming).toBe(false)
    Object.assign(k, { up: 1, met: 0.1, coming: true })
    for (let i = 0; i < 11; i++) k.step(dt, 0.6, -2, 0.4)
    expect(k.up).toBe(0)
  })

  it('makes hardly any garbage', () => {
    const { hero, arms, k } = stand('fire', 0.1, 0)
    const shapes = buildShapes(Array.from({ length: 200 }, (_, i): BaseCollider => ({ kind: 'box', minX: i, maxX: i + 0.5, minZ: 2, maxZ: 3 })))
    const out = { off: 0, nx: 0, nz: 0 }
    const go = (n: number): void => {
      for (let i = 0; i < n; i++) {
        wallAhead(shapes, i % 100, 0, 0, 1, 3, CATCH.low, out)
        arms.lay(hero.holder, k)
        arms.lift()
      }
    }
    go(3000)
    let least = Infinity
    for (let r = 0; r < 6; r++) {
      const before = process.memoryUsage().heapUsed
      go(400)
      const got = (process.memoryUsage().heapUsed - before) / 400
      if (got > 0) least = Math.min(least, got)
    }
    console.log(`stopped-by-wall: ${least.toFixed(0)} bytes a tick with the hands on the wall`)
    expect(least).toBeLessThan(1500)
  })
})
