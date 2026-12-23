// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/fighter-light.test.ts
import assert from 'node:assert/strict'
import { LIGHT, STUDIO, backdrop, fighterLight, followGround, lightFighters, lightNow, luminance } from './fighter-light.ts'
import { SKIES, type TimeOfDay } from './sky.ts'

const ASH = 0x2a2420
const SNOW = 0xe8eef4
const SAND = 0xcdb68c

// what is behind a fighter decides: ash, a pale coast and snow, in this order
for (const id of Object.keys(SKIES) as TimeOfDay[]) {
  const look = SKIES[id]
  const rims = [ASH, SAND, SNOW].map((g) => luminance(fighterLight(look, g).rim))
  assert.ok(backdrop(look, ASH) <= backdrop(look, SAND) && backdrop(look, SAND) <= backdrop(look, SNOW), `${id}: snow is brighter than ash`)
  assert.ok(rims[0] >= rims[1] && rims[1] >= rims[2], `${id}: the darker the ground, the brighter the edge`)
  for (const g of [ASH, SAND, SNOW]) {
    const l = fighterLight(look, g)
    const key = (look.sunIntensity + LIGHT.key / look.exposure) / 2
    // enough to be seen, never so much that it takes the clothes' colours over from the sun
    assert.ok(luminance(l.rim) > 0.1 * key && luminance(l.rim) < 1.6 * key, `${id}: a rim that comes from behind, grazing: stronger than the key at most by half`)
    assert.ok(luminance(l.fill) < 0.3 * key && luminance(l.fill) > 0.08 * key, `${id}: shade stays shade, but is never black`)
    assert.ok(luminance(l.kick) < luminance(l.rim), `${id}: one side leads`)
    for (const c of [...l.rim, ...l.kick, ...l.fill]) assert.ok(Number.isFinite(c) && c >= 0, `${id}: real light`)
  }
}
{
  // warm against cool: before a warm haze the edge is cooler than before a blue one
  const warm = fighterLight({ ...STUDIO, fogColor: 0xd8a070 }).rim
  const cool = fighterLight({ ...STUDIO, fogColor: 0x7090d8 }).rim
  assert.ok(warm[0] / warm[2] < cool[0] / cool[2], 'the edge is the colour the backdrop is not')
}
{
  // it follows the ground without a step, and gets there
  const back = lightFighters(SKIES.noon)
  const was = luminance(lightNow().rim)
  followGround(ASH, 1 / 60)
  const one = luminance(lightNow().rim)
  const to = luminance(fighterLight(SKIES.noon, ASH).rim)
  assert.ok(Math.abs(one - was) <= Math.abs(to - was) * 0.03 + 1e-9, 'a frame changes little')
  for (let i = 0; i < 600; i++) followGround(ASH, 1 / 60)
  assert.ok(Math.abs(luminance(lightNow().rim) - to) < 1e-3, 'after a while it is there')
  // the designer lends the light and gives it back
  const again = lightFighters(STUDIO)
  assert.ok(Math.abs(luminance(lightNow().rim) - to) > 1e-3, 'another room, another light')
  again()
  assert.ok(Math.abs(luminance(lightNow().rim) - to) < 1e-3, 'the game has its own back')
  back() // (nothing before it: it stays)
}
console.log('fighter-light: ok')
