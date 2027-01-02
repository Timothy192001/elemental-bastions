// Cloth and hair that answer the stride and the cast (src/features/astra-cloth-robe-secondary-motion): on a skeleton named
// as character-forge's fighters are, it trails a run, flicks off each thigh, swings past the body at a stop and settles,
// is thrown open by a cast in each element's own way, never moves a leg, never turns cloth into a leg, gives every bone
// back exactly, swings alike at any frame rate and leaves next to nothing behind a tick.
import { readFileSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { CharacterFlair } from '../src/character/flair.ts'
import { BaseHero } from '../src/bases/hero/index.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { Drape, type DrapeInput } from '../src/features/astra-cloth-robe-secondary-motion/drape.ts'
import { CAST, PIECES, Spring, SPRINGS, castEnvelope, elementOf, pieceOf, placeOf, type ElementName } from '../src/features/astra-cloth-robe-secondary-motion/rules.ts'
import plugin from '../src/features/astra-cloth-robe-secondary-motion/register.ts'

const DEG = 180 / Math.PI

interface Body {
  figure: THREE.Group
  root: THREE.Group
  bone: Record<string, THREE.Bone>
  legs: THREE.Bone[]
  /** pose the body as the game would for time `t` running at `speed` (the figure moved by the caller) */
  pose(t: number, speed: number): void
}

/** A skeleton with the names (and about the sizes) of character-forge's fighters: feet at the origin, facing +z. */
function body(): Body {
  const figure = new THREE.Group()
  const root = new THREE.Group()
  figure.add(root)
  const bone: Record<string, THREE.Bone> = {}
  const add = (name: string, parent: THREE.Object3D, x: number, y: number, z: number, cloth?: string): THREE.Bone => {
    const b = new THREE.Bone()
    b.name = name
    b.position.set(x, y, z)
    if (cloth) b.userData.cloth = { kind: cloth, side: 1 }
    parent.add(b)
    bone[name] = b
    return b
  }
  const pelvis = add('pelvis', root, 0, 0.97, 0)
  for (const [s, x] of [['l', 0.11], ['r', -0.11]] as const) {
    const thigh = add(`thigh_${s}`, pelvis, x, -0.02, -0.04)
    const calf = add(`calf_${s}`, thigh, 0, -0.43, 0)
    add(`foot_${s}`, calf, 0, -0.43, 0)
    add(`skirt_front_${s}`, thigh, 0, -0.05, 0.12)
    add(`skirt_back_${s}`, thigh, 0, -0.05, -0.12)
    add(`hem_front_${s}`, calf, 0, 0, 0.12)
    add(`hem_back_${s}`, calf, 0, 0, -0.14)
    // cloth-bones.ts's twins: the coat's lies flat under the robe's solver, the sash's swings
    add(`skirt_thigh_${s}`, thigh, 0, 0, 0, 'skirt')
    add(`sash_skirt_front_${s}`, bone[`skirt_front_${s}`], 0, -0.1, 0.02, 'sash')
  }
  const spine = add('spine_03', pelvis, 0, 0.42, 0)
  const head = add('Head', spine, 0, 0.3, 0)
  add('hood', head, 0, 0, -0.06)
  add('hair_sway', head, 0, 0.05, -0.06)
  for (const [s, x] of [['l', 0.18], ['r', -0.18]] as const) {
    const arm = add(`upperarm_${s}`, spine, x, 0.12, 0)
    add(`sleeve_${s}`, arm, Math.sign(x) * 0.12, 0, 0)
  }
  const bones = Object.values(bone)
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
  root.add(mesh)
  root.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))
  const legs = ['thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r'].map((n) => bone[n])
  const cloth = Object.values(bone).filter((b) => pieceOf(b.name, (b.userData.cloth as { kind?: string } | undefined)?.kind ?? null))
  return {
    figure, root, bone, legs,
    pose(t, speed) {
      // a stride of 1.35 m a step at a jog / sprint: the thighs swing ±(0.15 + 0.12 v) rad, the hips bob twice a stride
      const hz = speed > 0.05 ? 0.9 + speed * 0.17 : 0
      const swing = speed > 0.05 ? 0.15 + speed * 0.12 : 0
      const ph = 2 * Math.PI * hz * t
      bone.thigh_l.rotation.set(-swing * Math.sin(ph), 0, 0)
      bone.thigh_r.rotation.set(swing * Math.sin(ph), 0, 0)
      bone.calf_l.rotation.set(Math.max(0, swing * 1.2 * Math.sin(ph + 1.2)), 0, 0)
      bone.calf_r.rotation.set(Math.max(0, -swing * 1.2 * Math.sin(ph + 1.2)), 0, 0)
      pelvis.position.y = 0.97 - (speed > 0.05 ? 0.03 * Math.abs(Math.sin(ph)) : 0)
      // the clip writes the cloth as it rests on this body (motion-body.ts), but not the hair's own bone
      for (const b of cloth) if (b.name !== 'hair_sway') b.quaternion.identity()
      root.updateMatrixWorld(true)
    },
  }
}

const input = (o: Partial<DrapeInput> = {}): DrapeInput => ({ dt: 1 / 60, element: 'air', casting: false, holding: false, blow: -1, serial: -1, calm: false, fine: true, ...o })

/** How far a piece is turned now, degrees. */
const offOf = (d: Drape, name: string): number => d.offOf(name) * DEG

interface Run {
  /** degrees per frame, of each name asked */
  seen: Record<string, number[]>
  drag: number[]
  legsMoved: number
  d: Drape
  b: Body
}

/** Runs a body through `plan(t)` (speed m/s, and what is cast) at `fps`, as the game would: posed, then the layer. */
function drive(seconds: number, fps: number, plan: (t: number) => { speed: number; cast?: boolean; element?: ElementName; calm?: boolean; hold?: boolean; serial?: number }, names: string[]): Run {
  const b = body()
  const d = Drape.find(b.root)!
  const seen: Record<string, number[]> = Object.fromEntries(names.map((n) => [n, []]))
  const drag: number[] = []
  let x = 0
  let legsMoved = 0
  const legsBefore = b.legs.map(() => new THREE.Quaternion())
  const dt = 1 / fps
  for (let f = 1; f <= Math.round(seconds * fps); f++) {
    const t = f * dt
    // (what the frame from t - dt to t was: asked at its middle, so a stop or a cast falls in the same frame at any rate)
    const p = plan(t - dt / 2)
    d.lift()
    x += p.speed * dt
    b.figure.position.z = x
    b.pose(t, p.speed)
    b.figure.updateMatrixWorld(true)
    b.legs.forEach((l, i) => legsBefore[i].copy(l.quaternion))
    d.step(input({ dt, casting: !!p.cast, element: p.element ?? 'air', calm: !!p.calm, holding: !!p.hold, serial: p.serial ?? -1 }))
    b.legs.forEach((l, i) => { if (!l.quaternion.equals(legsBefore[i])) legsMoved++ })
    for (const n of names) seen[n].push(offOf(d, n))
    drag.push(d.state.drag)
  }
  return { seen, drag, legsMoved, d, b }
}

const max = (a: number[]): number => a.reduce((m, x) => Math.max(m, x), -Infinity)
const min = (a: number[]): number => a.reduce((m, x) => Math.min(m, x), Infinity)

describe('Cloth and hair that answer the stride and the cast', () => {
  it('finds the coat, hems, sash, sleeves, hood and hair, and never a leg or the coat twins', () => {
    const b = body()
    const d = Drape.find(b.root)!
    const names = d.pieces.map((p) => p.bone.name).sort()
    expect(names).toEqual([
      'hair_sway', 'hem_back_l', 'hem_back_r', 'hem_front_l', 'hem_front_r', 'hood', 'sash_skirt_front_l', 'sash_skirt_front_r',
      'skirt_back_l', 'skirt_back_r', 'skirt_front_l', 'skirt_front_r', 'sleeve_l', 'sleeve_r',
    ])
    expect(d.pieces.find((p) => p.bone.name === 'sash_skirt_front_r')!.side).toBe(-1)
    expect(pieceOf('thigh_l', null)).toBeNull()
    expect(pieceOf('calf_r', null)).toBeNull()
    expect(pieceOf('skirt_thigh_l', 'skirt')).toBeNull()
    expect(placeOf('skirt_back_r').place).toBeLessThan(0)
    expect(elementOf('stone')).toBe('earth')
    expect(elementOf('tide')).toBe('water')
    // a body with nothing loose is left alone
    const bare = new THREE.Group()
    const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
    const p = new THREE.Bone()
    p.name = 'pelvis'
    bare.add(p, m)
    m.bind(new THREE.Skeleton([p]))
    expect(Drape.find(bare)).toBeNull()
  })

  it('stands still when the body does: nothing creeps, nothing piles up', () => {
    const r = drive(10, 60, () => ({ speed: 0 }), ['hem_front_l', 'hair_sway', 'sash_skirt_front_l'])
    for (const n of Object.keys(r.seen)) expect(max(r.seen[n].slice(60))).toBeLessThan(0.05)
    // the hair's bone is written by nobody: after ten seconds it is still exactly where it was cut
    r.d.lift()
    expect(r.b.bone.hair_sway.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6)
  })

  it('trails a sprint, flicks with the stride, swings past at the stop and settles', () => {
    // a sprint for 2.5 s, then a dead stop
    const r = drive(5, 60, (t) => ({ speed: t < 2.5 ? 5.2 : 0 }), ['hem_front_l', 'hem_back_l', 'hem_back_r', 'skirt_back_l', 'hair_sway', 'sash_skirt_front_l'])
    const run = (n: string): number[] => r.seen[n].slice(60, 150)
    // visible, but a robe: the hem behind 5-17 degrees off the pose it was given, the sash more, the hair streaming
    expect(max(run('hem_back_l'))).toBeGreaterThan(5)
    expect(max(run('hem_back_l'))).toBeLessThan(PIECES.hem.most * DEG + 1e-6)
    expect(max(run('sash_skirt_front_l'))).toBeGreaterThan(max(run('skirt_back_l')))
    expect(max(run('hair_sway'))).toBeGreaterThan(3)
    // the stride: the hem's swing rises and falls with the legs, not a fixed lean
    const hem = run('hem_back_l')
    expect(max(hem) - min(hem)).toBeGreaterThan(1.5)
    // the left and right hems are out of step, as the legs are
    let apart = 0
    for (let i = 0; i < hem.length; i++) apart = Math.max(apart, Math.abs(hem[i] - run('hem_back_r')[i]))
    expect(apart).toBeGreaterThan(1)
    // the stop swings the coat forward past the body (the drag spring goes below nought) and it settles in about 1.5 s
    const stop = r.drag.slice(150)
    expect(min(stop.slice(0, 60))).toBeLessThan(-0.5)
    expect(Math.abs(stop[stop.length - 1])).toBeLessThan(0.08)
    expect(max(r.seen.hem_back_l.slice(-30))).toBeLessThan(1.2)
    // the legs are only ever read
    expect(r.legsMoved).toBe(0)
  })

  it('a match’s sprint, nearly twice the Base’s, trails a little further and still swings, never pinned at its limit', () => {
    const names = ['hem_back_l', 'skirt_back_l', 'sash_skirt_front_l']
    const base = drive(3, 60, () => ({ speed: 5.15 }), names)
    const match = drive(3, 60, () => ({ speed: 9.8 }), names)
    for (const n of names) {
      const piece = base.d.pieces.find((p) => p.bone.name === n)!
      const cap = piece.tune.most * DEG
      const b = base.seen[n].slice(60)
      const m = match.seen[n].slice(60)
      // further, not twice as far
      expect(max(m)).toBeGreaterThan(max(b))
      expect(max(m)).toBeLessThan(max(b) * 1.8)
      // under its limit, and seldom near it: the stride's swing still shows
      expect(max(m)).toBeLessThan(cap * 0.97)
      expect(m.filter((x) => x > cap * 0.9).length / m.length).toBeLessThan(0.15)
      expect(max(m) - min(m)).toBeGreaterThan(1.5)
    }
    expect(match.legsMoved).toBe(0)
  })

  it('a move that follows another at once throws the cloth again', () => {
    const one = drive(1.6, 60, (t) => ({ speed: 0, cast: t > 0.2 && t < 1.4, element: 'fire', serial: 1 }), ['hem_front_l'])
    const two = drive(1.6, 60, (t) => ({ speed: 0, cast: t > 0.2 && t < 1.4, element: 'fire', serial: t < 0.8 ? 1 : 2 }), ['hem_front_l'])
    const after = (r: Run): number => max(r.seen.hem_front_l.slice(48, 84))
    expect(after(two)).toBeGreaterThan(after(one) + 0.5)
    // the same move held on is one throw, not one a frame
    expect(max(one.seen.hem_front_l.slice(60))).toBeLessThan(max(one.seen.hem_front_l.slice(12, 60)))
  })

  it('never turns cloth into the legs, even at a sprint’s knee drive', () => {
    const b = body()
    const d = Drape.find(b.root)!
    const tip = new THREE.Vector3()
    const was = new THREE.Vector3()
    const out = new THREE.Vector3()
    let worst = 0
    let x = 0
    for (let f = 1; f <= 400; f++) {
      const t = f / 60
      d.lift()
      x += (7 / 60)
      b.figure.position.z = x
      b.pose(t, 7)
      b.figure.updateMatrixWorld(true)
      d.step(input({ casting: f % 90 === 0, element: 'air' }))
      for (const p of d.pieces) {
        if (p.kind !== 'skirt' && p.kind !== 'hem') continue
        // the panel's loose end, 0.3 m down from its bone, with our turn and without it
        p.bone.updateMatrixWorld(true)
        tip.set(0, -0.3, 0).applyMatrix4(p.bone.matrixWorld)
        const shown = p.bone.quaternion.clone()
        p.bone.quaternion.copy(p.given)
        p.bone.updateMatrixWorld(true)
        was.set(0, -0.3, 0).applyMatrix4(p.bone.matrixWorld)
        p.bone.quaternion.copy(shown)
        p.bone.updateMatrixWorld(true)
        out.set(Math.sin(p.place), 0, Math.cos(p.place))
        // (how far it went in towards the body's middle)
        worst = Math.max(worst, -tip.sub(was).dot(out))
      }
    }
    // at most a touch: the inward limit of a hem on a 0.3 m arm
    expect(worst).toBeLessThan(0.3 * PIECES.hem.inward + 0.002)
  })

  it('a cast throws the cloth open in each element’s own way, and calm motion keeps it small', () => {
    const cast = (element: ElementName, calm = false): Run =>
      drive(2.2, 60, (t) => ({ speed: 0, cast: t > 0.3 && t < 0.9, element, calm }), ['hem_front_l', 'hem_back_r', 'hair_sway', 'sleeve_l'])
    const peak: Record<string, number> = {}
    for (const el of ['fire', 'water', 'earth', 'air'] as const) {
      const r = cast(el)
      peak[el] = max(r.seen.hem_front_l)
      expect(peak[el]).toBeGreaterThan(2)
      expect(max(r.seen.hair_sway)).toBeGreaterThan(1)
      // and it is over a second or two later
      expect(max(r.seen.hem_front_l.slice(-12))).toBeLessThan(0.6)
    }
    expect(peak.air).toBeGreaterThan(peak.earth * 1.6)
    expect(peak.fire).toBeGreaterThan(peak.earth)
    const quiet = cast('air', true)
    expect(max(quiet.seen.hem_front_l)).toBeLessThan(peak.air * 0.4)
    // the envelope fades to nothing, never a cut
    expect(castEnvelope(CAST.water.time - 0.01, CAST.water)).toBeLessThan(0.001)
    expect(castEnvelope(0.1, CAST.water)).toBeGreaterThan(0.6)
  })

  it('swings alike at 30, 60 and 120 frames a second', () => {
    const plan = (t: number) => ({ speed: t < 1.6 ? 4.5 : 0, cast: t > 2 && t < 2.4, element: 'water' as const })
    // what a person sees: how far it trails in the run, how far past it swings at the stop, the cast's throw, the rest
    const at = (fps: number): number[] => {
      const r = drive(3.6, fps, plan, ['hem_back_l', 'hem_front_l'])
      // (the frame that ends at t)
      const s = (t: number): number => Math.round(t * fps) - 1
      const hem = r.seen.hem_front_l
      return [max(r.drag.slice(s(0.8), s(1.6))), min(r.drag.slice(s(1.6), s(2.4))), max(hem.slice(s(2), s(2.8))), r.drag[r.drag.length - 1]]
    }
    const a60 = at(60)
    console.info([30, 60, 120].map((f) => at(f).map((x) => x.toFixed(2)).join(" ")).join(" / "))
    for (const fps of [30, 120]) at(fps).forEach((x, i) => expect(Math.abs(x - a60[i])).toBeLessThan(0.1 * Math.abs(a60[i]) + 0.1))
    // the spring itself: one second of a 1.35 Hz swing, stepped finely or coarsely, ends in the same place
    const s1 = new Spring(SPRINGS.drag)
    const s2 = new Spring(SPRINGS.drag)
    for (let i = 0; i < 120; i++) s1.step(1, 1 / 120)
    for (let i = 0; i < 360; i++) s2.step(1, 1 / 360)
    expect(Math.abs(s1.x - s2.x)).toBeLessThan(0.03)
  })

  it('gives every bone back exactly, and does not keep what the game wrote since', () => {
    const b = body()
    const d = Drape.find(b.root)!
    let x = 0
    for (let f = 1; f <= 120; f++) {
      d.lift()
      x += 5 / 60
      b.figure.position.z = x
      b.pose(f / 60, 5)
      b.figure.updateMatrixWorld(true)
      d.step(input())
    }
    const hem = b.bone.hem_back_l
    expect(hem.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(0.02)
    d.release()
    expect(hem.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6)
    // a pose written after us stays as written
    d.step(input())
    const mine = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0, 0))
    b.bone.skirt_front_l.quaternion.copy(mine)
    d.lift()
    expect(b.bone.skirt_front_l.quaternion.angleTo(mine)).toBeLessThan(1e-9)
  })

  it('leaves far less than 2,000 bytes a tick', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const b = body()
    const d = Drape.find(b.root)!
    const o = input()
    const { thigh_l: tl, thigh_r: tr, calf_l: cl, calf_r: cr } = b.bone
    let f = 0
    // (a lean stand-in for the game's pose, so that what is counted is the layer's)
    const run = (n: number, layer: boolean): void => {
      for (let i = 0; i < n; i++) {
        f++
        if (layer) d.lift()
        b.figure.position.z += 5 / 60
        tl.rotation.x = Math.sin(f * 0.33) * 0.7
        tr.rotation.x = -tl.rotation.x
        cl.rotation.x = Math.max(0, Math.sin(f * 0.33 + 1.2))
        cr.rotation.x = Math.max(0, -Math.sin(f * 0.33 + 1.2))
        b.figure.updateMatrixWorld(true)
        o.casting = f % 50 < 20
        o.element = f % 200 < 100 ? 'fire' : 'air'
        if (layer) d.step(o)
      }
    }
    const per = (layer: boolean): number => {
      run(6000, layer)
      let least = Infinity
      for (let k = 0; k < 4; k++) {
        gc()
        const was = process.memoryUsage().heapUsed
        run(2000, layer)
        least = Math.min(least, (process.memoryUsage().heapUsed - was) / 2000)
      }
      return least
    }
    const bare = per(false)
    const all = per(true)
    console.info(`${(all - bare).toFixed(0)} bytes a tick for the layer (${all.toFixed(0)} with the stand-in pose, ${bare.toFixed(0)} without the layer)`)
    expect(all - bare).toBeLessThan(2000)
    expect(all).toBeLessThan(2000)
  })

  it('wraps the game’s two posing steps while mounted, the player first, and gives them back', () => {
    const flair = CharacterFlair.prototype
    const hero = BaseHero.prototype
    const before = { body: flair.body, update: hero.update, dispose: hero.dispose }
    // (the game's own step stands in: it poses the body as `pose` does)
    const b = body()
    let t = 0
    const posed = function (this: CharacterFlair, _cap: unknown, _el: unknown, dt: number): void {
      // (as the game's: a step of nought poses nothing)
      if (!(dt > 0)) return
      t += dt
      b.figure.position.z += 5 * dt
      b.pose(t, 5)
      b.figure.updateMatrixWorld(true)
    }
    flair.body = posed
    try {
      const state = { mode: 'duel', phase: 'play' }
      const camera = new THREE.PerspectiveCamera()
      const ctx = {
        get mode() { return state.mode },
        get phase() { return state.phase },
        camera,
        player: () => ({ x: b.figure.position.x, y: 0, z: b.figure.position.z, yaw: 0, hp: 1, maxHp: 1 }),
        hook: () => ({ tier: 'medium' }),
      } as unknown as FeatureContext
      const off = plugin.mount!(ctx) as () => void
      expect(flair.body).not.toBe(posed)
      expect(hero.update).not.toBe(before.update)
      const cap = { root: b.root, animator: { lite: false, motion: { casting: false } }, lod: { level: 0 } }
      const s = makeCaptainState()
      let turned = 0
      for (let i = 0; i < 90; i++) {
        plugin.update!(ctx, 1 / 60)
        flair.body.call({} as CharacterFlair, cap as never, 'air', 1 / 60, s, 0)
        // (the most over the last half second: the stride takes the hem through nought twice a stride)
        if (i >= 60) turned = Math.max(turned, b.bone.hem_back_l.quaternion.angleTo(new THREE.Quaternion()))
      }
      const sway = plugin.sway!
      expect(sway.drapes.size).toBe(1)
      expect(sway.most).toBe(2)
      expect(turned).toBeGreaterThan(0.02)
      // a paused frame keeps what was shown
      const shown = b.bone.hem_back_l.quaternion.clone()
      flair.body.call({} as CharacterFlair, cap as never, 'air', 0, s, 0)
      expect(b.bone.hem_back_l.quaternion.equals(shown)).toBe(true)
      // the city and its screens are BaseHero's: a match body there is left alone
      plugin.onModeChange!(ctx, 'city')
      expect(sway.drapes.size).toBe(0)
      off()
      expect(flair.body).toBe(posed)
      expect(hero.update).toBe(before.update)
      expect(hero.dispose).toBe(before.dispose)
      expect(plugin.sway).toBeNull()
    } finally {
      flair.body = before.body
    }
  })

  it('names nothing it must not', () => {
    // (the words are put together here, so that this file does not hold them either)
    const banned = new RegExp(['ava' + 'tar', 'be' + 'nd'].join('|'), 'i')
    const dir = 'src/features/astra-cloth-robe-secondary-motion/'
    for (const f of ['register.ts', 'drape.ts', 'rules.ts', 'README.md', 'lab/check.cjs']) expect(banned.test(readFileSync(dir + f, 'utf8') + f)).toBe(false)
    expect(banned.test(readFileSync('tests/astra-cloth-robe-secondary-motion.vitest.ts', 'utf8'))).toBe(false)
  })
})
