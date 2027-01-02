import { readFileSync } from 'node:fs'
import { Group, Matrix4, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import * as settings from '../src/game/settings.ts'
import { TECH, lobUp } from '../src/game/techniques.ts'
import { TechniqueRunner } from '../src/game/techniques-run.ts'
import expression from '../src/features/astra-dynamic-facial-expressions/register.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import tracking from '../src/features/combat-eye-tracking/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import gaze from '../src/features/stone-toss-gaze/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const { find } = HeroFace, { step } = FaceClock.prototype, { clear } = TechniqueRunner.prototype
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(HeroFace.find).toBe(find)
  expect(FaceClock.prototype.step).toBe(step)
  expect(TechniqueRunner.prototype.clear).toBe(clear)
})

const B = TECH.boulder

function field(root?: HeroFace['root'], quiet = false) {
  const ctx = { mode: 'duel', phase: 'play', paused: false }
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: quiet })
  vi.spyOn(TechniqueRunner.prototype, 'clear').mockImplementation(() => {})
  if (!root) vi.spyOn(HeroFace, 'find').mockImplementation(root => ({ root, clock: new FaceClock(26) }) as HeroFace)
  for (const p of root ? [expression, realism, tracking, gaze] : [gaze]) {
    cleanup.push(p.mount!(ctx as FeatureContext) as () => void)
  }
  const face = HeroFace.find(root ?? new Group(), 26)!
  if (root) cleanup.push(() => face.dispose())
  const me = {
    x: 0, z: 0, alive: true, drawYaw: 0, hipYaw: 0, radius: 0.4, faction: 'fire',
    mv: { vx: 0, vz: 0 }, figure: { anim: { root: face.root } },
  }
  const roster = [me]
  const host = { units: () => roster, foe: (a: string, b: string) => a !== b }
  const rock = { c: { faction: 'earth' }, x: 0.55, y: 2.1, z: 4, vx: 0, vy: -3, vz: -B.speed, flying: true }
  const boulders = [rock]
  TechniqueRunner.prototype.clear.call({ host, boulders } as unknown as TechniqueRunner)
  const state = Object.assign(makeCaptainState(), { foeDist: 6 })
  const tick = (dt = 1 / 60) => face.clock.step(dt, state)
  return { face, me, roster, rock, boulders, state, tick, ctx }
}

it.each([24, 30, 60, 120])('follows the crest and descent, then looks back at %i Hz', hz => {
  const { rock, boulders, face, tick } = field()
  const dt = 1 / hz
  rock.x = 0
  rock.z = 14
  rock.y = 1.6
  rock.vy = lobUp(rock.z, 0.9 - rock.y, B.speed, B.gravity)
  let peak = 0
  while (rock.z > B.size + 0.4 + B.speed * dt) {
    rock.vy -= B.gravity * dt
    rock.y += rock.vy * dt
    rock.z += rock.vz * dt
    if (rock.z < 4) face.clock['nextBlink'] = 0
    const w = tick(dt)
    peak = Math.max(peak, w.pitch)
    expect(face.clock.blinks).toBe(0)
  }
  expect(peak).toBeGreaterThan(0.075)
  expect(face.clock.weights.pitch).toBeLessThan(peak - 0.05)
  boulders.length = 0
  tick(dt)
  expect(face.clock.blinks).toBe(1)
  for (let i = 0; i < hz / 2; i++) tick(dt)
  expect(Math.abs(face.clock.weights.pitch)).toBeLessThan(0.025)
})

it('uses the current body and eases across competing throws without steering the head', () => {
  const { me, roster, rock, boulders, state, tick } = field()
  const other = HeroFace.find(new Group())!
  roster.push({ ...me, x: 8, figure: { anim: { root: other.root } } })
  me.drawYaw = Math.PI / 2
  me.hipYaw = 0.5
  state.twist = -0.5
  Object.assign(rock, { x: 4, z: 0.55, vx: -B.speed, vz: 0 })
  boulders.push({ ...rock, z: -0.55, x: 11 })
  for (let i = 0; i < 10; i++) {
    tick()
    expect(Math.abs(other.clock.step(1 / 60, state).pitch)).toBeLessThan(0.03)
  }
  expect(tick().yaw).toBeLessThan(-0.12)
  boulders.shift()
  boulders[0].x = 4
  expect(tick().yaw).toBeLessThan(0)
  for (let i = 0; i < 10; i++) tick()
  expect(tick().yaw).toBeGreaterThan(0.12)
  expect(state.lookYaw).toBe(0)
  roster[0] = { ...me, x: 8 }
  expect(Math.abs(tick().yaw)).toBeLessThan(0.04)
})

it.each(['lifting', 'friendly', 'behind', 'receding', 'sidestep', 'high', 'dodge', 'guard', 'quiet', 'paused', 'city'])(
  'leaves gaze and spontaneous blinks alone for %s', reason => {
    const { me, rock, face, state, tick, ctx } = field(undefined, reason === 'quiet')
    if (reason === 'lifting') rock.flying = false
    if (reason === 'friendly') rock.c.faction = me.faction
    if (reason === 'behind') me.drawYaw = Math.PI
    if (reason === 'receding') rock.vz = B.speed
    if (reason === 'sidestep') {
      rock.z = 9
      rock.x = 1
      me.mv.vx = -7.2
    }
    if (reason === 'high') rock.y = 6
    if (reason === 'dodge') state.dodging = true
    if (reason === 'guard') state.blocking = true
    if (reason === 'paused') ctx.paused = true
    if (reason === 'city') ctx.mode = 'city'
    face.clock['nextBlink'] = 0
    for (let i = 0; i < 10; i++) expect(Math.abs(tick().pitch)).toBeLessThan(0.025)
    expect(face.clock.blinks).toBe(1)
  },
)

it('preserves a closed blink and hit-stop, then yields to a fresh blow', () => {
  const { face, tick, state } = field()
  face.clock['blinkT'] = 0.075
  const held = { ...tick() }
  expect(held.lid).toBe(1)
  expect(tick(0)).toEqual(held)
  for (let i = 0; i < 18; i++) tick()
  expect(tick().pitch).toBeGreaterThan(0.09)
  state.hits++
  expect(Math.abs(tick().pitch)).toBeLessThan(0.025)
  expect(face.clock.mood).toBe('flinch')
  expect(face.clock.blinks).toBe(1)
})

async function model(name: string) {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const raw = readFileSync('public/models/forge/fighters/' + name + '.glb')
  const { scene: root } = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')
  sculptHero(root)
  keepParts(root, markParts(['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => root.getObjectByName(n) as SkinnedMesh)))
  return root
}

it.each(['air', 'earth', 'fire', 'stone', 'water'])('raises and releases the actual %s eyes', async name => {
  const root = await model(name)
  const { face, state, boulders, ctx, rock } = field(root)
  ctx.mode = 'trial'
  rock.x = 0
  const eyes = root.getObjectByName('Eyes') as SkinnedMesh
  const p = eyes.geometry.attributes.position
  let tip = 0
  for (let i = 1; i < p.count; i++) if (p.getZ(i) > p.getZ(tip)) tip = i
  const rest = p.getY(tip)
  for (let i = 0; i < 12; i++) face.update(1 / 60, state)
  const up = eyes.geometry.attributes.position.getY(tip)
  expect(up - rest).toBeGreaterThan(0.0005)
  boulders.length = 0
  for (let i = 0; i < 30; i++) face.update(1 / 60, state)
  expect(up - eyes.geometry.attributes.position.getY(tip)).toBeGreaterThan(0.0005)
})

it('keeps running motion and the reacting face clock under 6,000 bytes per tick', async () => {
  const root = await model('fire')
  const { state, rock, tick } = field(root)
  const lib = fighter('fire')
  const drive = new MotionDrive(new MotionBody(root, lib.rest, lib))
  const matrix = new Matrix4().elements
  state.speed = 5
  const run = () => {
    for (let i = 0; i < 120; i++) {
      rock.z = 8 - (i % 20) * B.speed / 60
      matrix[14] += state.speed / 60
      drive.follow(matrix, 1 / 60)
      drive.update(1 / 60, state)
      tick()
    }
  }
  for (let i = 0; i < 100; i++) run()
  const samples: number[] = []
  for (let i = 0; i < 33 && samples.length < 11; i++) {
    const before = process.memoryUsage().heapUsed
    run()
    const bytes = process.memoryUsage().heapUsed - before
    if (bytes > 0) samples.push(bytes / 120)
  }
  expect(samples).toHaveLength(11)
  const median = samples.sort((a, b) => a - b)[5]
  console.info('Motion and Boulder Toss gaze', Math.round(median), 'bytes/tick')
  expect(median).toBeLessThan(6000)
}, 60_000)
