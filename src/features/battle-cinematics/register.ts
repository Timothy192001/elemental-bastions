// Battle cinematics plugin:
// - Crisp pooled floating hit/crit/parry/KO callouts (faction-tinted, zero layout thrash, phone-safe)
// - Subtle ~0.35s slow-mo finisher pulse on Arena KO and Siege wave/boss clears
// - Smooth victory/defeat camera orbit around the hero and surviving squad
// - Match-summary stats injected into the existing Victory/Defeat result screen (zero new HUD buttons)
import * as THREE from 'three'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { CharacterFlair } from '../../character/flair.ts'
import { CombatText } from '../../game/combat-text.ts'
import { ELEMENTS, type ElementId } from '../../game/elements.ts'
import { GameFeel } from '../../game/feel.ts'
import { FxBus } from '../../game/fx.ts'
import { isDuelMode, type ModeId } from '../../game/modes.ts'
import { getSettings } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CalloutPool } from './callouts.ts'
import {
  beginOrbit,
  classifyCallout,
  computeSquadCenter,
  createMatchLedger,
  createOrbitState,
  createSlowMoPulse,
  recordEnemyDefeated,
  recordHit,
  recordParry,
  recordWaveCleared,
  resetLedger,
  resetSlowMo,
  stepLedger,
  stepOrbit,
  stepSlowMo,
  triggerSlowMo,
  type Vec3Like,
} from './rules.ts'
import { injectBattleStyles } from './styles.ts'
import { MatchSummaryView } from './summary.ts'

/** Pre-allocated scratch buffers so update() allocates zero bytes per tick. */
const TMP_DIR = new THREE.Vector3()
const TMP_HERO: Vec3Like = { x: 0, y: 0, z: 0 }
const TMP_CENTER: Vec3Like = { x: 0, y: 0, z: 0 }
const TMP_EYE: Vec3Like = { x: 0, y: 0, z: 0 }
const TMP_AIM: Vec3Like = { x: 0, y: 0, z: 0 }
const CAM_FROM: [number, number, number] = [0, 0, 0]
const CAM_TO: [number, number, number] = [0, 0, 0]
const ALLY_CAP = 12
const ALLY_POOL: Vec3Like[] = Array.from({ length: ALLY_CAP }, () => ({ x: 0, y: 0, z: 0 }))

/** In 1v1 duels, let hero-victory-emotes finish its initial close-up settle before gently orbiting. */
const DUEL_ORBIT_DELAY_SEC = 1.65

function elementFromColor(color: number, fallback: ElementId): ElementId {
  if (color === ELEMENTS.fire.accent || color === ELEMENTS.fire.armor) return 'fire'
  if (color === ELEMENTS.water.accent || color === ELEMENTS.water.armor) return 'water'
  if (color === ELEMENTS.earth.accent || color === ELEMENTS.earth.armor) return 'earth'
  if (color === ELEMENTS.air.accent || color === ELEMENTS.air.armor) return 'air'
  return fallback
}

function isBossName(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.includes('warlord') || lower.includes('boss') || lower.includes('champion')
}

function parseWaveBanner(text: string): number {
  const m = /\bwave\s+(\d+)/i.exec(text)
  return m ? Number.parseInt(m[1], 10) : 0
}

export function createBattleCinematics(): FeaturePlugin {
  const ledger = createMatchLedger()
  const slowMo = createSlowMoPulse()
  const orbit = createOrbitState()
  const summary = new MatchSummaryView()

  let pool: CalloutPool | null = null
  let unstyle: (() => void) | null = null
  let ctxRef: FeatureContext | null = null

  let lastPhase = ''
  let lastMode = ''
  let outcome: 'win' | 'lose' = 'win'
  let slowScale = 1
  let heavyWindow = 0
  let endingAge = 0
  let orbitPinned = false
  let lastPinnedX = 0
  let lastPinnedY = 0
  let lastPinnedZ = 0
  let seenWave = 0
  let seenBanner = ''
  let raidWave = 0
  let raidOver = false

  function reduceMotionOn(): boolean {
    try {
      return Boolean(getSettings().reduceMotion)
    } catch {
      return false
    }
  }

  function releaseCamera(ctx: FeatureContext): void {
    if (!orbitPinned) return
    orbitPinned = false
    orbit.active = false
    try {
      ctx.hook('pinCamera', null)
    } catch {
      // hook unavailable in non-match contexts
    }
  }

  function ownsCamera(ctx: FeatureContext): boolean {
    if (!orbitPinned) return true
    const p = ctx.camera.position
    return Math.hypot(p.x - lastPinnedX, p.y - lastPinnedY, p.z - lastPinnedZ) < 1.25
  }

  function resetMatch(ctx: FeatureContext): void {
    resetLedger(ledger)
    resetSlowMo(slowMo)
    slowScale = 1
    heavyWindow = 0
    endingAge = 0
    seenWave = 0
    seenBanner = ''
    releaseCamera(ctx)
    summary.hide()
    pool?.clear()
  }

  /** Collects nearby surviving squad positions from scene groups without allocating. */
  function gatherAllies(ctx: FeatureContext, hero: Vec3Like): number {
    let count = 0
    const children = ctx.scene.children
    for (let i = 0; i < children.length && count < ALLY_CAP; i++) {
      const obj = children[i]
      if (!obj.visible) continue
      const ud = obj.userData as { faction?: string; alive?: boolean; role?: string } | undefined
      if (!ud || ud.faction !== ctx.element || ud.alive === false || ud.role === 'player') continue
      const slot = ALLY_POOL[count]
      slot.x = obj.position.x
      slot.y = obj.position.y
      slot.z = obj.position.z
      if (Math.hypot(slot.x - hero.x, slot.z - hero.z) > 0.3) count++
    }
    return count
  }

  function syncCityRaid(ctx: FeatureContext): void {
    let raid: CityDefense | null = null
    try {
      raid = ctx.hook<CityDefense | null>('cityRaid')
    } catch {
      raid = null
    }
    if (!raid) {
      if (raidOver) {
        raidOver = false
        raidWave = 0
        summary.hide()
      }
      return
    }
    const curWave = raid.raid.wave
    if (curWave > raidWave && raidWave > 0) {
      recordWaveCleared(ledger, curWave - 1)
      triggerSlowMo(slowMo, reduceMotionOn())
    }
    raidWave = curWave

    if (raid.raid.over && !raidOver) {
      raidOver = true
      if (raid.raid.phase === 'held') {
        recordWaveCleared(ledger, Math.max(curWave, ledger.wavesCleared + 1))
        triggerSlowMo(slowMo, reduceMotionOn())
      }
    }
    if (raid.raid.over && typeof document !== 'undefined') {
      const card = document.querySelector('.ebcw-end:not([hidden]) > div')
      if (card) summary.show(card, ledger)
    } else if (!raid.raid.over && summary.visible) {
      summary.hide()
    }
  }

  return {
    id: 'battle-cinematics',
    label: 'Battle cinematics',

    mount(ctx) {
      ctxRef = ctx
      unstyle = typeof document !== 'undefined' ? injectBattleStyles(document) : null
      pool = typeof document !== 'undefined' ? new CalloutPool(ctx.hud || document.body) : null

      // Wrap CombatText.prototype.damage to capture hits, crits, and damage dealt
      const ctProto = CombatText.prototype
      const origDamage = ctProto.damage
      const wrappedDamage = (ctProto.damage = function (this: CombatText, x, y, z, amount, element, opts) {
        origDamage.call(this, x, y, z, amount, element, opts)
        if (!ctxRef || ctxRef.phase !== 'play') return
        if (opts?.heal || opts?.toPlayer) return
        const kind = classifyCallout(amount, { crit: Boolean(opts?.crit), heavy: heavyWindow > 0 })
        if (kind === 'crit') heavyWindow = 0
        recordHit(ledger, amount, kind === 'crit')
        pool?.spawn(kind, x, y, z, amount, element)
      })

      // Wrap CombatText.prototype.kill to capture enemies defeated and boss/warlord KOs
      const origKill = ctProto.kill
      const wrappedKill = (ctProto.kill = function (this: CombatText, killer, victim, opts) {
        origKill.call(this, killer, victim, opts)
        if (!ctxRef || (ctxRef.phase !== 'play' && ctxRef.phase !== 'ending')) return
        if (opts?.playerDied) return
        if (opts?.byPlayer || killer?.faction === ctxRef.element) {
          recordEnemyDefeated(ledger)
          const p = ctxRef.player()
          if (p) {
            pool?.spawn('ko', p.x + Math.sin(p.yaw) * 2.2, p.y + 0.4, p.z + Math.cos(p.yaw) * 2.2, 0, ctxRef.element)
          }
          if (victim && isBossName(victim.name)) {
            triggerSlowMo(slowMo, reduceMotionOn())
          }
        }
      })

      // Wrap FxBus.prototype.parry for crisp PARRY callouts and parry counting
      const fxProto = FxBus.prototype
      const origParry = fxProto.parry
      const wrappedParry = (fxProto.parry = function (this: FxBus, x, y, z, color) {
        origParry.call(this, x, y, z, color)
        if (!ctxRef || ctxRef.phase !== 'play') return
        recordParry(ledger)
        const el = elementFromColor(color, ctxRef.element)
        pool?.spawn('parry', x, y, z, 0, el)
      })

      // Wrap GameFeel.prototype.onHit and timeScale for heavy/finisher crit detection and ~0.35s KO slow-mo
      const feelProto = GameFeel.prototype
      const origOnHit = feelProto.onHit
      const wrappedOnHit = (feelProto.onHit = function (this: GameFeel, tier, right, up, k) {
        origOnHit.call(this, tier, right, up, k)
        if (tier === 'heavy' || tier === 'finisher') heavyWindow = 0.14
      })

      const origTimeScale = feelProto.timeScale
      const wrappedTimeScale = (feelProto.timeScale = function (this: GameFeel): number {
        const base = origTimeScale.call(this)
        return slowScale < 0.999 ? base * slowScale : base
      })

      // Wrap CharacterFlair.prototype.frame to read exact victory/defeat outcome
      const flairProto = CharacterFlair.prototype
      const origFrame = flairProto.frame
      const wrappedFrame = (flairProto.frame = function (this: CharacterFlair, dt, clock, player, foe, camera) {
        if (clock.over === 'win' || clock.over === 'lose') outcome = clock.over
        origFrame.call(this, dt, clock, player, foe, camera)
      })

      return () => {
        if (ctxRef) releaseCamera(ctxRef)
        summary.hide()
        pool?.dispose()
        pool = null
        unstyle?.()
        unstyle = null
        ctxRef = null
        if (ctProto.damage === wrappedDamage) ctProto.damage = origDamage
        if (ctProto.kill === wrappedKill) ctProto.kill = origKill
        if (fxProto.parry === wrappedParry) fxProto.parry = origParry
        if (feelProto.onHit === wrappedOnHit) feelProto.onHit = origOnHit
        if (feelProto.timeScale === wrappedTimeScale) feelProto.timeScale = origTimeScale
        if (flairProto.frame === wrappedFrame) flairProto.frame = origFrame
      }
    },

    onModeChange(ctx, mode) {
      if (mode !== lastMode) {
        lastMode = mode
        resetMatch(ctx)
        raidWave = 0
        raidOver = false
      }
    },

    update(ctx, dt) {
      const phase = ctx.phase
      const rm = reduceMotionOn()

      if (heavyWindow > 0) heavyWindow = Math.max(0, heavyWindow - dt)
      slowScale = stepSlowMo(slowMo, dt, rm)

      // Detect fresh match start
      if (phase !== lastPhase) {
        if ((phase === 'intro' || phase === 'play') && (lastPhase === '' || lastPhase === 'menu' || lastPhase === 'ended')) {
          resetMatch(ctx)
        } else if (phase === 'ending') {
          endingAge = 0
          triggerSlowMo(slowMo, rm)
        } else if (phase === 'menu') {
          releaseCamera(ctx)
          summary.hide()
          pool?.clear()
        }
        lastPhase = phase
      }

      const activePlay = phase === 'play' && !ctx.paused
      stepLedger(ledger, dt, activePlay)

      // Detect Last Stand / wave banner increments during play
      if (activePlay && typeof document !== 'undefined') {
        const countEl = document.getElementById('ebf-count')
        const banner = countEl && !countEl.hidden ? (countEl.textContent || '') : ''
        if (banner && banner !== seenBanner) {
          seenBanner = banner
          const w = parseWaveBanner(banner)
          if (w > seenWave && seenWave > 0) {
            recordWaveCleared(ledger, w - 1)
            triggerSlowMo(slowMo, rm)
          }
          if (w > seenWave) seenWave = w
        }
      }

      // City Siege / Defend wave & summary sync
      if (ctx.mode === 'city') {
        syncCityRaid(ctx)
      }

      // Update pooled callouts
      pool?.update(dt, ctx.camera)

      // Victory / defeat smooth camera orbit around hero + surviving squad
      if ((phase === 'ending' || phase === 'ended') && !ctx.paused && ctx.mode !== 'menu' && ctx.mode !== 'city' && ctx.mode !== 'base') {
        endingAge += dt
        const delay = isDuelMode(ctx.mode as ModeId) ? DUEL_ORBIT_DELAY_SEC : 0.25
        if (endingAge >= delay) {
          const hero = ctx.player()
          if (hero) {
            if (!orbit.active) {
              TMP_HERO.x = hero.x
              TMP_HERO.y = hero.y + heightAt(hero.x, hero.z)
              TMP_HERO.z = hero.z
              const allyCount = gatherAllies(ctx, TMP_HERO)
              computeSquadCenter(TMP_HERO, ALLY_POOL, allyCount, TMP_CENTER)
              ctx.camera.getWorldDirection(TMP_DIR)
              beginOrbit(orbit, outcome, ctx.camera.position, TMP_DIR, TMP_CENTER)
            }
            if (ownsCamera(ctx)) {
              TMP_HERO.x = hero.x
              TMP_HERO.y = hero.y + heightAt(hero.x, hero.z)
              TMP_HERO.z = hero.z
              const allyCount = gatherAllies(ctx, TMP_HERO)
              computeSquadCenter(TMP_HERO, ALLY_POOL, allyCount, TMP_CENTER)

              stepOrbit(
                orbit,
                dt,
                TMP_CENTER,
                rm,
                heightAt,
                (x, z) => {
                  try {
                    return ctx.hook<{ x: number; z: number; r: number } | null>('nearestWall', x, z)
                  } catch {
                    return null
                  }
                },
                TMP_EYE,
                TMP_AIM,
              )

              CAM_FROM[0] = TMP_EYE.x
              CAM_FROM[1] = TMP_EYE.y - heightAt(TMP_EYE.x, TMP_EYE.z)
              CAM_FROM[2] = TMP_EYE.z
              CAM_TO[0] = TMP_AIM.x
              CAM_TO[1] = TMP_AIM.y - heightAt(TMP_AIM.x, TMP_AIM.z)
              CAM_TO[2] = TMP_AIM.z
              try {
                ctx.hook('pinCamera', CAM_FROM, CAM_TO)
                orbitPinned = true
                lastPinnedX = TMP_EYE.x
                lastPinnedY = TMP_EYE.y
                lastPinnedZ = TMP_EYE.z
              } catch {
                orbitPinned = false
              }
            } else {
              // Another system (e.g., Photo Mode) moved the camera; yield cleanly
              orbitPinned = false
              orbit.active = false
            }
          }
        }
      } else if (orbitPinned) {
        releaseCamera(ctx)
      }

      // Inject match-summary stats into the existing Victory/Defeat #end sheet
      if (phase === 'ended' && typeof document !== 'undefined') {
        const endRoot = document.getElementById('end')
        const sheet = endRoot && !endRoot.hidden ? endRoot.querySelector('.sheet') : null
        if (sheet) {
          summary.show(sheet, ledger)
        }
      } else if (ctx.mode !== 'city' && summary.visible) {
        summary.hide()
      }
    },
  }
}

export default createBattleCinematics()
