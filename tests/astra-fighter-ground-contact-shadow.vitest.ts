import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BaseHero } from '../src/bases/hero/index.ts'
import { CityWorld } from '../src/bases/integration/city-details/city.ts'
import { newPose, P, FOOT } from '../src/bases/city-details/living-citizens/rig.ts'
import { ContactShadows } from '../src/game/contact-shadow.ts'
import * as settings from '../src/game/settings.ts'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/astra-fighter-ground-contact-shadow/register.ts'
import { SHADE, blobDark, bodyLook, budgetFor, overUnder, reachFade, soleLift, type BodyLook } from '../src/features/astra-fighter-ground-contact-shadow/rules.ts'

const ID = 'astra-fighter-ground-contact-shadow'
const path = `../src/features/${ID}/register.ts`
const modules = import.meta.glob('../src/features/*/register.ts')
const sun = { x: 0.6, y: 0.8, z: 0 }
const camera = new THREE.PerspectiveCamera()
camera.updateMatrixWorld()
const ctx = { scene: new THREE.Scene(), mode: 'menu', camera } as unknown as FeatureContext
let off: (() => void) | undefined
afterEach(() => {
  off?.()
  off = undefined
  ctx.scene.clear()
  vi.restoreAllMocks()
})

const BANNED = ['av' + 'atar', 'be' + 'nd']

function mesh(scene: THREE.Scene): THREE.InstancedMesh {
  return scene.getObjectByName(ID) as THREE.InstancedMesh
}

function mount(mode: string, quality: settings.Settings['quality'] = 'high'): void {
  Object.assign(ctx, { mode })
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), quality })
  off = plugin.mount!(ctx) as () => void
}

/** The game's contact pass as game.ts `contactFor` runs it, on a plane rising 0.2 per metre along x and falling 0.1 along z. */
function arena() {
  const source = new ContactShadows(ctx.scene, true)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const ground = (x: number, z: number): number => 1 + 0.2 * x - 0.1 * z
  function frame(lift: number, people = 1, low = false, heelOnly = 0): void {
    source.begin(camera, sun, low ? 0 : 0.05)
    for (let i = people - 1; i >= 0; i--) {
      const x = i + 0.25
      const fade = source.near(x, 0)
      if (fade <= 0) continue
      source.slope(0.2, -0.1)
      for (let j = 0; j < 2; j++) {
        const u = x + (j ? 0.14 : -0.14)
        const ga = ground(u, -0.03)
        const gb = ground(u, 0.13)
        a.set(u, ga + 0.098 + lift + heelOnly, -0.03)
        b.set(u, gb + 0.025 + lift, 0.13)
        source.boot(a, b, ga, gb, fade, 1)
      }
    }
    source.end()
  }
  return { source, frame, ground }
}

describe('rules', () => {
  it('fades the body shade with height, widening it, and never darker than standing', () => {
    const out: BodyLook = { dark: 0, half: 0, long: 0, soft: 0 }
    let dark = Infinity
    let half = 0
    for (let h = 0; h <= SHADE.body.gone; h += 0.25) {
      bodyLook(h, 1, 0.28, 0.4, out)
      expect(out.dark).toBeLessThanOrEqual(dark + 1e-9)
      expect(out.half).toBeGreaterThanOrEqual(half - 1e-9)
      dark = out.dark
      half = out.half
    }
    expect(bodyLook(0, 1, 0.28, 0.4, out).dark).toBeCloseTo(0.4)
    expect(bodyLook(SHADE.body.gone, 1, 0.28, 0.4, out).dark).toBe(0)
    // round in the air, shaped by the stance on the ground
    bodyLook(2, 1, 0.5, 0.4, out)
    expect(out.half).toBeCloseTo(out.long)
    bodyLook(0, 1, 0.5, 0.4, out)
    expect(out.half).toBeGreaterThan(out.long)
  })

  it('lays only what the game blob lacks, and nothing where it is darker', () => {
    expect(overUnder(0.4, 0.72)).toBe(0)
    const a = overUnder(0.4, blobDark(0, true))
    expect(1 - (1 - a) * (1 - blobDark(0, true))).toBeCloseTo(Math.max(0.4, blobDark(0, true)))
    // a jump: the game's contact blob is gone at 1.2 m, the body's shade is not
    expect(blobDark(1.3, true)).toBe(0)
    expect(overUnder(bodyLook(1.3, 1, 0.3, SHADE.body.field, { dark: 0, half: 0, long: 0, soft: 0 }).dark, 0)).toBeGreaterThan(0.1)
  })

  it('keeps fewer bodies on lower qualities and when no shadow map is drawn', () => {
    expect(budgetFor('high', true)).toBe(8)
    expect(budgetFor('medium', true)).toBe(4)
    expect(budgetFor('auto', true)).toBe(4)
    expect(budgetFor('high', false)).toBe(2)
    expect(reachFade(0)).toBe(1)
    expect(reachFade(16 * 16)).toBe(0)
    expect(reachFade(13.5 * 13.5)).toBeCloseTo(0.5)
    expect(soleLift(-0.01, 0.03)).toBe(0)
    expect(soleLift(0.2, 0.05)).toBe(0.05)
  })
})

describe('the field', () => {
  it('is found, runs in every mode and puts every wrapped method back', async () => {
    expect((await modules[path]() as { default: unknown }).default).toBe(plugin)
    expect(plugin.id).toBe(ID)
    expect(plugin.modes).toBeUndefined()
    const proto = ContactShadows.prototype
    const before = [proto.begin, proto.near, proto.slope, proto.boot, proto.end, proto.clear, CityWorld.prototype.build, CityWorld.prototype.update, BaseHero.prototype.update]
    mount('duel')
    expect(mesh(ctx.scene)).toBeTruthy()
    off!()
    off = undefined
    expect([proto.begin, proto.near, proto.slope, proto.boot, proto.end, proto.clear, CityWorld.prototype.build, CityWorld.prototype.update, BaseHero.prototype.update]).toEqual(before)
    expect(mesh(ctx.scene)).toBeUndefined()
  })

  it('lies on the slope under the boots, heel and toe apart', () => {
    const { frame, ground } = arena()
    mount('duel')
    const m = mesh(ctx.scene)
    const shape = m.geometry.getAttribute('aShape')
    const dark = m.geometry.getAttribute('aDark')
    const e = m.instanceMatrix.array
    frame(0)
    // two penumbras and the body's shade
    expect(m.count).toBe(3)
    // the first sole's middle on the drawn ground, lifted a hair
    expect(e[13] - ground(e[12], e[14])).toBeCloseTo(SHADE.lift, 3)
    // the plane rises with the ground both ways
    expect(e[9] / e[10]).toBeCloseTo(-0.1)
    expect(e[1] / e[0]).toBeCloseTo(0.2)
    // the body's shade under the fighter, on the same plane
    expect(e[2 * 16 + 12]).toBeCloseTo(0.25)
    expect(e[2 * 16 + 13] - ground(0.25, 0)).toBeCloseTo(SHADE.lift, 3)
    const heel = dark.getX(0)
    const toe = dark.getY(0)
    expect(heel).toBeGreaterThan(0.2)
    // the heel comes up first (rolling off the toes): only its end pales
    frame(0, 1, false, 0.09)
    expect(dark.getX(0)).toBeLessThan(heel * 0.5)
    expect(dark.getY(0)).toBeCloseTo(toe)
    // the whole sole a little up: the penumbra opens as it pales
    frame(0)
    const tight = shape.getZ(0)
    frame(0.08)
    expect(shape.getZ(0)).toBeGreaterThan(tight)
    expect(dark.getY(0)).toBeLessThan(toe)
  })

  it('fades and widens with jump and flight height, and is gone past it', () => {
    const { frame, source } = arena()
    mount('duel')
    const m = mesh(ctx.scene)
    const shape = m.geometry.getAttribute('aShape')
    const dark = m.geometry.getAttribute('aDark')
    frame(0)
    const standingHalf = shape.getX(2)
    frame(1.5)
    // the soles are gone, as are the game's own; the body's shade stays, wider
    expect(source.mesh.count).toBe(0)
    expect(m.count).toBe(1)
    const at15 = dark.getX(0)
    expect(at15).toBeGreaterThan(0.05)
    expect(shape.getX(0)).toBeGreaterThan(standingHalf)
    frame(3)
    expect(dark.getX(0)).toBeLessThan(at15)
    frame(SHADE.body.gone + 0.2)
    expect(m.count).toBe(0)
  })

  it('draws the nearest within its budget, by quality and shadow map', () => {
    const { frame } = arena()
    mount('stand')
    const m = mesh(ctx.scene)
    frame(0, 12)
    expect(m.count).toBe(8 * 3)
    // the nearest were kept: none past x = 8
    for (let i = 0; i < m.count; i++) expect(m.instanceMatrix.array[i * 16 + 12]).toBeLessThan(8.5)
    // no shadow map: the game's full blob is under everybody, so only the two nearest soles' penumbras are laid
    frame(0, 12, true)
    expect(m.count).toBe(2 * 2)
    off!()
    mount('stand', 'medium')
    frame(0, 12)
    expect(mesh(ctx.scene).count).toBe(4 * 3)
    plugin.onModeChange!(ctx, 'menu')
    expect(mesh(ctx.scene).count).toBe(0)
  })
})

function base() {
  const scene = new THREE.Scene()
  const ground = (x: number, z: number): number => 2 + 0.1 * x + 0.05 * z
  const figures = Array.from({ length: 10 }, (_, i) => {
    const shown = newPose()
    shown[P.fL] = 0.09
    shown[P.fR] = -0.09
    shown[P.fL + FOOT.y] = shown[P.fR + FOOT.y] = 0.085
    return { away: false, mind: { x: i + 1, z: 0, yaw: 0.2 }, outfit: { height: 1, breadth: 1 }, shown }
  })
  const ring = (x: number, z: number, r: number) => Array.from({ length: 8 }, (_, i) => [x + Math.sin(i * Math.PI / 4) * r, z + Math.cos(i * Math.PI / 4) * r] as const)
  const solids = [
    // a crate, longer along x
    { kind: 'box' as const, minX: 1.7, maxX: 2.3, minZ: 0.8, maxZ: 1.2, height: 0.8 },
    // a barrel
    { kind: 'poly' as const, points: ring(-2, 0, 0.3), height: 1 },
    // a house, a paving slab, a wall without end and a crate too far off: none of them
    { kind: 'box' as const, minX: 4, maxX: 12, minZ: 4, maxZ: 12, height: 5 },
    { kind: 'box' as const, minX: -1, maxX: -0.5, minZ: 3, maxZ: 3.5, height: 0.05 },
    { kind: 'box' as const, minX: -3, maxX: -2.5, minZ: 3, maxZ: 3.5 },
    { kind: 'box' as const, minX: 30, maxX: 30.5, minZ: 0, maxZ: 0.5, height: 1 },
  ]
  const world = Object.assign(Object.create(CityWorld.prototype), {
    scene, quality: 'high', districts: { city: { citizens: { figures, groundAt: () => 0.5 }, solids } }, current: 'city',
    floor: { drawn: ground },
  }) as CityWorld
  const root = new THREE.Group()
  scene.add(root)
  root.updateMatrixWorld()
  const boots = [-0.12, 0.12].map((x) => {
    const foot = new THREE.Bone()
    const ball = new THREE.Bone()
    foot.matrixWorld.makeTranslation(x, ground(x, -0.03) + 0.098, -0.03)
    ball.matrixWorld.makeTranslation(x, ground(x, 0.13) + 0.025, 0.13)
    return { foot, ball }
  })
  const pose = { boots, parts: [] }
  const hero = Object.assign(Object.create(BaseHero.prototype), {
    root, state: { alive: true, groundAt: ground }, captain: { animator: { touching: () => pose, lite: false } },
  }) as BaseHero
  const player = { x: 0, z: 0 }
  // quiet stand-ins for the city's own building and frame, set before mounting so the plugin wraps them in game order
  const build = CityWorld.prototype.build
  const update = CityWorld.prototype.update
  const move = BaseHero.prototype.update
  CityWorld.prototype.build = async () => true
  CityWorld.prototype.update = BaseHero.prototype.update = () => {}
  mount('city')
  const cleanup = off!
  off = () => {
    cleanup()
    CityWorld.prototype.build = build
    CityWorld.prototype.update = update
    BaseHero.prototype.update = move
  }
  void world.build(async () => {})
  function frame(lift: number, people = 10): void {
    for (let i = 0; i < 2; i++) {
      boots[i].foot.matrixWorld.elements[13] = ground(i ? 0.12 : -0.12, -0.03) + 0.098 + lift
      boots[i].ball.matrixWorld.elements[13] = ground(i ? 0.12 : -0.12, 0.13) + 0.025 + lift
    }
    for (let i = 0; i < figures.length; i++) figures[i].away = i >= people
    hero.update(1 / 60)
    world.update(1 / 60, player, camera, ctx.renderer)
  }
  return { scene, frame, figures, root, ground, solids }
}

describe('the walkable Base', () => {
  it('shades the hero on the floor and the townsfolk nearest, with crisp soles of their own', () => {
    const { scene, frame, figures, root, ground, solids } = base()
    const m = mesh(scene)
    expect(m).toBeTruthy()
    frame(0)
    expect(mesh(ctx.scene).count).toBe(0)
    // the hero (two penumbras, body), seven townsfolk (two soles, two penumbras, body) and two props
    expect(m.count).toBe(3 + 7 * 5 + 2)
    const e = m.instanceMatrix.array
    const shape = m.geometry.getAttribute('aShape')
    // the crate lies along x on the drawn floor, its footprint as wide and long as it is
    const crate = 38
    expect(e[crate * 16 + 12]).toBeCloseTo(2)
    expect(e[crate * 16 + 14]).toBeCloseTo(1)
    expect(e[crate * 16 + 13] - ground(2, 1)).toBeCloseTo(SHADE.lift, 3)
    expect(Math.abs(e[crate * 16 + 8])).toBeCloseTo(1)
    expect(shape.getX(crate)).toBeCloseTo(0.2)
    expect(shape.getY(crate)).toBeCloseTo(0.3)
    // the barrel is round
    expect(shape.getX(crate + 1)).toBeCloseTo(shape.getY(crate + 1), 1)
    expect(shape.getX(crate + 1)).toBeGreaterThan(0.26)
    expect(e[13] - ground(e[12], e[14])).toBeCloseTo(SHADE.lift, 3)
    expect(e[3 * 16 + 13]).toBeCloseTo(0.5 + SHADE.lift)
    const dark = m.geometry.getAttribute('aDark')
    // a townsperson's crisp sole is darker than the penumbra round it
    expect(dark.getX(3)).toBeGreaterThan(dark.getX(4))
    // a townsperson lifts a heel: only that end pales
    const toe = dark.getY(3)
    figures[0].shown[P.fL + FOOT.y] += 0.15
    figures[0].shown[P.fL + FOOT.pitch] = 0.6
    frame(0)
    expect(dark.getX(3)).toBeLessThan(0.2)
    expect(dark.getY(3)).toBeLessThan(toe)
    figures[0].shown[P.fL + FOOT.y] = 0.085
    figures[0].shown[P.fL + FOOT.pitch] = 0
    // the hero in a jump: soles gone, the body's shade kept
    frame(1)
    expect(m.count).toBe(1 + 7 * 5 + 2)
    root.visible = false
    solids.length = 0
    frame(0, 0)
    expect(m.count).toBe(0)
    off!()
    off = undefined
    expect(mesh(scene)).toBeUndefined()
  })

  it('lets the city go when its scene is cleared', () => {
    const { scene, frame } = base()
    const m = mesh(scene)
    let gone = 0
    m.geometry.addEventListener('dispose', () => gone++)
    scene.clear()
    expect(gone).toBe(1)
    frame(0)
    expect(m.count).toBe(0)
  })
})

describe('cost', () => {
  setFlagsFromString('--expose-gc')
  const collect = runInNewContext('gc') as () => void
  function measure(frame: (lift: number, people: number) => void, people: number): number {
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) frame((i % 30) * 0.02, people)
    }
    run(4000)
    let best = Infinity
    for (let k = 0; k < 5; k++) {
      collect()
      const before = process.memoryUsage().heapUsed
      run(1000)
      best = Math.min(best, (process.memoryUsage().heapUsed - before) / 1000)
    }
    return best
  }

  it('makes nothing a tick in the Base', () => {
    const { frame } = base()
    const bytes = measure(frame, 10)
    console.info(`Base: ${bytes.toFixed(1)} bytes a tick`)
    // (what is left is the city's own floor function handing back its heights)
    expect(bytes).toBeLessThan(256)
  })

  it('adds nothing a tick to the field contact pass', () => {
    const { frame } = arena()
    // Watching the pass makes V8 compile the pass itself anew, and not always the same way: it then costs up to 760 bytes
    // more a tick, and goes on doing so with the feature gone. So it is held against the pass as it is right after, on the
    // same compiled code. What the feature makes itself is there each time, however often one looks.
    let added = Infinity
    for (let k = 0; k < 4 && !(added < 64); k++) {
      mount('stand')
      const after = measure(frame, 8)
      off!()
      off = undefined
      const without = measure(frame, 8)
      console.info(`Field: ${without.toFixed(1)} bytes a tick without, ${after.toFixed(1)} with`)
      added = Math.min(added, after - without)
    }
    expect(added).toBeLessThan(64)
  }, 40_000)

  it('names nothing it must not', async () => {
    const { readFileSync, readdirSync } = await import('node:fs')
    const dir = `src/features/${ID}`
    const files = [...readdirSync(dir).map((f: string) => `${dir}/${f}`), `tests/${ID}.vitest.ts`]
    for (const f of files) {
      const text = readFileSync(f, 'utf8').toLowerCase()
      for (const w of BANNED) expect(text.includes(w), `${f} has ${w}`).toBe(false)
    }
  })
})
