// The settings behind the drawer (no page needed: runs in node). Each value is checked on the way in, kept on the device,
// and told to whoever listens the moment it changes. The game has settings of its own (`src/game/settings.ts`,
// `eb_settings`); once `link` joins the two, the values both know live there and only there, so they cannot disagree.
import type { Settings as GameSettings } from '../../../game/settings.ts'

export type QualityPreset = 'auto' | 'mobile' | 'medium' | 'high'
export type ParticleDensity = 'few' | 'some' | 'full'

export interface DrawerSettings {
  quality: QualityPreset
  shadows: boolean
  particles: ParticleDensity
  reduceMotion: boolean
  /** 0..1 each; the master scales the other two */
  master: number
  music: number
  sfx: number
  /** camera sensitivity: times the usual turn for the same drag */
  sensitivity: number
}
export type SettingKey = keyof DrawerSettings

export const QUALITIES: readonly QualityPreset[] = ['auto', 'mobile', 'medium', 'high']
export const DENSITIES: readonly ParticleDensity[] = ['few', 'some', 'full']
/** The share of its particles an effect makes. */
export const PARTICLE_SHARE: Readonly<Record<ParticleDensity, number>> = { few: 0.35, some: 0.65, full: 1 }
/** The same limits as the game's own slider. */
export const SENSITIVITY = { min: 0.3, max: 2, step: 0.1 } as const

export const SETTINGS_KEY = 'elemental-bases-settings-v1'

/** As the game starts out; `reduceMotion` is the device's own wish. */
export function defaultSettings(reduceMotion = false): DrawerSettings {
  return { quality: 'auto', shadows: true, particles: 'full', reduceMotion, master: 1, music: 0.7, sfx: 1, sensitivity: 1 }
}

const flag = (v: unknown, or: boolean): boolean => (typeof v === 'boolean' ? v : or)
const oneOf = <T>(v: unknown, all: readonly T[], or: T): T => (all.includes(v as T) ? (v as T) : or)
const between = (v: unknown, min: number, max: number, or: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or

/** Known fields only, each within its limits; whatever is missing or nonsense is `or`'s. */
export function normalizeSettings(raw: unknown, or: DrawerSettings): DrawerSettings {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return {
    quality: oneOf(v.quality, QUALITIES, or.quality),
    shadows: flag(v.shadows, or.shadows),
    particles: oneOf(v.particles, DENSITIES, or.particles),
    reduceMotion: flag(v.reduceMotion, or.reduceMotion),
    master: between(v.master, 0, 1, or.master),
    music: between(v.music, 0, 1, or.music),
    sfx: between(v.sfx, 0, 1, or.sfx),
    sensitivity: between(v.sensitivity, SENSITIVITY.min, SENSITIVITY.max, or.sensitivity),
  }
}

/** Another keeper of some of the values: it is asked for them, told of them, and says when they change. */
export interface SettingsLink {
  read(): Partial<DrawerSettings>
  /** Only values that changed; those it does not know are left for the store to keep. */
  write(changed: Partial<DrawerSettings>): void
  watch(fn: () => void): () => void
}

export interface SettingsStore {
  get(): DrawerSettings
  set(patch: Partial<DrawerSettings>): void
  reset(): void
  /** `fn` hears of every change, with the keys that changed. Returns what stops it. */
  onChange(fn: (now: DrawerSettings, changed: readonly SettingKey[]) => void): () => void
  /** Joins the game's settings; its values win. Returns what parts them. */
  link(to: SettingsLink): () => void
  /** false once the device has refused to keep them: they last as long as the page */
  readonly kept: boolean
}

export interface StoreOptions {
  /** null: keeps nothing. Left out: this browser's storage. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  /** the device's wish for less motion. Left out: asked of the browser. */
  reduceMotion?: boolean
}

function deviceStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function deviceReducesMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function createSettingsStore(o: StoreOptions = {}): SettingsStore {
  const storage = o.storage === undefined ? deviceStorage() : o.storage
  const defaults = defaultSettings(o.reduceMotion ?? deviceReducesMotion())
  const listeners = new Set<(now: DrawerSettings, changed: readonly SettingKey[]) => void>()
  let linked: SettingsLink | null = null
  let writing = false
  let kept = !!storage
  let now = load()

  function load(): DrawerSettings {
    try {
      return normalizeSettings(JSON.parse(storage?.getItem(SETTINGS_KEY) ?? 'null'), defaults)
    } catch {
      return { ...defaults }
    }
  }

  function save(): void {
    try {
      storage?.setItem(SETTINGS_KEY, JSON.stringify({ ...now, version: 1 }))
      kept = !!storage
    } catch {
      kept = false
    }
  }

  const differing = (a: DrawerSettings, b: DrawerSettings): SettingKey[] => (Object.keys(a) as SettingKey[]).filter((k) => a[k] !== b[k])

  function take(next: DrawerSettings): void {
    const changed = differing(now, next)
    if (!changed.length) return
    now = next
    save()
    for (const fn of [...listeners]) fn({ ...now }, changed)
  }

  function set(patch: Partial<DrawerSettings>): void {
    let next = normalizeSettings({ ...now, ...patch }, now)
    if (linked) {
      const changed = differing(now, next)
      if (!changed.length) return
      // (it says at once that it changed; the listeners hear of it once, below)
      writing = true
      try {
        linked.write(Object.fromEntries(changed.map((k) => [k, next[k]])))
      } finally {
        writing = false
      }
      next = normalizeSettings({ ...next, ...linked.read() }, next)
    }
    take(next)
  }

  return {
    get: () => ({ ...now }),
    set,
    reset: () => set(defaults),
    onChange(fn) {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
    link(to) {
      linked = to
      const hear = (): void => {
        if (!writing && linked === to) take(normalizeSettings({ ...now, ...to.read() }, now))
      }
      const off = to.watch(hear)
      hear()
      return () => {
        off()
        if (linked === to) linked = null
      }
    },
    get kept() {
      return kept
    },
  }
}

/** The fields of the game's settings that the drawer shares. */
export type SharedGameSettings = Pick<GameSettings,
  'quality' | 'reduceMotion' | 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'masterOn' | 'musicOn' | 'sfxOn' | 'lookSensitivity'>

/** The game's settings as a link. "Mobile" is the game's Low; a sound that is switched off there stands at 0 here, and
 *  turning it up switches it on again. */
export function gameLink(game: {
  read(): SharedGameSettings
  write(patch: Partial<SharedGameSettings>): void
  watch(fn: () => void): () => void
}): SettingsLink {
  return {
    read() {
      const g = game.read()
      return {
        quality: g.quality === 'low' ? 'mobile' : g.quality,
        reduceMotion: g.reduceMotion,
        master: g.masterOn ? g.masterVolume : 0,
        music: g.musicOn ? g.musicVolume : 0,
        sfx: g.sfxOn ? g.sfxVolume : 0,
        sensitivity: g.lookSensitivity,
      }
    },
    write(c) {
      const patch: Partial<SharedGameSettings> = {}
      if (c.quality) patch.quality = c.quality === 'mobile' ? 'low' : c.quality
      if (c.reduceMotion !== undefined) patch.reduceMotion = c.reduceMotion
      if (c.sensitivity !== undefined) patch.lookSensitivity = c.sensitivity
      if (c.master !== undefined) Object.assign(patch, { masterVolume: c.master }, c.master > 0 && { masterOn: true })
      if (c.music !== undefined) Object.assign(patch, { musicVolume: c.music }, c.music > 0 && { musicOn: true })
      if (c.sfx !== undefined) Object.assign(patch, { sfxVolume: c.sfx }, c.sfx > 0 && { sfxOn: true })
      if (Object.keys(patch).length) game.write(patch)
    },
    watch: game.watch,
  }
}
