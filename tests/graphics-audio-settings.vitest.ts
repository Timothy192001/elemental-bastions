// The Menu drawer's "Graphics & audio": what it shows, that it writes the game's own settings and keeps them, and that the
// Shadows switch reaches the base's lights without a new shader. The page itself: src/features/graphics-audio-settings/lab.
import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { SETTINGS_KEY, createSettingsStore, gameLink, type SharedGameSettings } from '../src/bases/city-expansion/graphics-settings-menu/index.ts'
import { ShadowQuality } from '../src/bases/city-expansion/night-lighting-plus/shadowQuality.ts'
import { GameSettingsWriter, turn } from '../src/features/graphics-audio-settings/game-settings.ts'
import { PRESETS, SLIDERS, SWITCHES, noteFor, percent } from '../src/features/graphics-audio-settings/panel.ts'
import plugin from '../src/features/graphics-audio-settings/register.ts'
import { CityShadows } from '../src/features/graphics-audio-settings/shadows.ts'
import { CSS } from '../src/features/graphics-audio-settings/styles.ts'

afterEach(() => vi.unstubAllGlobals())

describe('what is on it', () => {
  it('has the presets, two switches and three volumes', () => {
    expect(PRESETS.map(([, name]) => name)).toEqual(['Auto', 'Low', 'Medium', 'High'])
    expect(SWITCHES.map(([key]) => key)).toEqual(['shadows', 'reduceMotion'])
    expect(SLIDERS.map(([key]) => key)).toEqual(['master', 'sfx', 'music'])
  })

  it('says a volume so that silence is not taken for a little', () => {
    expect([0, 0.004, 0.7, 1].map(percent)).toEqual(['Off', '1%', '70%', '100%'])
  })

  it('tells first of what the player would not find out', () => {
    expect(noteFor(false, true)).toMatch(/not saving/)
    expect(noteFor(true, true)).toMatch(/muted/)
    expect(noteFor(true, false)).toMatch(/next time you walk in/)
  })

  it('adds no button to the HUD, in a raid neither, and works only in the base', () => {
    expect(CSS).toContain('.ebct-root .ebgv-open{display:none!important}')
    expect(plugin.modes).toEqual(['city'])
  })

  it('uses original names only', () => {
    const dir = new URL('../src/features/graphics-audio-settings/', import.meta.url)
    for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((n) => /\.\w+$/.test(n)))
      expect(BANNED.exec(readFileSync(new URL(f, dir), 'utf8'))?.[0], f).toBeUndefined()
  })
})

/** The game's settings panel, as far as it is written through. */
function gamePanel(saved: Record<string, unknown>) {
  const sent: string[] = []
  const panel = {
    querySelector(sel: string) {
      const quality = /^\[data-quality="(\w+)"\]$/.exec(sel)?.[1]
      if (quality) return { click: () => (sent.push('click'), void (saved.quality = quality)) }
      const key = /^\[data-setting="(\w+)"\] input$/.exec(sel)?.[1]
      if (!key || !(key in saved)) return null
      return {
        value: '', checked: false,
        dispatchEvent(e: Event) {
          sent.push(e.type)
          saved[key] = e.type === 'input' ? Number(this.value) : this.checked
          if (e.type === 'input' && Number(this.value) > 0) saved[key.replace('Volume', 'On')] = true
        },
      }
    },
  }
  return { panel: panel as unknown as ParentNode, sent }
}
const gameStart = (): SharedGameSettings => ({ quality: 'auto', reduceMotion: false, masterVolume: 1, musicVolume: 0.7, sfxVolume: 1, masterOn: true, musicOn: false, sfxOn: true, lookSensitivity: 1 })

describe('one set of settings', () => {
  it('writes every value through the game\'s own controls, and keeps the shadows beside them', () => {
    const saved = gameStart()
    const { panel, sent } = gamePanel(saved as unknown as Record<string, unknown>)
    const hooks: string[] = []
    vi.stubGlobal('HTMLElement', class {})
    vi.stubGlobal('document', { activeElement: null, body: null, getElementById: () => (hooks.length === 1 ? panel : null) })
    const writer = new GameSettingsWriter((name) => hooks.push(name))
    const kept = new Map<string, string>()
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
    const store = createSettingsStore({ storage, reduceMotion: false })
    const unlink = store.link(gameLink({ read: () => saved, watch: () => () => {}, write: writer.write }))
    expect(store.get().music, 'switched off in Settings is Off here').toBe(0)

    store.set({ quality: 'mobile' })
    store.set({ reduceMotion: true })
    store.set({ master: 0.5 })
    store.set({ sfx: 0 })
    store.set({ music: 0.3 })
    store.set({ shadows: false })
    unlink()
    expect(saved).toMatchObject({ quality: 'low', reduceMotion: true, masterVolume: 0.5, sfxVolume: 0, musicVolume: 0.3, musicOn: true })
    expect(sent).toEqual(['click', 'change', 'input', 'input', 'input'])
    expect(hooks, 'the panel is opened and shut once').toEqual(['openSettings', 'closeSettings'])
    expect(JSON.parse(kept.get(SETTINGS_KEY)!).shadows).toBe(false)
    expect(createSettingsStore({ storage }).get()).toMatchObject({ shadows: false, quality: 'mobile', master: 0.5 })
  })

  it('leaves alone what the panel does not have', () => {
    const { panel, sent } = gamePanel({})
    turn(panel, 'masterVolume', 0.4)
    turn(panel, 'masterOn', true)
    expect(sent).toEqual([])
  })

  // The controls it looks for are `settings.ts`'s: a new name there would make this page do nothing, silently.
  it('finds its controls in the game\'s panel', () => {
    const text = readFileSync(new URL('../src/game/settings.ts', import.meta.url), 'utf8')
    for (const key of ['masterVolume', 'musicVolume', 'sfxVolume']) expect(text).toContain(`makeSlider('${key}'`)
    expect(text).toContain("makeToggle('reduceMotion'")
    for (const part of ['button.dataset.quality = option.value', 'wrapper.dataset.setting = key', "'ebs-settings-overlay'"]) expect(text).toContain(part)
  })
})

describe('shadows in the base', () => {
  const city = () => {
    const scene = new THREE.Scene()
    const sun = new THREE.DirectionalLight()
    const rim = new THREE.DirectionalLight()
    sun.castShadow = true
    sun.shadow.intensity = 0.8
    scene.add(new THREE.Group().add(sun, rim), new THREE.Mesh())
    return { scene, sun, rim }
  }

  it('go and come back as they were, and no shader has to be made', () => {
    const { scene, sun, rim } = city()
    const s = new CityShadows()
    s.show(scene)
    expect(sun.shadow.intensity).toBe(0.8)
    s.set(false)
    s.set(false)
    // (`castShadow` is part of every shader's key: it stays)
    expect([sun.castShadow, sun.shadow.intensity, sun.shadow.autoUpdate, sun.shadow.needsUpdate]).toEqual([true, 0, false, false])
    expect([rim.shadow.intensity, rim.shadow.autoUpdate], 'a light that casts none').toEqual([1, true])
    s.set(true)
    expect([sun.shadow.intensity, sun.shadow.autoUpdate, sun.shadow.needsUpdate]).toEqual([0.8, true, true])
  })

  it('stay off in the next city, and the last one is let go', () => {
    const [a, b] = [city(), city()]
    const s = new CityShadows(false)
    s.show(a.scene)
    expect(a.sun.shadow.intensity).toBe(0)
    s.show(b.scene)
    expect([a.sun.shadow.intensity, b.sun.shadow.intensity]).toEqual([0.8, 0])
    s.show(null)
    s.set(true)
    expect(b.sun.shadow.intensity).toBe(0.8)
  })

  // The base's night lighting writes the sun's shadow every frame: a zero set once was gone in the next.
  it('stay off while the base itself paces them, and come back as it last said', () => {
    const { scene, sun } = city()
    const night = new ShadowQuality(sun, 'medium')
    const frame = (): void => night.update(1 / 60, { x: 0, y: 0, z: 0 }, null, [0.5, 0.7, 0.5], 1, 1)
    frame()
    const strength = sun.shadow.intensity
    expect(strength).toBeGreaterThan(0)
    const s = new CityShadows()
    s.show(scene)
    s.set(false)
    for (let i = 0; i < 4; i++) {
      frame()
      expect([sun.shadow.intensity, sun.shadow.autoUpdate, sun.shadow.needsUpdate]).toEqual([0, false, false])
    }
    s.set(true)
    expect([sun.shadow.intensity, sun.shadow.autoUpdate, sun.shadow.needsUpdate]).toEqual([strength, false, true])
    sun.shadow.needsUpdate = false
    expect(sun.shadow.needsUpdate, 'plain values again').toBe(false)
  })
})
