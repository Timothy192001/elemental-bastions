// The mixer's rules, and the drums' own level over a stand-in for their engine.
//   node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-sound-mixer/city-sound-mixer.test.ts
import assert from 'node:assert/strict'
import { groupLevel, type MixVolumes } from '../../game/mix.ts'
import { getSettings } from '../../game/settings.ts'
import { WarDrums } from './drums.ts'
import { CHANNELS, DEFAULTS, STORE_KEY, drumVolumes, freeSpot, levelOf, meets, readDrums } from './rules.ts'

const { deepEqual, equal, ok } = assert
const start = getSettings()
for (const [knob, v] of Object.entries(DEFAULTS)) equal(start[knob as keyof typeof DEFAULTS], v, `Reset gives the game's own ${knob}`)
equal(CHANNELS.map((c) => c.id).join(), 'master,drums,city,combat,voice')

// what a slider shows is what is heard
const v: MixVolumes = { masterVolume: 0.9, musicVolume: 0.6, sfxVolume: 0.5, ambienceVolume: 0.4, voiceVolume: 0.3, masterOn: true, musicOn: true, sfxOn: true }
deepEqual(CHANNELS.map((c) => levelOf(c.id, v, null)), [0.9, 0.6, 0.4, 0.5, 0.3])
equal(levelOf('master', { ...v, masterOn: false }, null), 0)
equal(levelOf('combat', { ...v, sfxOn: false }, null), 0)
equal(levelOf('drums', { ...v, musicOn: false }, null), 0, 'drums that go with the music are off with it')
equal(levelOf('drums', { ...v, musicOn: false }, 0.8), 0.8, 'and those with their own level are not')
equal(levelOf('voice', { ...v, voiceVolume: NaN }, null), 0)

// the drums' own level: over the Music slider, under Master and mute; the player's settings are not touched
const out = {} as MixVolumes
equal(drumVolumes(v, null, out), v)
const own = drumVolumes({ ...v, musicOn: false }, 0.25, out)
equal(groupLevel(own, 'music', false), 0.9 * 0.25)
equal(groupLevel(own, 'music', true), 0)
equal(groupLevel(own, 'effects', false), groupLevel(v, 'effects', false))
equal(v.musicVolume, 0.6)

for (const bad of [null, '', '{', 'null', '7', '{"drums":"loud"}', '{"drums":null}']) equal(readDrums(bad), null, `storage holds ${bad}`)
equal(readDrums('{"drums":4}'), 1)
equal(readDrums('{"drums":0}'), 0)

// over the engine of the other feature
{
  const heard: number[] = []
  const played: string[] = []
  class DrumEngine {
    setLevels(l: MixVolumes): void {
      heard.push(l.musicVolume)
    }
    play(id: string, _r: unknown, group: string): boolean {
      return !!played.push(`${id}/${group}`)
    }
  }
  const kept = new Map<string, string>()
  const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, t: string) => void kept.set(k, t), removeItem: (k: string) => void kept.delete(k) }
  const modules = { '../soundscape-wardrums/engine.ts': { DrumEngine }, '../soundscape-wardrums/recipes.ts': { DRUMS: { great: {} }, RING: {} } }
  const plain = DrumEngine.prototype.setLevels
  const drums = new WarDrums(store, modules)
  ok(drums.here)
  drums.sample('drums') // (nobody plays yet)
  const engine = new DrumEngine()
  engine.setLevels(v)
  drums.set(0.2)
  engine.setLevels(v)
  drums.sample('drums')
  drums.sample('combat')
  equal(played.join(), 'great/music,parry/effects')
  equal(new WarDrums(store, {}).level, 0.2, 'kept for the next visit')
  drums.set(null)
  engine.setLevels(v)
  equal(kept.has(STORE_KEY), false)
  equal(heard.join(), '0.6,0.2,0.6')
  drums.set(0.1)
  drums.dispose()
  engine.setLevels(v)
  equal(heard[3], 0.6)
  equal(DrumEngine.prototype.setLevels, plain, 'the engine is as it was')
  // without that folder, or without storage
  ok(!new WarDrums(store, {}).here)
  const shut = () => { throw new Error('closed') }
  const poor = new WarDrums({ getItem: shut, setItem: shut, removeItem: shut }, modules)
  poor.set(0.5)
  equal(poor.level, 0.5)
  poor.dispose()
}

// where the button stands
const home = { x: 328, y: 716, w: 44, h: 44 }
deepEqual(freeSpot(home, [], 390), home)
const emote = { x: 324, y: 772, w: 52, h: 52 }
deepEqual(freeSpot(home, [emote], 390), home, 'clear of the emote button')
const throws = { x: 310, y: 366, w: 68, h: 380 }
const over = freeSpot(home, [throws], 390)!
ok(over.x === home.x && over.y < 366 - 44 && !meets(over, throws, 8), 'up along its edge')
const wall = { x: 300, y: 0, w: 90, h: 844 }
equal(freeSpot(home, [wall], 390)!.x, 390 - 328 - 44, 'then the other edge')
equal(freeSpot(home, [{ x: 0, y: 0, w: 390, h: 844 }], 390), null)

console.log('city-sound-mixer: ok')
