import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Stage3, madeUp, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { isOpen, LANE_IDS } from '../src/bases/siege/field/index.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'
import { EXTRA, extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Dressing } from '../src/features/astra-siege-long-approach-garrison/dressing.ts'
import plugin from '../src/features/astra-siege-long-approach-garrison/register.ts'

const siege = (seed = 7) => new SiegeMatch(madeUp('attacker', 'flame', 'stone', { seed }).options)
const scene = (low = false) => ({
  scene: new THREE.Scene(), tier: () => low ? 'low' : 'high', reduceMotion: () => low,
  heightAt: () => 0, surfaceAt: () => 0,
}) as unknown as Stage3Host

describe('the road from camp', () => {
  it('prepares only attacks before the walk-up and cleans up on exit or a cancelled load', async () => {
    const proto = Stage3.prototype
    const { init, ready, dispose } = proto
    const host = scene()
    const hero = { z: 0 }
    host.hero = () => hero as ReturnType<Stage3Host['hero']>
    proto.init = function () { followersOf(this.match) }
    proto.ready = async () => {}
    proto.dispose = () => {}
    const off = plugin.mount!({} as never) as () => void
    try {
      const home = new Stage3(madeUp('defender', 'stone', 'tide'), host)
      const before = home.spawn.z
      home.init()
      expect(home.spawn.z).toBe(before)
      expect(home.match.bands.has('outwatch-wall')).toBe(false)
      home.dispose()
      for (const cancel of [true, false]) {
        const stage = new Stage3(madeUp('attacker', 'stone', 'gale'), host)
        hero.z = stage.spawn.z
        const z = hero.z
        stage.init()
        expect(stage.spawn.z).toBe(z - EXTRA)
        expect(hero.z).toBe(stage.spawn.z)
        expect(stage.match.bands.has('outwatch-wall')).toBe(true)
        const rock = stage.match.ground.field.obstacles.at(-1)!
        expect(stage.circles().some(c => c.x === rock.a.x && c.z === rock.a.z)).toBe(true)
        const done = stage.ready()
        if (cancel) stage.dispose()
        await done
        if (!cancel) {
          expect(host.scene.getObjectByName('siege-outwatch')).toBeDefined()
          stage.dispose()
        }
        expect(host.scene.children.length).toBe(0)
      }
    } finally {
      off()
      Object.assign(proto, { init, ready, dispose })
    }
  })

  it('moves the actual army, command graph and roads together without moving the fort or other matches', () => {
    const m = siege(), other = siege()
    const f = m.ground.field
    const old = other.ground.field
    const start = m.bands.get('a1')!.proxy.z
    extend(m)
    expect(f.camp.maxZ).toBe(old.camp.maxZ - EXTRA)
    expect(f.wall.faceZ).toBe(old.wall.faceZ)
    expect(f.cover.length - old.cover.length).toBe(2)
    for (const p of f.cover.slice(-2)) {
      expect(isOpen(f, p.x, p.z)).toBe(true)
      expect(isOpen(f, p.x, p.z + 2)).toBe(false)
    }
    for (const id of LANE_IDS) {
      const line = f.lanes[id].line
      expect(line[0].z).toBe(f.camp.maxZ)
      expect(line.slice(1)).toEqual(old.lanes[id].line.slice(1))
      expect(m.commander.nodes.get(id + '-0')!.z).toBe(line[0].z)
      const edge = f.edges.find(e => e.a === id + '-0' && e.b === id + '-1')!
      expect(edge.length).toBeGreaterThan(old.edges.find(e => e.id === edge.id)!.length + 15)
    }
    for (const { q, proxy } of m.bands.values()) if (q.side === 'attack') {
      expect(proxy.z).toBe(start - EXTRA)
      expect(q.members[0].z).toBe(proxy.z)
      expect(q.route[0].z).toBe(proxy.z)
      for (const s of q.members) expect(isOpen(f, s.x, s.z, s.radius)).toBe(true)
    }
    expect(siege().ground.field).toEqual(old)
  })

  it('deploys real, targetable guards in front of the existing lines without spending reserves', () => {
    const m = siege()
    extend(m)
    const before = m.own('defender').total
    const guards = m.view().guards.length
    const w = new Outwatch(m)
    const field = new FieldArmy(m)
    expect(m.view().guards.length).toBe(guards)
    expect(m.own('defender').total).toBe(before + 21 + field.left)
    m.begin()
    const targets = m.heroTargets('attacker')
    for (const p of w.posts) {
      expect(p.z).toBeLessThan(field.units[0].at.z)
      for (const s of p.band.q.members) {
        expect(targets.some(t => t.id === s.id)).toBe(true)
        expect(p.band.bodies.get(s.id)?.levy).toBe(true)
      }
    }
    const s = w.posts[0].band.q.members[0]
    expect(m.strikeAt('attacker', s.id, 999, 0, s.x, s.z - 1)).toBe(true)
    expect(w.info().left).toBe(20)
  })

  it('holds the shield line, sends scouts out and fires on the march before the gate', () => {
    const m = siege()
    extend(m)
    const w = new Outwatch(m)
    const field = new FieldArmy(m)
    const scouts = w.posts[0], wall = w.posts[1]
    m.begin()
    m.hero = { x: scouts.x, z: scouts.z - 12, up: true, yaw: 0 }
    w.step(0)
    expect(scouts.goal.z).toBe(scouts.z)
    w.step(0.05)
    expect(scouts.goal.z).toBe(m.hero.z)
    expect(wall.goal.z).toBe(wall.z)
    m.hero = null
    expect(m.command({ command: 'attack-wall', target: 'gate' }).ok).toBe(true)
    let volley = false, clash = false, passed = false
    for (let i = 0; i < 1800 && m.stage === 'outer'; i++) {
      m.step(0.05)
      w.step(0.05)
      field.step(0.05)
      for (const p of w.posts) for (const k of p.band.bodies.values()) {
        if (k.swing >= 0 && p.role === 'ranged') volley = true
        if (k.swing >= 0 && p.role === 'vanguard') clash = true
      }
      if (m.scene.squads.some(s => s.z > wall.z + 12)) passed = true
      m.events.length = 0
      if (passed && volley && clash) break
    }
    expect({ volley, clash, passed }).toEqual({ volley: true, clash: true, passed: true })
    expect(w.info().left).toBeLessThan(21)
  })

  it('draws in the stage scene, retires gear on death and releases the meshes and hooks', () => {
    const proto = Stage3.prototype
    const originals = [proto.init, proto.ready, proto.draw, proto.dispose]
    const off = plugin.mount!({} as never) as () => void
    expect(proto.init).not.toBe(originals[0])
    off()
    expect([proto.init, proto.ready, proto.draw, proto.dispose]).toEqual(originals)
    const m = siege()
    extend(m)
    const h = scene(true)
    const w = new Outwatch(m)
    const art = new Dressing(h, m, w)
    expect(art.root.parent).toBe(h.scene)
    expect(art.root.children).toHaveLength(4)
    expect(art.root.children[0].castShadow).toBe(false)
    expect(art.root.children[1].renderOrder).toBe(2)
    const shields = art.root.children[2] as THREE.InstancedMesh
    expect(shields.count).toBe(6)
    m.begin()
    const s = w.posts[1].band.q.members[0]
    m.strikeAt('attacker', s.id, 999, 0, s.x, s.z - 1)
    art.update()
    expect(shields.count).toBe(5)
    let freed = 0
    for (const o of art.root.children) (o as THREE.Mesh).geometry.addEventListener('dispose', () => freed++)
    art.dispose()
    expect(freed).toBe(4)
    expect(h.scene.children).toHaveLength(0)
  })

  it('reuses orders and instance buffers on Node 22', () => {
    const m = siege()
    extend(m)
    const w = new Outwatch(m)
    const art = new Dressing(scene(), m, w)
    m.begin()
    m.hero = { x: 0, z: -130, up: true, yaw: 0 }
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        m.hero!.x = (i % 12) - 6
        w.step(0.05)
        art.update()
      }
    }
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    run(3500)
    let least = Infinity
    for (let i = 0; i < 4; i++) {
      gc()
      const before = process.memoryUsage().heapUsed
      run(600)
      least = Math.min(least, (process.memoryUsage().heapUsed - before) / 600)
    }
    console.info('Outer garrison and kit', least.toFixed(1), 'bytes a tick')
    expect(least).toBeLessThan(128)
    art.dispose()
  })
})
