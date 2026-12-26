// node --experimental-strip-types src/features/astra-combat-realism/astra-combat-realism.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, FACTION_COLORS, toElement } from '../../bases/core/index.ts'
import { CANNON_SHELLS, GarrisonVisuals } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext } from '../types.ts'
import plugin, { Combat } from './register.ts'
import { profiles, relief, Surfaces } from './surfaces.ts'
import { Effects } from './effects.ts'

function compile(m: THREE.Material) {
  const sh = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<THREE.Material['onBeforeCompile']>[0]
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer)
  return sh
}

assert.equal(plugin.id,'astra-combat-realism')
assert.ok(plugin.label && plugin.mount && plugin.onModeChange && plugin.update)
assert.equal(new Set(FACTION_IDS.map(f => profiles[f].plate)).size,4)
assert.equal(new Set(FACTION_IDS.map(f => profiles[f].trim)).size,4)
assert.ok(profiles.tide.rough < profiles.flame.rough && profiles.stone.rough > profiles.gale.rough)
assert.ok(profiles.gale.metal > profiles.stone.metal)

{
  const cache = new Surfaces(), other = relief()
  assert.deepEqual(cache.map.image.data,other.image.data)
  assert.equal(cache.map.wrapS,THREE.RepeatWrapping)
  other.dispose()
  let disposed = 0
  cache.map.addEventListener('dispose',() => disposed++)
  for (const f of FACTION_IDS) {
    const m = new THREE.MeshStandardMaterial()
    const original = () => 'existing'
    let called = 0
    const compileBase = () => { called++ }
    m.onBeforeCompile = compileBase
    m.customProgramCacheKey = original
    cache.apply(m,'company',f)
    cache.apply(m,'company',f)
    const sh = compile(m)
    assert.equal(called,1)
    assert.match(sh.fragmentShader,/acBorder/)
    assert.match(sh.vertexShader,/vAcPos = position/)
    assert.equal(sh.uniforms.acMap.value,cache.map)
    assert.equal(sh.uniforms.acAlloy.value.getHex(),profiles[f].plate)
    assert.equal(sh.uniforms.acFinish.value.y,profiles[f].rough)
    assert.match(m.customProgramCacheKey(),/^existing\|astra-combat/)
    m.dispose()
    assert.equal(m.onBeforeCompile,compileBase)
    assert.equal(m.customProgramCacheKey,original)
  }
  cache.dispose()
  assert.equal(disposed,1)
}

const scene = new THREE.Scene()
let raid: unknown = null
const ctx = {
  scene, mode: 'duel', element: toElement('flame'), paused: false,
  hook(name: string) {
    assert.equal(name,'cityRaid')
    return raid
  },
} as unknown as FeatureContext
const unmount = plugin.mount!(ctx) as () => void
{
  const floor = new THREE.Group(), stone = new THREE.MeshStandardMaterial()
  floor.name = 'ground'
  const ground = new THREE.MeshStandardMaterial()
  const original = ground.onBeforeCompile
  floor.add(new THREE.Mesh(new THREE.PlaneGeometry(),ground))
  const column = new THREE.Mesh(new THREE.CylinderGeometry(),stone)
  column.name = 'arena-stone'
  scene.add(floor,column)
  plugin.onModeChange!(ctx,'duel')
  plugin.update!(ctx,.016)
  const group = scene.getObjectByName(plugin.id)!
  assert.equal(group.children.filter(o => o instanceof THREE.DirectionalLight).length,1)
  assert.equal(group.children.filter(o => o instanceof THREE.PointLight).length,2)
  assert.ok(group.getObjectByName('combat-braziers'))
  assert.match(compile(ground).fragmentShader,/acInlay/)
  assert.match(compile(stone).fragmentShader,/acCrevice/)
  const twist = new THREE.Group(), keep = new THREE.Group(), fighter = new THREE.Group()
  keep.name = 'keep'
  keep.add(new THREE.Object3D(),new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial({color:FACTION_COLORS.tide.accent})))
  twist.add(keep)
  fighter.add(twist)
  scene.add(fighter)
  const coat = new THREE.MeshStandardMaterial({name:'coat'})
  const skin = new THREE.MeshStandardMaterial({name:'face_skin'})
  twist.add(new THREE.Mesh(new THREE.BoxGeometry(),coat),new THREE.Mesh(new THREE.BoxGeometry(),skin))
  assert.equal(compile(coat).uniforms.acAlloy.value.getHex(),profiles.tide.plate)
  assert.ok(!/totalEmissiveRadiance \+=|acFinish\.[xy]/.test(compile(coat).fragmentShader))
  assert.equal(skin.onBeforeCompile,original)

  const shot = new THREE.Group()
  const base = new THREE.ShaderMaterial({ uniforms: {uShell: {value:0}} })
  const core = new THREE.Mesh(new THREE.SphereGeometry(.46),base)
  shot.add(core)
  scene.add(shot)
  assert.notEqual(core.material,base)
  plugin.update!(ctx,.05)
  const light = group.children.find(o => o instanceof THREE.PointLight) as THREE.PointLight
  assert.ok(light.intensity > 0)
  scene.remove(shot)
  assert.equal(core.material,base)
  scene.add(shot)
  plugin.onModeChange!(ctx,'stand')
  assert.equal(core.material,base)
  assert.equal(group.parent,null)
  assert.equal(group.children.length,0)
  assert.equal(ground.onBeforeCompile,original)
  assert.equal(stone.onBeforeCompile,original)
  assert.equal(scene.getObjectByName('combat-braziers'),undefined)
  const crowd = new THREE.Group()
  crowd.name = 'crowd'
  scene.add(crowd)
  const gear = new THREE.MeshStandardMaterial({name:'armour'})
  const a = new THREE.InstancedMesh(new THREE.BoxGeometry(),gear,2)
  a.name = 'crowd-' + toElement('stone') + '-near-armour'
  const b = a.clone()
  b.instanceMatrix = a.instanceMatrix
  crowd.add(a,b)
  plugin.update!(ctx,.03)
  assert.equal(compile(gear).uniforms.acAlloy.value.getHex(),profiles.stone.plate)
  const stamps = scene.getObjectByName('combat-contacts') as THREE.InstancedMesh
  assert.equal(stamps.count,0,'the game grounds its own fighters and crowds')
  plugin.onModeChange!(ctx,'menu')
  assert.equal(gear.onBeforeCompile,original)
  assert.equal(coat.onBeforeCompile,original)
  scene.clear()
}

{
  const city = new THREE.Scene(), group = new THREE.Group(), shots = new THREE.Group()
  group.name = 'city-defense'
  shots.name = 'wall-defense-shots'
  const defenders = new GarrisonVisuals('flame',4), attackers = new GarrisonVisuals('tide',4)
  const body = attackers.group.children[0] as THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>
  body.setMatrixAt(0,new THREE.Matrix4().makeTranslation(3,2,7))
  body.count = 1
  const before = body.material.onBeforeCompile
  const flat = new THREE.MeshBasicMaterial()
  const ball = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,2),flat,4)
  shots.add(ball)
  const ram = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({name:'raid-ram'}),2)
  ram.name = 'raid-ram-shed'
  ram.setMatrixAt(0,new THREE.Matrix4().makeTranslation(5,0,9))
  ram.count = 1
  group.add(defenders.group,attackers.group,shots,ram)
  city.add(group)
  const cityCtx = {...ctx,mode:'city'}
  plugin.onModeChange!(cityCtx,'city')
  assert.equal(city.getObjectByName(plugin.id),undefined)
  const spec = CANNON_SHELLS.flame
  const flying = [{spec,p:{x:3,y:5,z:6},v:{x:0,y:0,z:10}}]
  const impacts: unknown[] = []
  raid = {group,walls:{faction:'flame',shots:{flying,impacts}}}
  plugin.update!(cityCtx,.04)
  assert.equal(scene.children.length,0)
  const groupFx = city.getObjectByName(plugin.id)!
  assert.ok(groupFx)
  assert.equal(compile(body.material).uniforms.acAlloy.value.getHex(),profiles.tide.plate)
  assert.notEqual(ball.material,flat)
  const shadows = city.getObjectByName('combat-contacts') as THREE.InstancedMesh
  assert.equal(shadows.count,1,'the ram; the soldiers have theirs from world-realism-v2')
  assert.equal(shadows.instanceMatrix.array[12],5)
  const lights = groupFx.children.filter(o => o instanceof THREE.PointLight) as THREE.PointLight[]
  assert.equal(lights[0].position.z,6)
  flying.length = 0
  impacts.push({spec,x:4,y:0,z:7})
  plugin.update!(cityCtx,.04)
  assert.ok(lights[1].intensity > 0)
  for (let i=0;i<12;i++) plugin.update!(cityCtx,.06)
  assert.equal(lights[1].intensity,0,'a held impact is observed once')
  // The game disposes the materials just after removing the shot group.
  shots.removeFromParent()
  assert.equal(ball.material,flat)
  group.removeFromParent()
  assert.equal(groupFx.parent,null)
  raid = null
  plugin.update!(cityCtx,.01)
  assert.equal(groupFx.parent,null)
  assert.equal(body.material.onBeforeCompile,before)
  assert.equal(ball.material,flat)
  attackers.dispose()
  defenders.dispose()
}

{
  // Pooled boulders share the original shader. Upgrading the first must
  // not hide the others from the detector.
  const field = new THREE.Scene()
  const m = new THREE.MeshStandardMaterial()
  m.customProgramCacheKey = () => 'eb-rock'
  const g = new THREE.IcosahedronGeometry(1,1)
  g.setAttribute('aRock',g.attributes.normal)
  const first = new THREE.Mesh(g,m), next = new THREE.Mesh(g,m)
  first.frustumCulled = next.frustumCulled = first.visible = next.visible = false
  field.add(first,next)
  const stage = new Combat(field,'stone',true,null)
  stage.update(.04)
  const idle = stage.fx!.batch.count
  next.visible = true
  stage.update(.04)
  assert.ok(stage.fx!.batch.count > idle)
  assert.ok(stage.fx!.lights[1].intensity > 0)
  stage.dispose()
  assert.equal(m.customProgramCacheKey(),'eb-rock')
}

{
  const root = new THREE.Group(), fx = new Effects(root)
  const p = new THREE.Vector3(0,1,2)
  const buffer = fx.batch.instanceMatrix
  let freed = 0
  fx.batch.addEventListener('dispose',() => freed++)
  fx.batch.geometry.addEventListener('dispose',() => freed++)
  fx.batch.material.addEventListener('dispose',() => freed++)
  for (const f of FACTION_IDS) {
    fx.begin(.016)
    for (let i=0;i<400;i++) fx.flight(f,p,p,.6,true)
    fx.impact(f,p,2)
    fx.end(.016)
    assert.equal(fx.batch.instanceMatrix,buffer)
    assert.ok(fx.batch.count > 0 && fx.batch.count <= buffer.count)
    assert.ok(buffer.array.every(Number.isFinite))
  }
  for (let i=0;i<18;i++) { fx.begin(.05); fx.end(.05) }
  assert.equal(fx.batch.count,0)
  assert.equal(fx.lights[1].intensity,0)
  fx.dispose()
  assert.equal(freed,3)
  assert.equal(root.children.length,0)
}

{
  // Cleanup with live borrowed objects, including an interrupted city visit.
  const city = new THREE.Scene(), group = new THREE.Group()
  city.add(group)
  const active = new Combat(city,'gale',false,{group} as CityDefense)
  active.dispose()
  assert.equal(city.children.length,1)
}
plugin.onModeChange!(ctx,'duel')
unmount()
assert.equal(scene.children.length,0)
console.log('Combat realism checks passed')
