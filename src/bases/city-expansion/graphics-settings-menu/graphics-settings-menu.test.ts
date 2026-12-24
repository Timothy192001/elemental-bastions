import assert from 'node:assert/strict'
import { CONTROLS } from './controlsGuide.ts'
import { SETTINGS_KEY, createSettingsStore, defaultSettings, gameLink, normalizeSettings, type SharedGameSettings } from './settingsStore.ts'

const memory = (start?: string) => {
  const kept = new Map<string, string>(start === undefined ? [] : [[SETTINGS_KEY, start]])
  return { kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
}

// defaults, and the device's wish for less motion
assert.deepEqual(createSettingsStore({ storage: memory(), reduceMotion: true }).get(), defaultSettings(true))

// nonsense never gets in: from storage or from a caller
for (const bad of ['', '{', 'null', '[]', '7', '"x"']) assert.deepEqual(createSettingsStore({ storage: memory(bad), reduceMotion: false }).get(), defaultSettings())
const d = defaultSettings()
assert.deepEqual(normalizeSettings({ quality: 'ultra', shadows: 1, particles: null, master: NaN, music: -3, sfx: 9, sensitivity: 0, evil: 1 }, d), { ...d, music: 0, sfx: 1, sensitivity: 0.3 })

// kept over a reload; only real changes are told, once, with their keys
{
  const storage = memory()
  const store = createSettingsStore({ storage, reduceMotion: false })
  const heard: string[] = []
  const off = store.onChange((now, changed) => heard.push(`${changed.join()}:${now.quality}`))
  store.set({ quality: 'mobile', particles: 'few' })
  store.set({ quality: 'mobile' })
  store.set({ sensitivity: Number.NaN })
  assert.deepEqual(heard, ['quality,particles:mobile'])
  const copy = store.get()
  copy.master = 0
  assert.equal(store.get().master, 1, 'a copy is handed out')
  assert.deepEqual(createSettingsStore({ storage, reduceMotion: false }).get(), store.get())
  off()
  store.reset()
  assert.equal(heard.length, 1)
  assert.deepEqual(store.get(), d)
}

// a device that keeps nothing: they work for the visit, and the store says so
{
  const full = { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('full') } }
  const store = createSettingsStore({ storage: full, reduceMotion: false })
  store.set({ shadows: false })
  assert.equal(store.get().shadows, false)
  assert.equal(store.kept, false)
  assert.equal(createSettingsStore({ storage: null, reduceMotion: false }).kept, false)
}

// joined with the game's settings
{
  let game: SharedGameSettings = { quality: 'low', reduceMotion: false, masterVolume: 0.8, musicVolume: 0.5, sfxVolume: 1, masterOn: true, musicOn: false, sfxOn: true, lookSensitivity: 1.4 }
  const watchers = new Set<() => void>()
  const writes: Partial<SharedGameSettings>[] = []
  const write = (p: Partial<SharedGameSettings>) => {
    writes.push(p)
    game = { ...game, ...p }
    for (const fn of watchers) fn()
  }
  const store = createSettingsStore({ storage: memory(JSON.stringify({ quality: 'high', shadows: false })), reduceMotion: false })
  const heard: string[] = []
  store.onChange((_, c) => heard.push(c.join()))
  const part = store.link(gameLink({ read: () => game, write, watch: (fn) => (watchers.add(fn), () => void watchers.delete(fn)) }))
  assert.deepEqual(store.get(), { ...d, quality: 'mobile', shadows: false, master: 0.8, music: 0, sensitivity: 1.4 }, 'the game wins; shadows are the drawer\'s own')
  assert.equal(writes.length, 0, 'joining changes nothing in the game')
  heard.length = 0
  store.set({ music: 0.3, particles: 'some' })
  assert.deepEqual(writes, [{ musicVolume: 0.3, musicOn: true }])
  assert.deepEqual(heard, ['particles,music'])
  store.set({ shadows: true })
  assert.equal(writes.length, 1, 'what the game does not know is not sent to it')
  store.set({ quality: 'medium' })
  assert.equal(game.quality, 'medium')
  write({ sfxOn: false })
  assert.equal(store.get().sfx, 0, 'a change made in the game is heard')
  store.reset()
  assert.deepEqual(store.get(), d)
  assert.ok(game.sfxOn && game.musicVolume === 0.7 && game.quality === 'auto')
  part()
  assert.equal(watchers.size, 0)
  store.set({ quality: 'high' })
  assert.equal(game.quality, 'auto')
}

// the reference stays short, and says how to do each thing once
for (const by of Object.values(CONTROLS)) for (const lines of Object.values(by)) {
  assert.ok(lines.length >= 5 && lines.length <= 10)
  assert.equal(new Set(lines.map(([does]) => does)).size, lines.length)
}
console.log('graphics-settings-menu: ok')
