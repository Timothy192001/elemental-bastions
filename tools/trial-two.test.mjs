// Run with node --experimental-transform-types tools/trial-two.test.mjs
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { TideIce, iceBarricade } from '../src/game/tide-ice.ts'
import { tideStride, tideMove } from '../src/game/trial-two.ts'

const scene = new Scene()
const ice = new TideIce()
for (const hz of [20,30,60,120]) {
  for (const dodge of [false,true]) {
    const target = { x:0, z:0, radius:0.4, mv:{y:0} }
    ice.begin(scene,0,0,0,()=>0)
    let hits=0, bursts=0
    for (let i=0;i<4*hz;i++) {
      if (dodge && i/hz >= 0.5) target.z = -3
      if (ice.step(1/hz,target,()=>bursts++)) {
        assert.ok((i+1)/hz>=0.82)
        hits++
      }
    }
    assert.equal(hits,dodge?0:1)
    assert.equal(bursts,7)
    assert.equal(scene.children.length,0)
  }
}
ice.begin(scene,0,0,0,()=>0)
ice.clear()
assert.equal(scene.children.length,0)
assert.equal(iceBarricade().children.length,22)
assert.equal(tideMove(1,12,true,false),'control')
assert.equal(tideMove(2,12,true,false),'wall')
assert.equal(tideMove(1,2,true,false),'back')
for(let i=0;i<7200;i++){
  const {x,z}=tideStride(i/60,20*Math.sin(i),20*Math.cos(i),5)
  assert.ok(Math.hypot(x,z)<=5.00001)
}
console.log('Trial 2 timing, dodge, one-hit limit, cleanup and movement passed')

import { stoneFan } from '../src/game/trial-two.ts'
assert.equal(stoneFan.length,7)
assert.equal(new Set(stoneFan.map(l=>l.side)).size,7)
assert.equal(new Set(stoneFan.map(l=>l.delay)).size,7)
for (const lane of stoneFan) {
  assert.ok(lane.lift > lane.radius)
  assert.ok(lane.delay >= 0 && lane.delay < 0.5)
  // At ten metres, each launch line still crosses the visible ice span.
  assert.ok(Math.abs(lane.side*1.23 - Math.tan(lane.side*.074)*10) < 3.75)
}
