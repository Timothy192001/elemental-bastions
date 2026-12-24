// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/cutscene/cutscene.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { StanceDirector } from '../../../character/stances/director.ts'
import { STANCE } from '../../../character/stances/machine.ts'
import { SiegeCutscene, WALK_UP, armySpots, walkUpTimes, type CutsceneOptions, type SiegeStage } from './index.ts'
import { barHeight } from './overlay.ts'
import { hasBanner, marchLeft, marchSpeed, shotAt, wayTo } from './plan.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`)

// ---- the times ----

for (const [asked, got] of [[undefined, 8], [6, 6], [10, 10], [2, 6], [60, 10], [NaN, 8]] as const) {
  const t = walkUpTimes(asked)
  assert.equal(t.total, got)
  const at = [t.at.march, t.at.banners, t.at.walls, t.at.stance, t.at.behind, t.total]
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= WALK_UP.behind - 1e-9, `shot ${i} of ${got} s is long enough to see`)
  near(t.at.behind - t.at.stance, STANCE.intro, 1e-9, 'the whole ready stance is on screen')
  assert.ok(t.halt > t.at.walls && t.halt < t.at.stance, 'they halt while the camera is at the walls')
  assert.equal(shotAt(0, t), 'march')
  assert.equal(shotAt(t.total, t), 'behind')
  // the distance left is the speed added up
  let walked = 0
  const dt = 1 / 240
  for (let s = 0; s < t.total; s += dt) walked += marchSpeed(s + dt / 2, t) * dt
  near(walked, marchLeft(0, t), 0.01, 'metres walked')
}

// ---- the ranks ----

const stages: SiegeStage[] = [
  { hero: { x: 0, z: -58 }, gate: { x: 0, z: 50 }, wallHeight: 8, turrets: [{ x: 48, y: 11, z: 52 }, { x: 9, y: 11, z: 52 }, { x: -9, y: 11, z: 52 }] },
  { hero: { x: 100, z: 40 }, gate: { x: 60, z: 10 }, wallHeight: 9 },
]
for (const stage of stages) {
  const way = wayTo(stage)
  const spots = armySpots(stage, 30)
  assert.equal(spots.length, 30)
  assert.equal(spots.filter((_, i) => hasBanner(i)).length, 10)
  spots.forEach((p, i) => {
    const dx = p.x - stage.hero.x
    const dz = p.z - stage.hero.z
    assert.ok(dx * way.x + dz * way.z < -2, 'behind the hero')
    assert.ok(Math.abs(dz * way.x - dx * way.z) >= WALK_UP.ranks.lane - 1e-9, 'the lane is free')
    for (const q of spots.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 1.2, 'room for each')
  })
}
assert.equal(armySpots(stages[0], 0).length, 0)

assert.ok(barHeight(844, 390) >= 24 && barHeight(1280, 800) > 100)

// ---- playing it ----

interface Said {
  ends: boolean[]
  page: string[]
  sounds: string[]
  drawn: number
  skip: () => void
  title: string
}
function play(over: Partial<CutsceneOptions> = {}): { cut: SiegeCutscene; o: CutsceneOptions; said: Said; scene: THREE.Scene } {
  const said: Said = { ends: [], page: [], sounds: [], drawn: 0, skip: () => {}, title: '' }
  const scene = new THREE.Scene()
  const dur = { idle: 2, run: 0.7, punch: 0.5, hit: 0.4, death: 1, walk: 1, sprint: 0.6, stumble: 0.5 }
  const o: CutsceneOptions = {
    scene,
    camera: new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 600),
    crowd: { prepare: async () => true, clipLengths: () => dur, add: () => (said.drawn++, true) },
    hero: { x: 0, z: 0, yaw: 0, mv: { vx: 0, vz: 0 }, figure: { ring: new THREE.Object3D(), barGroup: new THREE.Object3D() } },
    faction: 'gale',
    baseName: 'Ember Hold',
    stage: stages[0],
    ground: (x, z) => 2 + Math.sin(x * 0.05) + Math.cos(z * 0.04),
    audio: { event: (k) => void said.sounds.push(k) },
    music: { setMood: (m) => void said.sounds.push(m.tension > 0.55 ? 'war-drums' : 'calm') },
    onEnd: (skipped) => void said.ends.push(skipped),
    overlay: (title, skip) => {
      said.title = title
      said.skip = skip
      return { title: (on) => void (on && !said.page.includes('title') && said.page.push('title')), canSkip: () => void said.page.push('skip'), remove: () => void said.page.push('gone') }
    },
    ...over,
  }
  return { cut: new SiegeCutscene(o), o, said, scene }
}

for (const fps of [20, 60, 120])
  for (const stage of stages)
    for (const reduceMotion of [false, true]) {
      const { cut, o, said, scene } = play({ stage, reduceMotion })
      const way = wayTo(stage)
      const stances = new StanceDirector()
      let struck = -1
      let last = new THREE.Vector3(o.hero.x, 0, o.hero.z)
      let eye = o.camera.position.clone()
      let shot = cut.shot
      const seen = new Set([shot])
      let n = 0
      while (cut.active && n++ < 5000) {
        cut.update(1 / fps)
        cut.draw()
        if (cut.active) assert.ok(!o.hero.figure!.ring!.visible && !o.hero.figure!.barGroup!.visible, 'no markers in the pictures')
        if (stances.look({ count: cut.count, duel: null, over: null })) struck = cut.t
        const at = new THREE.Vector3(o.hero.x, 0, o.hero.z)
        assert.ok(at.distanceTo(last) <= WALK_UP.pace / fps + 1e-6, 'the hero never jumps')
        assert.ok(Math.hypot(o.hero.mv.vx, o.hero.mv.vz) <= WALK_UP.pace + 1e-9)
        last = at
        const c = o.camera.position
        assert.ok(c.y > o.ground(c.x, c.z) + 0.4, `camera over the ground in ${cut.shot}`)
        assert.ok((stage.gate.x - c.x) * way.x + (stage.gate.z - c.z) * way.z > 5, 'and this side of the gate')
        if (cut.shot === shot) assert.ok(c.distanceTo(eye) < 45 / fps, `no jump within ${shot}: ${c.distanceTo(eye) * fps} m/s`)
        shot = cut.shot
        seen.add(shot)
        eye = c.clone()
      }
      near(n / fps, 8, 1 / fps + 1e-6, 'it takes its 8 seconds')
      assert.equal([...seen].join(), 'march,banners,walls,stance,behind')
      near(struck, cut.times.at.stance, 1.01 / fps, 'the ready stance begins with its shot')
      // handed over: where the player starts, at rest, behind the hero, with nothing left behind
      assert.deepEqual(said.ends, [false])
      assert.deepEqual([o.hero.x, o.hero.z, Math.abs(o.hero.mv.vx), Math.abs(o.hero.mv.vz)], [stage.hero.x, stage.hero.z, 0, 0])
      near(o.hero.yaw, way.yaw, 1e-9, 'facing the gate')
      near(Math.hypot(eye.x - stage.hero.x, eye.z - stage.hero.z), WALK_UP.camera.back, 1e-6, 'camera')
      assert.equal(o.camera.fov, 58)
      assert.ok(o.hero.figure!.ring!.visible && o.hero.figure!.barGroup!.visible)
      assert.equal(scene.children.length, 0)
      assert.equal(said.title, 'Siege of Ember Hold')
      assert.deepEqual(said.page, ['skip', 'title', 'gone'])
      assert.deepEqual(said.sounds, ['drums', 'war-drums', 'horn'])
      assert.ok(said.drawn >= 30 * (n - 1), 'thirty soldiers a frame')
      const drawn = said.drawn
      cut.update(1)
      cut.draw()
      said.skip()
      cut.dispose()
      assert.equal(said.ends.length, 1)
      assert.equal(said.drawn, drawn)
    }

// skipping: not in the first second, then at once, into the same end; the game's own camera is where it ends
{
  const { cut, o, said, scene } = play({ gameCamera: (eye, look) => (eye.set(1, 2, 3), void look.set(1, 2, 9)) })
  cut.update(0.9)
  said.skip()
  assert.deepEqual(said.ends, [])
  cut.update(0.2)
  said.skip()
  said.skip()
  assert.deepEqual(said.ends, [true])
  assert.equal(cut.active, false)
  assert.equal(cut.count, 0)
  assert.deepEqual([o.hero.x, o.hero.z, Math.abs(o.hero.mv.vz)], [0, -58, 0])
  assert.deepEqual(o.camera.position.toArray(), [1, 2, 3])
  assert.equal(scene.children.length, 0)
}

// leaving in the middle hands nothing over; one long frame ends it; no army is no trouble
{
  const { cut, said, scene } = play()
  cut.update(2)
  cut.dispose()
  assert.deepEqual(said.ends, [])
  assert.equal(scene.children.length, 0)
  const b = play({ army: [], stage: { ...stages[0], gate: stages[0].hero } })
  b.cut.update(100)
  b.cut.draw()
  assert.deepEqual(b.said.ends, [false])
}

console.log('siege cutscene: ok')
