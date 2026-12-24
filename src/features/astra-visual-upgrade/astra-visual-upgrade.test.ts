import assert from 'node:assert/strict'
import * as THREE from 'three'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'

class NodeStub {
  children: NodeStub[] = []
  hidden = false
  className = ''
  textContent = ''
  parent?: NodeStub
  classes = new Set<string>()
  values = new Map<string, string>()
  style = { setProperty: (key: string, val: string) => this.values.set(key, val) }
  classList = {
    toggle: (key: string, on: boolean) => on ? this.classes.add(key) : this.classes.delete(key),
    remove: (key: string) => this.classes.delete(key),
  }
  setAttribute(key: string, val: string) { this.values.set(key, val) }
  append(node: NodeStub) { this.children.push(node); node.parent = this }
  prepend(node: NodeStub) { this.children.unshift(node); node.parent = this }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1) }
}
const head = new NodeStub(), menu = new NodeStub()
const prior = Object.getOwnPropertyDescriptor(globalThis, 'document')
Object.defineProperty(globalThis, 'document', { configurable: true, value: {
  head, createElement: () => new NodeStub(), getElementById: (id: string) => id === 'menu' ? menu : null,
} })
const original = THREE.Scene.prototype.onBeforeRender
let el = 'earth'
const ctx = {
  renderer: {}, scene: new THREE.Scene(), element: 'air', mode: 'menu',
  hook(name: string) {
    if (name === 'hubInfo') return { fighter: { el } }
    assert.equal(name, 'cityInfo')
    return { faction: 'stone' }
  },
} as unknown as FeatureContext
const draw = (scene: THREE.Scene, parent: string) => {
  const renderer = { domElement: { closest: (sel: string) => sel === parent } } as unknown as THREE.WebGLRenderer
  scene.onBeforeRender(renderer, scene, new THREE.PerspectiveCamera(), null as never, null as never, null as never)
}
const mode = (name: string) => plugin.onModeChange!(ctx, name)
assert.equal(plugin.id, 'astra-visual-upgrade')
const cleanup = plugin.mount!(ctx)
try {
  mode('menu')
  const back = menu.children[0]
  assert.ok(!back.hidden && menu.classes.has('ebav-open'))
  assert.equal(back.values.get('aria-hidden'), 'true')
  assert.equal(back.values.get('--ebav-city'), 'url("./art/bg-base-wide-realistic.jpg")')
  assert.ok(head.children[0].textContent.includes('pointer-events:none'))
  const title = new THREE.Scene(), table = new THREE.Group()
  const plinth = new THREE.MeshStandardMaterial({ map: new THREE.Texture() })
  const old = plinth.map
  table.add(new THREE.Mesh(new THREE.CylinderGeometry(0.77), plinth))
  title.add(table, new THREE.HemisphereLight())
  draw(title, '.ebhub-stage')
  const stone = plinth.map
  assert.notEqual(stone, old)
  el = 'water'
  const coat = new THREE.MeshPhysicalMaterial({ name: 'coat', map: new THREE.Texture() })
  const compile = coat.onBeforeCompile
  table.add(new THREE.Mesh(new THREE.BoxGeometry(), coat))
  assert.notEqual(plinth.map, stone)
  assert.notEqual(coat.onBeforeCompile, compile)
  mode('city')
  assert.ok(back.hidden && !menu.classes.has('ebav-open'))
  assert.equal(plinth.map, old)
  assert.equal(coat.onBeforeCompile, compile)
  const scene = new THREE.Scene()
  const district = new THREE.Group(), leaf = new THREE.Group()
  district.name = 'outpost'
  leaf.name = 'war-gate-leaf-left'
  const brick = new THREE.MeshStandardMaterial({ name: 'fort-dressed', normalMap: new THREE.Texture(), roughnessMap: new THREE.Texture() })
  const normal = brick.normalMap
  leaf.add(new THREE.Mesh(new THREE.BoxGeometry(), brick))
  district.add(leaf)
  scene.add(district)
  draw(scene, '.other')
  assert.equal(brick.map, null)
  draw(scene, '.ebct-root')
  assert.equal(brick.map, stone)
  assert.notEqual(brick.normalMap, normal)
  assert.ok(leaf.getObjectByName('ebav-gate-boss'))
  const raid = new THREE.Group()
  raid.name = 'city-defense'
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  wall.name = 'wall-defense-stone'
  raid.add(wall)
  scene.add(raid)
  assert.equal(wall.material.map, stone)
  const version = brick.version
  for (let i = 0; i < 120; i++) {
    plugin.update!(ctx, 1 / 60)
    draw(scene, '.ebct-root')
  }
  assert.equal(brick.version, version)
  assert.equal(leaf.children.length, 2)
  raid.removeFromParent()
  assert.equal(wall.material.map, null)
  for (const next of ['visit', 'base', 'duel', 'stand']) {
    mode(next)
    assert.ok(back.hidden)
  }
  assert.equal(leaf.children.length, 1)
  assert.equal(brick.map, null)
  assert.equal(brick.normalMap, normal)
  mode('menu')
  assert.ok(!back.hidden)
} finally {
  cleanup?.()
  if (prior) Object.defineProperty(globalThis, 'document', prior)
  else Reflect.deleteProperty(globalThis, 'document')
}
assert.equal(menu.children.length + head.children.length, 0)
assert.equal(THREE.Scene.prototype.onBeforeRender, original)
console.log('Astra plugin passed menu, city, raid, match and cleanup checks')
