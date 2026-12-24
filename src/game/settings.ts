import { normalizeStance, type StanceMode } from './lockon.ts'
import { normalizeAssist, type CamAssist } from './camera.ts'
import { autoBlockDefault } from './guard-assist.ts'
import { DEFAULT_TIME, isTimeOfDay, type TimeOfDay } from './sky.ts'
import { normalizeTeamColors, type TeamColors } from './palette.ts'
import { TONE, isToneCurve, type ToneCurve } from './exposure.ts'
import { assistDefault } from './assist.ts' // combat-depth 16
import { openOnboarding } from '../onboarding/tip-bar.ts'
import { normalizeChatter, type Chatter } from './barks.ts'
import { makeLoadoutPanel } from './loadout-panel.ts'

export type Quality = 'auto' | 'low' | 'medium' | 'high'

export interface Settings {
  lookSensitivity: number
  invertY: boolean
  // Simple phone controls: three buttons (Punch, element, Jump) with swipes for the rest (touch-gesture.ts).
  simpleControls: boolean
  // combat-depth 16: Combo assist (assist.ts): mashing light picks the ender (default on phones)
  comboAssist: boolean
  // Auto block (guard-assist.ts): a blow from the front blocks itself while you do nothing else (default on phones)
  autoBlock: boolean
  // combat-depth 20: Element advantage (affinity.ts): the counter triangle on / off
  elementAdvantage: boolean
  // Sound mixer groups (MASTER_PLAN 4.1). Master scales all of them; mute wins over every slider.
  masterVolume: number
  musicVolume: number
  sfxVolume: number
  ambienceVolume: number
  voiceVolume: number
  /** the switches beside Master, Music and Effects: off keeps the slider where it is */
  masterOn: boolean
  musicOn: boolean
  sfxOn: boolean
  /** battle shouts and war cries (barks.ts): off / some / lots */
  battleChatter: Chatter
  quality: Quality
  showFps: boolean
  screenShake: boolean
  vibration: boolean
  shakeIntensity: number
  damageNumbers: boolean
  // Less camera motion: weaker shake, no field-of-view changes, no intro fly-in. Starts from the device setting.
  reduceMotion: boolean
  // Sky, sun and light (MASTER_PLAN 3.1).
  timeOfDay: TimeOfDay
  // Film look: letterbox bars and film grain (MASTER_PLAN 3.2).
  cinematic: boolean
  // Display and access (MASTER_PLAN 5.5): camera distance (x the normal 6.7 m), field of view (degrees added to the
  // normal 58), HUD size, and team colours on the HUD / radar / posts.
  cameraDistance: number
  fieldOfView: number
  hudScale: number
  teamColors: TeamColors
  /** look plan Step 37.2: the fight stance (lockon.ts): auto (default on phones), manual (default on a computer), off */
  fightStance: StanceMode
  /** look plan Step 50: the camera follows the run when you leave the look area alone (camera.ts RECENTER) */
  camAssist: CamAssist
  // Hidden (no control in the panel; look plan Step 10.1): the tone curve, 'aces' / 'agx' / 'neutral'.
  toneCurve: ToneCurve
}

export type SettingsTab = 'sound' | 'controls' | 'moves' | 'display' | 'access'
let lastTab: SettingsTab = 'sound'

const STORAGE_KEY = 'eb_settings'
// Stored with the settings; bump it and convert old values in readSettings when a setting changes meaning.
export const SETTINGS_VERSION = 2

const DEFAULTS: Settings = {
  lookSensitivity: 1,
  invertY: false,
  simpleControls: true,
  comboAssist: assistDefault(deviceIsPhone()), // combat-depth 16
  elementAdvantage: true, // combat-depth 20
  autoBlock: autoBlockDefault(deviceIsPhone()),
  masterVolume: 1,
  musicVolume: 0.7,
  sfxVolume: 1,
  ambienceVolume: 0.8,
  voiceVolume: 1,
  masterOn: true,
  musicOn: true,
  sfxOn: true,
  battleChatter: 'lots',
  quality: 'auto',
  showFps: false,
  screenShake: true,
  vibration: true,
  shakeIntensity: 1,
  damageNumbers: true,
  reduceMotion: deviceReducesMotion(),
  timeOfDay: DEFAULT_TIME,
  cinematic: false,
  cameraDistance: 1,
  fieldOfView: 0,
  hudScale: 1,
  teamColors: 'element',
  toneCurve: TONE.pick,
  fightStance: deviceTouch() ? 'auto' : 'manual',
  camAssist: deviceTouch() ? 'gentle' : 'off',
}

function deviceTouch(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}

// combat-depth 16: a touch phone (the main pointer is coarse)
function deviceIsPhone(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}

function deviceReducesMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

const listeners = new Set<(settings: Settings) => void>()

let settingsCache: Settings | undefined
let currentAccent = '#e2b84a'
let settingsButtonObserver: MutationObserver | undefined
let settingsKeyHandler: ((event: KeyboardEvent) => void) | undefined

export function setSettingsAccent(accent: string): void {
  currentAccent = accent || '#e2b84a'
}

function copySettings(settings: Settings): Settings {
  return { ...settings }
}

function boundedNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

function isQuality(value: unknown): value is Quality {
  return value === 'auto' || value === 'low' || value === 'medium' || value === 'high'
}

function readSettings(): Settings {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (!stored) return copySettings(DEFAULTS)
    const parsed: unknown = JSON.parse(stored)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return copySettings(DEFAULTS)
    }
    const values = parsed as Record<string, unknown>
    return {
      lookSensitivity: boundedNumber(values.lookSensitivity, 0.3, 2, DEFAULTS.lookSensitivity),
      invertY: typeof values.invertY === 'boolean' ? values.invertY : DEFAULTS.invertY,
      simpleControls: typeof values.simpleControls === 'boolean' ? values.simpleControls : DEFAULTS.simpleControls,
      comboAssist: typeof values.comboAssist === 'boolean' ? values.comboAssist : DEFAULTS.comboAssist, // combat-depth 16
      elementAdvantage: typeof values.elementAdvantage === 'boolean' ? values.elementAdvantage : DEFAULTS.elementAdvantage, // combat-depth 20
      autoBlock: typeof values.autoBlock === 'boolean' ? values.autoBlock : DEFAULTS.autoBlock,
      masterVolume: boundedNumber(values.masterVolume, 0, 1, DEFAULTS.masterVolume),
      musicVolume: boundedNumber(values.musicVolume, 0, 1, DEFAULTS.musicVolume),
      sfxVolume: boundedNumber(values.sfxVolume, 0, 1, DEFAULTS.sfxVolume),
      ambienceVolume: boundedNumber(values.ambienceVolume, 0, 1, DEFAULTS.ambienceVolume),
      voiceVolume: boundedNumber(values.voiceVolume, 0, 1, DEFAULTS.voiceVolume),
      masterOn: typeof values.masterOn === 'boolean' ? values.masterOn : DEFAULTS.masterOn,
      musicOn: typeof values.musicOn === 'boolean' ? values.musicOn : DEFAULTS.musicOn,
      sfxOn: typeof values.sfxOn === 'boolean' ? values.sfxOn : DEFAULTS.sfxOn,
      battleChatter: normalizeChatter(values.battleChatter),
      quality: isQuality(values.quality) ? values.quality : DEFAULTS.quality,
      showFps: typeof values.showFps === 'boolean' ? values.showFps : DEFAULTS.showFps,
      screenShake:
        typeof values.screenShake === 'boolean' ? values.screenShake : DEFAULTS.screenShake,
      vibration: typeof values.vibration === 'boolean' ? values.vibration : DEFAULTS.vibration,
      shakeIntensity: boundedNumber(values.shakeIntensity, 0, 1, DEFAULTS.shakeIntensity),
      damageNumbers:
        typeof values.damageNumbers === 'boolean' ? values.damageNumbers : DEFAULTS.damageNumbers,
      reduceMotion: typeof values.reduceMotion === 'boolean' ? values.reduceMotion : DEFAULTS.reduceMotion,
      timeOfDay: isTimeOfDay(values.timeOfDay) ? values.timeOfDay : DEFAULTS.timeOfDay,
      cinematic: typeof values.cinematic === 'boolean' ? values.cinematic : DEFAULTS.cinematic,
      cameraDistance: boundedNumber(values.cameraDistance, 0.8, 1.3, DEFAULTS.cameraDistance),
      fieldOfView: boundedNumber(values.fieldOfView, -8, 17, DEFAULTS.fieldOfView),
      hudScale: boundedNumber(values.hudScale, 0.85, 1.25, DEFAULTS.hudScale),
      teamColors: normalizeTeamColors(values.teamColors),
      toneCurve: isToneCurve(values.toneCurve) ? values.toneCurve : DEFAULTS.toneCurve,
      fightStance: values.fightStance === undefined ? DEFAULTS.fightStance : normalizeStance(values.fightStance),
      camAssist: values.camAssist === undefined ? DEFAULTS.camAssist : normalizeAssist(values.camAssist),
    }
  } catch {
    return copySettings(DEFAULTS)
  }
}

function currentSettings(): Settings {
  if (!settingsCache) settingsCache = readSettings()
  return settingsCache
}

function persistAndNotify(next: Settings): void {
  settingsCache = copySettings(next)
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settingsCache, version: SETTINGS_VERSION }))
  } catch {
    // Settings remain available for this visit when storage is unavailable.
  }
  const snapshot = copySettings(settingsCache)
  for (const listener of listeners) listener(copySettings(snapshot))
}

function syncSettingsButton(): void {
  const button = document.getElementById('ebs-settings-button')
  if (!(button instanceof HTMLButtonElement)) return
  const state = document.body.dataset.state
  if (document.getElementById('ebs-settings-overlay')) {
    button.hidden = true
    return
  }
  button.hidden = state !== 'menu' && state !== 'play'
}

function ensureStyles(): void {
  if (document.getElementById('eb-settings-css')) return
  const style = document.createElement('style')
  style.id = 'eb-settings-css'
  style.textContent = `
    .ebs-settings-button {
      position: fixed;
      top: max(12px, env(safe-area-inset-top));
      left: max(12px, env(safe-area-inset-left));
      z-index: 21;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      padding: 0;
      border: 1px solid rgba(243, 230, 200, 0.55);
      border-radius: 50%;
      background: rgba(20, 17, 14, 0.88);
      color: #f3e6c8;
      font: 20px/1 sans-serif;
      cursor: pointer;
      touch-action: manipulation;
    }
    .ebs-settings-button[hidden] { display: none !important; }
    .ebs-settings-button:focus-visible,
    .ebs-settings-panel button:focus-visible,
    .ebs-settings-panel input:focus-visible {
      outline: 2px solid var(--ebs-accent, #e2b84a);
      outline-offset: 2px;
    }
    .ebs-settings-overlay {
      position: fixed;
      inset: 0;
      z-index: 21;
      display: grid;
      place-items: center;
      overflow: hidden;
      padding:
        max(12px, env(safe-area-inset-top))
        max(14px, env(safe-area-inset-right))
        max(12px, env(safe-area-inset-bottom))
        max(14px, env(safe-area-inset-left));
      background: rgba(8, 7, 6, 0.72);
      color: #f3e6c8;
      font-family: "Avenir Next", "Segoe UI", sans-serif;
      touch-action: none;
    }
    .ebs-settings-panel {
      width: min(720px, 100%);
      max-height: 100%;
      overflow: auto;
      padding: 20px;
      border: 1px solid var(--ebs-accent, #e2b84a);
      border-radius: 16px;
      background: rgba(20, 17, 14, 0.97);
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
    }
    .ebs-settings-title {
      margin: 0 0 14px;
      color: var(--ebs-accent, #e2b84a);
      font: 600 28px/1.05 "Iowan Old Style", Georgia, serif;
    }
    .ebs-tabs {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 6px;
      margin: 0 0 12px;
    }
    .ebs-tab {
      min-height: 40px;
      padding: 6px 8px;
      border: 1px solid rgba(243, 230, 200, 0.22);
      border-radius: 9px;
      background: transparent;
      color: #e8dcc3;
      font: 600 13px/1.2 "Avenir Next", "Segoe UI", sans-serif;
      cursor: pointer;
      touch-action: manipulation;
    }
    .ebs-tab[aria-selected="true"] {
      border-color: var(--ebs-accent, #e2b84a);
      background: color-mix(in srgb, var(--ebs-accent, #e2b84a) 22%, #14110e);
      color: #fff4dc;
    }
    .ebs-settings-fields[hidden] { display: none !important; }
    .ebs-settings-fields { min-height: 236px; align-content: start; }
    .ebs-settings-fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px 16px;
    }
    .ebs-setting {
      display: grid;
      align-content: center;
      min-width: 0;
      min-height: 56px;
      padding: 8px 10px;
      border: 1px solid rgba(243, 230, 200, 0.13);
      border-radius: 10px;
      background: rgba(255, 244, 220, 0.035);
    }
    .ebs-setting-heading {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      color: #e8dcc3;
      font-size: 13px;
      line-height: 1.2;
    }
    .ebs-setting-value {
      color: var(--ebs-accent, #e2b84a);
      font-variant-numeric: tabular-nums;
    }
    .ebs-power {
      position: relative;
      align-self: center;
      box-sizing: border-box;
      min-width: 46px;
      height: 24px;
      margin: -5px 0;
      padding: 0 8px;
      border: 1px solid rgba(243, 230, 200, 0.28);
      border-radius: 8px;
      background: rgba(255, 244, 220, 0.04);
      color: #cdbf9f;
      font: inherit;
      font-size: 12px;
      line-height: 1;
      cursor: pointer;
    }
    /* a thumb's worth of room round it */
    .ebs-power::after { content: ''; position: absolute; inset: -12px -10px -6px; }
    .ebs-setting-heading .ebs-setting-value { margin-left: auto; }
    .ebs-power[aria-checked="true"] {
      border-color: var(--ebs-accent, #e2b84a);
      background: color-mix(in srgb, var(--ebs-accent, #e2b84a) 22%, #14110e);
      color: #fff4dc;
    }
    .ebs-range {
      width: 100%;
      height: 44px;
      margin: 0;
      accent-color: var(--ebs-accent, #e2b84a);
      cursor: pointer;
      touch-action: none;
    }
    .ebs-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 44px;
      color: #e8dcc3;
      font-size: 13px;
      cursor: pointer;
    }
    .ebs-toggle input {
      width: 22px;
      height: 22px;
      margin: 0;
      accent-color: var(--ebs-accent, #e2b84a);
      cursor: pointer;
    }
    .ebs-quality {
      grid-column: 1 / -1;
      display: grid;
      gap: 7px;
      margin-top: 2px;
    }
    .ebs-quality-title {
      color: #e8dcc3;
      font-size: 13px;
    }
    .ebs-quality-options {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }
    .ebs-quality-choice,
    .ebs-action {
      min-width: 0;
      min-height: 44px;
      padding: 8px 10px;
      border: 1px solid rgba(243, 230, 200, 0.28);
      border-radius: 9px;
      background: rgba(255, 244, 220, 0.04);
      color: #f3e6c8;
      font: 600 13px/1.2 "Avenir Next", "Segoe UI", sans-serif;
      cursor: pointer;
      touch-action: manipulation;
    }
    .ebs-quality-choice[aria-pressed="true"] {
      border-color: var(--ebs-accent, #e2b84a);
      background: color-mix(in srgb, var(--ebs-accent, #e2b84a) 22%, #14110e);
      color: #fff4dc;
    }
    .ebs-settings-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 12px;
    }
    .ebs-reset { margin-left: auto; }
    .ebs-action-primary {
      border-color: var(--ebs-accent, #e2b84a);
      background: color-mix(in srgb, var(--ebs-accent, #e2b84a) 20%, #14110e);
    }
    .ebs-settings-overlay[hidden] { display: none !important; }
    body:has(#ebt-tutorial) .ebs-settings-button {
      display: none !important;
    }
    @media (pointer: coarse), (max-width: 760px) {
      .ebs-settings-button {
        top: max(168px, calc(env(safe-area-inset-top) + 160px));
        left: max(114px, calc(env(safe-area-inset-left) + 106px));
      }
    }
    @media (orientation: landscape) and (max-height: 500px) {
      .ebs-settings-button {
        top: max(84px, calc(env(safe-area-inset-top) + 76px));
        left: max(88px, calc(env(safe-area-inset-left) + 84px));
      }
      .ebs-settings-panel { width: min(760px, 100%); padding: 8px 14px; }
      .ebs-settings-title { margin-bottom: 4px; font-size: 22px; }
      .ebs-tabs { margin-bottom: 6px; }
      .ebs-tab { min-height: 34px; padding: 4px 6px; }
      .ebs-settings-fields { min-height: 216px; }
      .ebs-settings-fields { gap: 4px 10px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
      .ebs-setting { min-height: 40px; padding: 2px 8px; }
      .ebs-range { height: 32px; }
      .ebs-toggle { min-height: 36px; }
      .ebs-quality { gap: 3px; }
      .ebs-quality-choice, .ebs-action { min-height: 36px; padding: 6px 8px; }
      .ebs-settings-actions { margin-top: 6px; }
    }
    @media (max-width: 520px) and (orientation: portrait) {
      .ebs-settings-panel { padding: 16px; }
      .ebs-settings-fields { grid-template-columns: 1fr; gap: 8px; }
      .ebs-quality { grid-column: auto; }
    }
  `
  document.head.append(style)
}

function makeSlider(
  key: 'lookSensitivity' | 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'ambienceVolume' | 'voiceVolume' | 'shakeIntensity' | 'cameraDistance' | 'fieldOfView' | 'hudScale',
  labelText: string,
  min: number,
  max: number,
  step: number,
  format: (value: number) => string,
  /** a switch beside the slider: off is silence, and the slider keeps its place */
  onKey?: 'masterOn' | 'musicOn' | 'sfxOn',
): HTMLElement {
  // (a label would hand a tap on its words to the switch)
  const wrapper = document.createElement(onKey ? 'div' : 'label')
  wrapper.className = 'ebs-setting'
  const heading = document.createElement('span')
  heading.className = 'ebs-setting-heading'
  const label = document.createElement('span')
  label.textContent = labelText
  const valueText = document.createElement('output')
  valueText.className = 'ebs-setting-value'
  const input = document.createElement('input')
  input.className = 'ebs-range'
  input.type = 'range'
  input.min = String(min)
  input.max = String(max)
  input.step = String(step)
  input.setAttribute('aria-label', labelText)

  const renderValue = (): void => {
    const value = Number(input.value)
    valueText.value = format(value)
    valueText.textContent = format(value)
  }

  input.addEventListener('input', () => {
    const value = Number(input.value)
    if (!Number.isFinite(value)) return
    // whoever turns it up wants to hear it
    persistAndNotify({ ...currentSettings(), [key]: value, ...(onKey && value > 0 ? { [onKey]: true } : null) })
    render(currentSettings())
  })

  heading.append(label, valueText)
  const power = onKey ? document.createElement('button') : null
  if (power && onKey) {
    power.type = 'button'
    power.className = 'ebs-power'
    power.setAttribute('role', 'switch')
    power.setAttribute('aria-label', labelText)
    power.addEventListener('click', () => {
      persistAndNotify({ ...currentSettings(), [onKey]: !currentSettings()[onKey] })
      render(currentSettings())
    })
    heading.append(power)
  }
  wrapper.append(heading, input)
  wrapper.dataset.setting = key

  const render = (settings: Settings): void => {
    input.value = String(settings[key])
    renderValue()
    if (power && onKey) {
      power.textContent = settings[onKey] ? 'On' : 'Off'
      power.setAttribute('aria-checked', String(settings[onKey]))
      input.style.opacity = settings[onKey] ? '' : '0.45'
    }
  }

  wrapper.addEventListener('ebs-render-setting', ((event: Event) => {
    const custom = event as CustomEvent<Settings>
    render(custom.detail)
  }) as EventListener)

  render(currentSettings())
  return wrapper
}

function makeToggle(key: 'invertY' | 'simpleControls' | 'comboAssist' | 'autoBlock' | 'elementAdvantage' | 'showFps' | 'screenShake' | 'vibration' | 'damageNumbers' | 'reduceMotion' | 'cinematic', labelText: string): HTMLElement {
  const wrapper = document.createElement('label')
  wrapper.className = 'ebs-setting ebs-toggle'
  const label = document.createElement('span')
  label.textContent = labelText
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('aria-label', labelText)
  input.addEventListener('change', () => {
    persistAndNotify({ ...currentSettings(), [key]: input.checked })
  })
  wrapper.append(label, input)
  wrapper.dataset.setting = key
  const render = (settings: Settings): void => {
    input.checked = settings[key]
  }
  wrapper.addEventListener('ebs-render-setting', ((event: Event) => {
    const custom = event as CustomEvent<Settings>
    render(custom.detail)
  }) as EventListener)
  render(currentSettings())
  return wrapper
}

function renderPanel(panel: HTMLElement): void {
  const settings = currentSettings()
  const controls = panel.querySelectorAll<HTMLElement>('[data-setting]')
  for (const control of controls) {
    control.dispatchEvent(new CustomEvent<Settings>('ebs-render-setting', { detail: settings }))
  }
  const qualityChoices = panel.querySelectorAll<HTMLButtonElement>('.ebs-quality-choice')
  for (const button of qualityChoices) {
    button.setAttribute('aria-pressed', String(button.dataset.quality === settings.quality))
  }
  for (const button of panel.querySelectorAll<HTMLButtonElement>('.ebs-tod-choice')) {
    button.setAttribute('aria-pressed', String(button.dataset.tod === settings.timeOfDay))
  }
  for (const button of panel.querySelectorAll<HTMLButtonElement>('.ebs-color-choice')) {
    button.setAttribute('aria-pressed', String(button.dataset.colors === settings.teamColors))
  }
  for (const button of panel.querySelectorAll<HTMLButtonElement>('.ebs-stance-choice')) {
    button.setAttribute('aria-pressed', String(button.dataset.stance === settings.fightStance))
  }
  for (const button of panel.querySelectorAll<HTMLButtonElement>('.ebs-assist-choice')) {
    button.setAttribute('aria-pressed', String(button.dataset.assist === settings.camAssist))
  }
  for (const button of panel.querySelectorAll<HTMLButtonElement>('.ebs-chatter-choice')) {
    button.setAttribute('aria-pressed', String(button.dataset.chatter === settings.battleChatter))
  }
}

function setQuality(quality: Quality): void {
  persistAndNotify({ ...currentSettings(), quality })
  const panel = document.getElementById('ebs-settings-panel')
  if (panel) renderPanel(panel)
}

function detachSettingsKeys(): void {
  if (!settingsKeyHandler) return
  document.removeEventListener('keydown', settingsKeyHandler, true)
  settingsKeyHandler = undefined
}

function closeSettings(onClose?: () => void): void {
  const overlay = document.getElementById('ebs-settings-overlay')
  if (!overlay) return
  detachSettingsKeys()
  overlay.remove()
  syncSettingsButton()
  onClose?.()
}

export function getSettings(): Settings {
  return copySettings(currentSettings())
}

export function onSettingsChange(fn: (s: Settings) => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** The character designer's button in the panel (game.ts says what opens it; none without). */
let openDesigner: (() => void) | null = null
export function setDesignerOpener(open: (() => void) | null): void {
  openDesigner = open
}

/** The Faction Picker's button in the panel, the same way. */
let openFaction: (() => void) | null = null
export function setFactionOpener(open: (() => void) | null): void {
  openFaction = open
}

export function openSettings(opts: { accent: string; onClose?: () => void; tab?: SettingsTab }): void {
  ensureStyles()
  if (document.getElementById('ebs-settings-overlay')) return
  currentAccent = opts.accent || '#e2b84a'

  const overlay = document.createElement('div')
  overlay.id = 'ebs-settings-overlay'
  overlay.className = 'ebs-settings-overlay'
  overlay.style.setProperty('--ebs-accent', currentAccent)

  const panel = document.createElement('section')
  panel.id = 'ebs-settings-panel'
  panel.className = 'ebs-settings-panel'
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-modal', 'true')
  panel.setAttribute('aria-labelledby', 'ebs-settings-title')
  panel.tabIndex = -1

  const title = document.createElement('h2')
  title.id = 'ebs-settings-title'
  title.className = 'ebs-settings-title'
  title.textContent = 'Settings'


  const sensitivity = makeSlider('lookSensitivity', 'Look sensitivity', 0.3, 2, 0.1, (value) => value.toFixed(1))
  const pct = (value: number): string => `${Math.round(value * 100)}%`
  const master = makeSlider('masterVolume', 'Master volume', 0, 1, 0.01, pct, 'masterOn')
  const music = makeSlider('musicVolume', 'Music', 0, 1, 0.01, pct, 'musicOn')
  const sfx = makeSlider('sfxVolume', 'Effects', 0, 1, 0.01, pct, 'sfxOn')
  const ambience = makeSlider('ambienceVolume', 'Ambience', 0, 1, 0.01, pct)
  const voice = makeSlider('voiceVolume', 'Voices', 0, 1, 0.01, pct)
  // Battle chatter (sound plan Step 4): how often fighters shout orders and war cries
  const chatter = document.createElement('div')
  chatter.className = 'ebs-quality'
  const chatterTitle = document.createElement('span')
  chatterTitle.className = 'ebs-quality-title'
  chatterTitle.textContent = 'Battle chatter (shouts and war cries)'
  const chatterOptions = document.createElement('div')
  chatterOptions.className = 'ebs-quality-options'
  chatterOptions.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))'
  chatterOptions.setAttribute('role', 'group')
  chatterOptions.setAttribute('aria-label', 'Battle chatter')
  for (const option of [
    { value: 'off' as const, label: 'Off' },
    { value: 'some' as const, label: 'Some' },
    { value: 'lots' as const, label: 'Lots' },
  ]) {
    const button = document.createElement('button')
    button.className = 'ebs-quality-choice ebs-chatter-choice'
    button.type = 'button'
    button.textContent = option.label
    button.dataset.chatter = option.value
    button.setAttribute('aria-pressed', 'false')
    button.addEventListener('click', () => {
      persistAndNotify({ ...currentSettings(), battleChatter: option.value })
      renderPanel(panel)
    })
    chatterOptions.append(button)
  }
  chatter.append(chatterTitle, chatterOptions)
  const invert = makeToggle('invertY', 'Invert look')
  const assist = makeToggle('comboAssist', 'Combo assist (picks the ender for you)') // combat-depth 16
  const autoBlock = makeToggle('autoBlock', 'Auto block (blocks blows from the front while you are not attacking)')
  const advantage = makeToggle('elementAdvantage', 'Element advantage (Water > Fire > Air > Earth > Water)') // combat-depth 20
  const fps = makeToggle('showFps', 'Show FPS')
  const shake = makeToggle('screenShake', 'Screen shake')
  const buzz = makeToggle('vibration', 'Vibration')
  const shakeAmount = makeSlider('shakeIntensity', 'Shake intensity', 0, 1, 0.05, (value) => `${Math.round(value * 100)}%`)
  const numbers = makeToggle('damageNumbers', 'Damage numbers')
  const calm = makeToggle('reduceMotion', 'Reduce motion')
  const cine = makeToggle('cinematic', 'Cinematic')
  const camFar = makeSlider('cameraDistance', 'Camera distance', 0.8, 1.3, 0.05, pct)
  const fov = makeSlider('fieldOfView', 'Field of view', -8, 17, 1, (value) => `${58 + value}°`)
  const hud = makeSlider('hudScale', 'HUD size', 0.85, 1.25, 0.05, pct)

  const quality = document.createElement('div')
  quality.className = 'ebs-quality'
  const qualityTitle = document.createElement('span')
  qualityTitle.className = 'ebs-quality-title'
  qualityTitle.textContent = 'Quality'
  quality.append(qualityTitle)

  const qualityOptions = document.createElement('div')
  qualityOptions.className = 'ebs-quality-options'
  qualityOptions.setAttribute('role', 'group')
  qualityOptions.setAttribute('aria-label', 'Graphics quality')

  const qualityLabels: Array<{ value: Quality; label: string }> = [
    { value: 'auto', label: 'Auto' },
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
  ]

  for (const option of qualityLabels) {
    const button = document.createElement('button')
    button.className = 'ebs-quality-choice'
    button.type = 'button'
    button.textContent = option.label
    button.dataset.quality = option.value
    button.setAttribute('aria-pressed', 'false')
    button.addEventListener('click', () => setQuality(option.value))
    qualityOptions.append(button)
  }
  quality.append(qualityOptions)

  // Time of day: three looks for the sky and light (sky.ts).
  const tod = document.createElement('div')
  tod.className = 'ebs-quality'
  const todTitle = document.createElement('span')
  todTitle.className = 'ebs-quality-title'
  todTitle.textContent = 'Time of day'
  const todOptions = document.createElement('div')
  todOptions.className = 'ebs-quality-options'
  todOptions.setAttribute('role', 'group')
  todOptions.setAttribute('aria-label', 'Time of day')
  const todLabels: Array<{ value: TimeOfDay; label: string }> = [
    { value: 'gold', label: 'Golden hour' },
    { value: 'dawn', label: 'Dawn mist' },
    { value: 'dusk', label: 'Overcast dusk' },
    { value: 'night', label: 'Moonlit night' },
  ]
  for (const option of todLabels) {
    const button = document.createElement('button')
    button.className = 'ebs-quality-choice ebs-tod-choice'
    button.type = 'button'
    button.textContent = option.label
    button.dataset.tod = option.value
    button.setAttribute('aria-pressed', 'false')
    button.addEventListener('click', () => {
      persistAndNotify({ ...currentSettings(), timeOfDay: option.value })
      renderPanel(panel)
    })
    todOptions.append(button)
  }
  tod.append(todTitle, todOptions)

  // Fight stance (look plan Step 37.2): when the captain squares up to a foe.
  const stance = document.createElement('div')
  stance.className = 'ebs-quality'
  const stanceTitle = document.createElement('span')
  stanceTitle.className = 'ebs-quality-title'
  stanceTitle.textContent = 'Fight stance (face your foe)'
  const stanceOptions = document.createElement('div')
  stanceOptions.className = 'ebs-quality-options'
  stanceOptions.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))'
  stanceOptions.setAttribute('role', 'group')
  stanceOptions.setAttribute('aria-label', 'Fight stance')
  for (const option of [
    { value: 'auto' as const, label: 'Auto' },
    { value: 'manual' as const, label: 'Lock-on only' },
    { value: 'off' as const, label: 'Off' },
  ]) {
    const button = document.createElement('button')
    button.className = 'ebs-quality-choice ebs-stance-choice'
    button.type = 'button'
    button.textContent = option.label
    button.dataset.stance = option.value
    button.setAttribute('aria-pressed', 'false')
    button.addEventListener('click', () => {
      persistAndNotify({ ...currentSettings(), fightStance: option.value })
      renderPanel(panel)
    })
    stanceOptions.append(button)
  }
  stance.append(stanceTitle, stanceOptions)

  // Camera follow (look plan Step 50): eases behind your run when you leave the look area alone.
  const camFollow = document.createElement('div')
  camFollow.className = 'ebs-quality'
  const assistTitle = document.createElement('span')
  assistTitle.className = 'ebs-quality-title'
  assistTitle.textContent = 'Camera follow (when you run)'
  const assistOptions = document.createElement('div')
  assistOptions.className = 'ebs-quality-options'
  assistOptions.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))'
  assistOptions.setAttribute('role', 'group')
  assistOptions.setAttribute('aria-label', 'Camera follow')
  for (const option of [
    { value: 'off' as const, label: 'Off' },
    { value: 'gentle' as const, label: 'Gentle' },
    { value: 'strong' as const, label: 'Strong' },
  ]) {
    const button = document.createElement('button')
    button.className = 'ebs-quality-choice ebs-assist-choice'
    button.type = 'button'
    button.textContent = option.label
    button.dataset.assist = option.value
    button.setAttribute('aria-pressed', 'false')
    button.addEventListener('click', () => {
      persistAndNotify({ ...currentSettings(), camAssist: option.value })
      renderPanel(panel)
    })
    assistOptions.append(button)
  }
  camFollow.append(assistTitle, assistOptions)

  // Team colours: the elements' own, or a set that stays apart for colour blindness (palette.ts).
  const colors = document.createElement('div')
  colors.className = 'ebs-quality'
  const colorsTitle = document.createElement('span')
  colorsTitle.className = 'ebs-quality-title'
  colorsTitle.textContent = 'Team colours (HUD, radar, posts)'
  const colorOptions = document.createElement('div')
  colorOptions.className = 'ebs-quality-options'
  colorOptions.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))'
  colorOptions.setAttribute('role', 'group')
  colorOptions.setAttribute('aria-label', 'Team colours')
  for (const option of [
    { value: 'element' as const, label: 'Element colours' },
    { value: 'safe' as const, label: 'Colour-blind safe' },
  ]) {
    const button = document.createElement('button')
    button.className = 'ebs-quality-choice ebs-color-choice'
    button.type = 'button'
    button.textContent = option.label
    button.dataset.colors = option.value
    button.setAttribute('aria-pressed', 'false')
    button.addEventListener('click', () => {
      persistAndNotify({ ...currentSettings(), teamColors: option.value })
      renderPanel(panel)
    })
    colorOptions.append(button)
  }
  colors.append(colorsTitle, colorOptions)

  // Tabs so the panel fits a phone held sideways without scrolling.
  const groups: Record<SettingsTab, HTMLElement[]> = {
    sound: [master, music, sfx, ambience, voice, chatter],
    controls: [sensitivity, invert, assist, autoBlock, advantage, buzz, stance, camFollow], // combat-depth 16 / 20: assist, advantage
    moves: [], // (loadout-panel.ts fills it, once it is looked at)
    display: [camFar, fov, fps, numbers, cine, quality, tod],
    access: [hud, calm, shake, shakeAmount, colors],
  }
  const tabNames: Record<SettingsTab, string> = { sound: 'Sound', controls: 'Controls', moves: 'Moves', display: 'Display', access: 'Access' }
  const tabs = document.createElement('div')
  tabs.className = 'ebs-tabs'
  tabs.setAttribute('role', 'tablist')
  const pages: HTMLElement[] = []
  let loadouts: ReturnType<typeof makeLoadoutPanel> | null = null
  const showTab = (tab: SettingsTab): void => {
    lastTab = tab
    for (const b of tabs.querySelectorAll<HTMLButtonElement>('.ebs-tab')) b.setAttribute('aria-selected', String(b.dataset.tab === tab))
    const at = pages.findIndex((page) => page.dataset.tab === 'moves')
    if (tab === 'moves' && !loadouts) {
      loadouts = makeLoadoutPanel()
      loadouts.el.dataset.tab = 'moves'
      loadouts.el.setAttribute('role', 'tabpanel')
      pages[at].replaceWith(loadouts.el)
      pages[at] = loadouts.el
    }
    for (const page of pages) page.hidden = page.dataset.tab !== tab
    reset.textContent = tab === 'moves' ? 'Reset to Default' : 'Reset to defaults'
  }
  for (const tab of Object.keys(groups) as SettingsTab[]) {
    const button = document.createElement('button')
    button.className = 'ebs-tab'
    button.type = 'button'
    button.setAttribute('role', 'tab')
    button.dataset.tab = tab
    button.textContent = tabNames[tab]
    button.addEventListener('click', () => showTab(tab))
    tabs.append(button)
    const page = document.createElement('div')
    page.className = 'ebs-settings-fields'
    page.dataset.tab = tab
    page.setAttribute('role', 'tabpanel')
    page.append(...groups[tab])
    pages.push(page)
  }
  const actions = document.createElement('div')
  actions.className = 'ebs-settings-actions'

  const reset = document.createElement('button')
  reset.className = 'ebs-action ebs-reset'
  reset.type = 'button'
  reset.textContent = 'Reset to defaults'
  reset.addEventListener('click', () => {
    if (lastTab === 'moves') return loadouts?.reset()
    persistAndNotify(copySettings(DEFAULTS))
    renderPanel(panel)
  })

  const done = document.createElement('button')
  done.className = 'ebs-action ebs-action-primary'
  done.type = 'button'
  done.textContent = 'Done'
  done.addEventListener('click', () => closeSettings(opts.onClose))

  if (openDesigner) {
    const character = document.createElement('button')
    character.className = 'ebs-action ebs-character'
    character.type = 'button'
    character.textContent = 'Character designer'
    character.addEventListener('click', () => {
      closeSettings(opts.onClose)
      openDesigner?.()
    })
    actions.append(character)
  }
  if (openFaction) {
    const faction = document.createElement('button')
    faction.className = 'ebs-action ebs-faction'
    faction.type = 'button'
    faction.textContent = 'Faction'
    faction.addEventListener('click', () => {
      closeSettings(opts.onClose)
      openFaction?.()
    })
    actions.append(faction)
  }
  const tips = document.createElement('button')
  tips.className = 'ebs-action ebs-tips'
  tips.type = 'button'
  tips.textContent = 'Controls & Tips'
  tips.addEventListener('click', () => {
    closeSettings(opts.onClose)
    openOnboarding()
  })
  actions.append(tips, reset, done)
  panel.append(title, tabs, ...pages, actions)
  showTab(opts.tab ?? lastTab)
  overlay.append(panel)

  const stopGameEvent = (event: Event): void => {
    event.stopPropagation()
  }

  for (const eventName of [
    'pointerdown', 'pointerup', 'pointermove', 'pointercancel',
    'touchstart', 'touchend', 'touchmove', 'touchcancel',
    'click', 'dblclick', 'contextmenu',
  ]) {
    overlay.addEventListener(eventName, stopGameEvent)
  }

  overlay.addEventListener(
    'wheel',
    (event: WheelEvent) => {
      // (the list of moves scrolls)
      if (!(event.target instanceof Element && event.target.closest('.ebl5-pool'))) event.preventDefault()
      event.stopPropagation()
    },
    { passive: false },
  )

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      closeSettings(opts.onClose)
      return
    }
    event.stopImmediatePropagation()
    if (event.key !== 'Tab') event.preventDefault()
  }

  detachSettingsKeys()
  settingsKeyHandler = onKeyDown
  document.addEventListener('keydown', onKeyDown, true)

  document.body.append(overlay)
  if (document.pointerLockElement) document.exitPointerLock()

  renderPanel(panel)
  syncSettingsButton()
  done.focus({ preventScroll: true })
}

export function addSettingsButton(): void {
  ensureStyles()
  if (!document.getElementById('ebs-settings-button')) {
    const button = document.createElement('button')
    button.id = 'ebs-settings-button'
    button.className = 'ebs-settings-button'
    button.type = 'button'
    button.textContent = '⚙'
    button.setAttribute('aria-label', 'Open settings')
    button.title = 'Settings'
    button.addEventListener('click', () => {
      openSettings({ accent: currentAccent })
    })
    document.body.append(button)
  }
  if (!settingsButtonObserver) {
    settingsButtonObserver = new MutationObserver(syncSettingsButton)
    settingsButtonObserver.observe(document.body, { attributes: true, attributeFilter: ['data-state'] })
  }
  syncSettingsButton()
}
