import assert from 'node:assert/strict'
import { FACTION_IDS, toElement } from '../bases/core/types.ts'
import { battlefieldSky, FACTION_SKIES } from './faction-sky.ts'
import { weatherLook } from './weather.ts'
import { DEFAULT_TIME, SKIES, bounceColor, isTimeOfDay, shadeShare, shadowLength, sunDirection } from './sky.ts'

// the default is golden hour (MASTER_PLAN 3.1)
assert.equal(DEFAULT_TIME, 'gold')
for (const [id, look] of Object.entries(SKIES)) {
  assert.ok(isTimeOfDay(id))
  // the sun direction is a unit vector above the horizon
  const [x, y, z] = sunDirection(look)
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-9, id)
  assert.ok(y > 0, `${id}: sun above the horizon`)
  // every day preset but clear midday is a low sun: shadows at least three times as long as what casts them (the
  // night's moon stands higher, or a city wall's moon shadow swallows the streets behind it; midday is the Trial's)
  if (id !== 'night' && id !== 'noon' && id !== 'canyon') assert.ok(shadowLength(look) >= 3, `${id}: long shadows`)
  // fog starts before it ends, colours are 0..1
  assert.ok(look.fogNear < look.fogFar)
  for (const c of [look.horizon, look.mid, look.zenith, look.glow, look.cloudLit, look.cloudShade]) for (const v of c) assert.ok(v >= 0 && v <= 1, id)
  // sky gets bluer (less red relative to blue) from the horizon to the top
  assert.ok(look.zenith[0] / look.zenith[2] < look.horizon[0] / look.horizon[2], `${id}: blue-to-amber gradient`)
}
// golden hour: warm sun (more red than blue), sun in the +x, +z quarter as before
{
  const g = SKIES.gold
  assert.ok(((g.sunColor >> 16) & 255) > (g.sunColor & 255) + 60)
  const [x, , z] = sunDirection(g)
  assert.ok(x > 0 && z > 0)
  assert.ok(g.sunElevation >= 10 && g.sunElevation <= 25)
}
// clear midday (the Trial, Tim 17 Dec): a high sun with short shadows, deep blue overhead, no mist, light haze
{
  const n = SKIES.noon
  assert.ok(n.sunElevation >= 45 && shadowLength(n) < 1)
  assert.ok(n.zenith[2] - n.zenith[0] >= 0.5, 'deep blue overhead')
  assert.ok(n.fogNear >= 150 && n.haze <= 0.1, 'clear air')
  assert.ok(Math.min(...n.cloudLit) >= 0.95, 'white clouds')
  assert.ok(isTimeOfDay('noon'))
}
// canyon daylight (Trial 2): clearly warm side light, shadows longer than what casts them, clear air for the fight
{
  const c = SKIES.canyon
  assert.ok(((c.sunColor >> 16) & 255) > (c.sunColor & 255) + 50, 'warm sun')
  assert.ok(shadowLength(c) > 1.3 && shadowLength(c) < 2.2)
  assert.ok(c.fogNear >= 150 && c.haze <= 0.2)
  assert.ok(isTimeOfDay('canyon'))
}
// moonlit night (realism pass): a cold key light, darker than any day sky, and dark fog
{
  const n = SKIES.night
  // slightly cool, not strongly blue (a blue light leaves brown ground black; the sky and fog carry the blue)
  assert.ok((n.sunColor & 255) > ((n.sunColor >> 16) & 255), 'moonlight is cool')
  for (const id of ['gold', 'noon', 'canyon', 'dawn', 'dusk'] as const) assert.ok(Math.max(...n.mid) < Math.min(...SKIES[id].mid), id)
  assert.ok(Math.max(...n.zenith) < 0.1 && Math.max(...n.horizon) < 0.25)
  assert.ok(isTimeOfDay('night'))
}
assert.ok(!isTimeOfDay('midnight'))
// Step 8: shade is lit by sky and ground (never black), and the bounce from below is warmer than the sky fill
for (const [id, look] of Object.entries(SKIES)) {
  const share = shadeShare(look)
  assert.ok(share >= 0.3, `${id}: shade gets at least 30% of the sun's light (${share.toFixed(2)})`)
  const [r, , b] = bounceColor(look)
  assert.ok(r > b, `${id}: ground bounce is warm`)
  const sky = look.hemiSky
  assert.ok((sky & 255) >= ((sky >> 16) & 255), `${id}: sky fill is cool`)
  for (const c of bounceColor(look)) assert.ok(c >= 0 && c <= 1)
}

// A rematch may change sides without rebuilding the map. A siege changes
// the light to that of the target base even if the attacking side stays put.
for (const faction of FACTION_IDS) {
  const side = toElement(faction)
  const sky = FACTION_SKIES[faction]
  assert.equal(battlefieldSky('arena', side, DEFAULT_TIME).look, sky)
  assert.equal(battlefieldSky('arena', side, 'night').look, SKIES.night)
  for (const other of FACTION_IDS) {
    assert.equal(battlefieldSky('base-siege-' + faction, toElement(other), 'noon', 'noon').look, sky)
  }
  for (const weather of ['clear', 'rain', 'mist'] as const) {
    const look = weatherLook(sky, weather)
    assert.ok(look.fogNear >= 40 && look.fogFar > look.fogNear)
    assert.ok(shadeShare(look) >= 0.3)
    assert.ok(look.exposure >= 0.85 && look.exposure <= 1.15)
  }
}
assert.equal(new Set(FACTION_IDS.map(f => FACTION_SKIES[f].fogColor)).size, 4)

console.log('sky tests passed')
