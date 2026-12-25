import { CITY_NIGHT } from './city-look.ts'
import { newPacer, paceFrame } from './frame-pace.ts'
import { windowGlow } from './city-weather.ts'
import { lookFor } from './map-look.ts'
import { GROUND_DETAIL, ROCK_SWAPS } from './nature.ts'
import * as THREE from 'three'
import { ART_CLIP, BEND_CLIP, SIG_CLIP, kitClip } from './move-anim.ts'
import { AudioBus, type SoundSpot } from './audio.ts'
import { heldIn } from '../audio/held-events.ts'
import {
  BRAIN,
  type BrainTuning,
  assess,
  closeIn,
  gatherDecision,
  hash01,
  retreatDecision,
  retreatPoint,
  slotBase,
  slotOffset,
  type Attacker,
} from './brain.ts'
import { GameFeel } from './feel.ts'
import { CombatText } from './combat-text.ts'
import { FxBus } from './fx.ts'
import { FIRE, bladeFx, bladeShowing, heatGlow, perFrame, tipGlow } from './fire-fx.ts'
import { FireVisuals } from './fire-visuals.ts'
import { WATER, bladeFx as waterBladeFx, bladeShowing as waterShowing, dripRate, frostLevel, soakLevel } from './water-fx.ts'
import { StrikeVisuals } from './strike-visuals.ts'
import { STRIKE, STRIKE_CUE, arcRoll, trailShows } from './strike-fx.ts'
import { ComboHud } from './combo-hud.ts'
import { countHit, dropCount, newCount, stepCount, type ComboCount } from './combo-count.ts'
import { WaterVisuals, syncWaterLight } from './water-visuals.ts'
import { EARTH, alongPath, bladeFx as earthBladeFx, shakeAt, wallRise } from './earth-fx.ts'
import { EarthVisuals, rockGeometry, rockMaterial, stoneWall } from './earth-visuals.ts'
import { fireballMaterial } from './technique-visuals.ts'
import { AIR, bladeFx as airBladeFx, hitLift, pressesAlong, streakStrength } from './air-fx.ts'
import { AirVisuals, airShotLook } from './air-visuals.ts'
import { HurtOverlay } from './hurt-overlay.ts'
import { arcAngle, hitWeight, hurtTier, staggerTime, staggers } from './hurt.ts'
import { BOT_TECH, TECH, botTechWait, botTechnique, techFor, type TechId } from './techniques.ts'
import { BOT_KIT, KIT, KIT_BUTTON, KIT_LISTS, KIT_NAME, affordLevel, botKit, botKitWait, canPound, chargeCost, chargeLevel, kitCost, nextKit, wallLeft, type BotKitMove, type KitButton, type KitSlot } from './kit.ts'
import { KitRunner, type KitHost } from './kit-run.ts'
import { CHEST, StormRunner } from './storm-run.ts'
import {
  STORM, botStormBlasts, botStormFires, botStormSteer, botWantsStorm, canStart, hoverStep, isAssist, isMulti, riseHeight, stormDamage, stormGain, stormLeft,
  type StormEvent,
} from './storm.ts'
import { StormHud } from './storm-hud.ts'
import { TechniqueRunner, type TechUnit } from './techniques-run.ts'
import { Glances, type GlanceIn } from './glance-run.ts'
import { animateWithReactions, gettingUpSafely } from '../combat/hit-reactions/index.ts'
import { HIT_SQUASH, REACT, downTilt, downTime, finishBlend, flinch, finishScale, hitSide, knocksDown, squashAt, squashScale, type HitSide } from './react.ts'
import {
  SIGNATURE, angleDiff, fissureAim, flameTicks, inFlame, sigCost, stepEnergy, tornadoLevel, tornadoPull, turnToward as steerTo,
  whipAngle,
} from './signature.ts'
import { SignatureVisuals, type Twister } from './signature-visuals.ts'
import { pillarHeight } from './pillar-look.ts'
import { PillarVisuals } from './pillar-visuals.ts'
import { BOOST, surgeHeight } from './jump-boost.ts'
import { JumpBoosts, type BoostFeet } from './jump-boost-visuals.ts'
import { FistVisuals } from './fist-visuals.ts'
import { DASH_FX, FIST, fistLevel, pushLevel, thrustDir, thrustPoint } from './punch-fx.ts'
import { ART_FX, cineBlend, cineSpot, inArt, wantsCine, warnLevel, ART_CINE } from './art-fx.ts'
import {
  ART,
  BASE_POS,
  ELEMENTS,
  FIELD_LIMIT,
  LAYOUTS,
  ORDER,
  STAT,
  WORLD_HALF,
  hexCss,
  type ElementId,
} from './elements.ts'
import { Input } from './input.ts'
import { enterPlayMode } from './mobile.ts'
import { Minimap, type MapStructure } from './minimap.ts'
import { MusicBus } from './music.ts'
import { SCORE, easeTension, moodTarget } from './score.ts'
import { Soundscape } from './soundscape.ts'
import { poundSpeed } from './pound-pose.ts'
import { Posts, type PostUnit, type PostView } from './posts.ts'
import { CONQUEST_POSTS, pickPost, spawnPost, startOwners, startTickets } from './conquest.ts'
import { PostVisuals } from './post-visuals.ts'
import { CharacterFlair } from '../character/flair.ts'
import { BOT_MOVE, SKILL, comboLength, dodgeShot, guardPlan, isExpert, normalizeDifficulty, pickRivalCore, strafePick, wantsFlight, wanderAngle, type Difficulty, type Skill } from './bot-skill.ts'
import { PerfGovernor } from './perf.ts'
import { PostFX } from './post.ts'
import { openProgress, recordEvent } from './progress.ts'
import { sphereSeen, stepFade } from './lod.ts'
import { closeFactionPicker, factionPickerOpen, openFactionPicker } from '../bases/factions/choice.ts'
import { loadBasesSave } from '../bases/factions/save/index.ts'
import { makeAccountCard, recordMatch, getAccount } from './account-panel.ts'
import { progression } from '../progression/index.ts'
import { getDesign, isPlain, normalizeDesign, plainDesign, setDesign, type OutfitTier } from './character-design.ts'
import { city } from '../bases/integration/city-details/index.ts'
import { stage2, type FightEnd } from '../bases/integration/stage2/index.ts'
import { Stage3, gateStance, madeUp, siegeMap, siegeOf, type Stage3Start } from '../bases/integration/stage3/index.ts'
import { stage4 } from '../bases/integration/stage4/index.ts'
import { stage5 } from '../bases/integration/stage5/index.ts'
import { features } from '../features/registry.ts'
import type { FeatureContext } from '../features/types.ts'
import { toElement, type FactionId } from '../bases/core/index.ts'
import { designerInfo, designerOpen, makeDesignerCard, openDesigner } from './character-designer.ts'
import { gearInfo, wearGear } from './gear.ts'
import { hubInfo, hubUp, mountHub } from '../hub/hub.ts'
import { shopInGame } from '../shop/in-game.ts'
import { assaultBestLine, levelFor, standBestLine } from './account.ts'
import { assaultMood, flyoverAt, flyoverDone, flyoverPath, flyoverTime, lineCall, lineKind, newAssaultCalls, throneCall, ticketCall, wantsFlyover, type AssaultCalls, type FlyKey } from './assault-calls.ts'
import {
  addSettingsButton,
  getSettings,
  onSettingsChange,
  openSettings,
  setDesignerOpener,
  setFactionOpener,
  setSettingsAccent,
  type Settings,
} from './settings.ts'
import { addHelpButton, showTutorial } from './tutorial.ts'
import {
  disposeFigure,
  makeCrowd,
  crowdFigureLive,
  makeFigure,
  poseFigure,
  preloadFigures,
  tryWearGlb,
  wearCaptain,
  type Figure,
  type FigureRoll,
} from './samurai.ts'
import {
  endFlip,
  FLIGHT,
  MOVE,
  stepFlipAim,
  type FlipAim,
  PILLAR,
  type PillarDeny,
  isDashing,
  isDodging,
  isSliding,
  isCharging,
  dodgeDuration,
  isInvulnerable,
  launchUp,
  makeMoveState,
  resetMove,
  stepMove,
  stopFlight,
  type FlightKind,
  type MoveIntent,
  type MoveState,
} from './move.ts'
import { GroundMarks } from './ground-marks.ts'
import { GroundDecals } from './ground-decals.ts'
import { BlobShadows } from './blob-shadows.ts'
import { SquadBanners } from './squad-banner-visuals.ts'
import { MOVE_FEEL, slopeSpeedK } from './move-feel.ts'
import { IMPACT, impactLevel, shakeFor, slamStun, stripInto, wallImpact } from './impact.ts'
import { PORTRAIT, centreAim, portraitShare } from './portrait-cam.ts'
import { FLIGHT_FEEL, trailLevel } from './flight-feel.ts'
import { SEE, SEE_THROUGH } from './see-through.ts'
import { type LandKind, groundReaction } from './landing.ts'
import { VAULT, findVault, vaultHeight, type LowObstacle } from './traverse.ts'
import { RUINS } from './ruins.ts'
import { LOCK, STEP_IN, STRAFE, newStance, stepInDistance, stepInTime, orbitWant, pickTarget, shouldDrop, stepStance, strafeLegs, switchTarget, stanceDodgeDir, type LockFoe, type StanceMode } from './lockon.ts'
import { SQUAD_BANNER, bannerKind, holdBanner, poleFor, streamBack } from './squad-banners.ts'
import { SUN_SHADOW, shadowCentre, snapToTexel } from './sun-shadow.ts'
import { localTint, type CitySpot as LightCity } from './local-light.ts'
import { gradeFor } from './grade.ts'
import { MARKS, clearMarks, fadeMarks, markHit, newMarks, type Marks } from './marks.ts'
import { TONE, easeExposure, eyeTarget, insideCity, isToneCurve, type ToneCurve } from './exposure.ts'
import { ART_SFX, ELEMENT_SFX, FLIGHT_SFX, landCues, shotSize } from './element-sfx.ts'
import { SPRINT_FX, footSound, paceFor, stepPuff, surfaceAt as footSurface, type Pace, type Surface } from './footsteps.ts'
import { TRACKS, makeTrackState, stepTracks, type Mark, type TrackState } from './tracks.ts'
import { RIPPLES, makeWade, stepWade, type WadeState } from './ripples.ts'
import { PLANT_SHARE, WIND_CLOCK } from './wind.ts'
import { RAIN, normalizeWeather, pickWeather, weatherLook, type Weather } from './weather.ts'
import { WeatherFX } from './weather-fx.ts'
import { makeMotion, type MotionPose } from './rig.ts'
import { frameGate } from './frame-gate.ts'
import { YAW_EASE, animInterval, easeYaw, wrapAngle, yawRate } from './smooth.ts'
import { CAPTAIN_BUILDS, COAT, CROWD_LEVEL, RIM, harmonizeCaptain, loadCaptain, makeCaptainState, preloadCaptain, restartCaptain, trialLook, useTrialLook, type Captain } from './captain.ts'
import { Crowd } from './crowd.ts'
import {
  HORDE, H_DEAD, H_HOLD, H_MARCH, clearHorde, countNear, eachNear, hitArc, hitArea, hordeCap, hurtHorde, nearestHorde, newHorde, orderLine,
  rankSpots, spawnHorde, splitHorde, stepHorde, arrowsFlying, type Horde, type HordeFoe,
} from './horde.ts'
import { HordeVisuals } from './horde-visuals.ts'
import { blast, setBlastShake, shakeFor as blastShakeFor } from './impact-visuals.ts'
import { blastShake, setPowerBoost } from './move-power.ts'
import { bulwarkCollider, constructOn, nearOnSpan, rockRadius, setConstructLook, spanCircles, tall, wide } from './construct-look.ts'
import { TRIAL_RHYTHM, beatElement, beatSwings, beatWant, elementThrown, newBeat, stepBeat, type TrialBeat } from './trial-rhythm.ts'
import { MIGHT, mightK, mightTarget } from './element-might.ts'
import { DUEL_LOOK, hitBlast, wantsHitBlast } from './duel-look.ts'
import { ARMY as CROWD_ARMY, armySpot, cellKey, cellsAround, crowdPose, pickFull, gaitCycles, thinkInterval, type CrowdLook } from './army.ts'
import { HitConfirm, confirmKind } from './hit-confirm.ts'
import { REACH, feelWalls, nearAim, overHead, frameFoe, keepOut, lookStep, reachRise, stepReach } from './camera.ts'
import { hitTier, hopFor, isClash, kickOnScreen } from './hit-feel.ts'
import { DUEL_CAM, liftOver, makeDuelCam, outOfPosts, punchIn, stepDuelCam, turnShare } from './bending-cam.ts'
import { CAMERA, CORE_CAM, LOCK_CAM, RECENTER, coreCamSpot, wantsCoreCam, cameraFloor, lockSwing, lookAhead, makeCamFeel, recenterYaw, stepCamFeel, type CamAssist } from './camera.ts'
import { DEFAULT_TIME, SKIES, bounceColor, sunDirection, type TimeOfDay } from './sky.ts'
import './atmosphere.ts'
import { battlefieldSky } from './faction-sky.ts'
import { skyUniforms, skyMaterial, setSky } from './sky-dome.ts'
import { setCinematic } from './cinematic.ts'
import { runFacing } from './body-physics.ts'
import { BOWL, footGround, heightAt, inDeepLake, inMoat, surfaceAt } from './terrain.ts'
import { LAKE_MIST } from './surfaces.ts'
import { lakeMist, lakeWay } from './caldera.ts'
import { ContactShadows } from './contact-shadow.ts'
import { BOUNCE_LIGHT, groundBounce, hueToward, shadowOffset, type RGB } from './grounding.ts'
import { ARENA_LIGHT } from './arena-light.ts'
import { groundTintAt, pavedAt } from './ground-tint.ts'
import { FootKicks } from './foot-kick-visuals.ts'
import { groundOf, makeStance, stepLanding, stepPivot, KICK, type KickKind, type Stance } from './foot-kick.ts'
import { BLADE_GLOW } from './nature.ts'
import { swatchHex, teamHex, type TeamColors } from './palette.ts'
import { FLOW, canPause, countdownDone, countdownLabel, endScreen } from './flow.ts'
import { CLASSES, STEADY_REGEN, applyClass, auraDamage, normalizeClass, pickBotClass, type ClassId } from './classes.ts'
import { SQUAD, arriveK, bodyK, formSquads, holdsPost, leaderPace, leaderWaypoint, lineSpread, slotPoint, type Marcher, type SquadSlot } from './squad.ts'
import { LOB_GRAVITY as LOB_G, STARTER_DAMAGE, TOWERS, leadAim, lobVelocity, makeTower, splashShare, stepTower, windupGlow, type TowerState } from './towers.ts'
import {
  BENDS,
  BEND_TUNING,
  botBendChoice,
  cancelCharge,
  charged,
  launchShot,
  makeStrikeButton,
  pickDir,
  stepShot,
  stepStrikeButton,
  type BendDir,
  type BendMove,
  type Shot as BendFlight,
  type StrikeButton,
} from './bend.ts'
import {
  COMBO_LAST,
  COMBOS,
  blowGap,
  chainStep,
  isKick,
  nextBlow,
  cancelCombo,
  comboActive,
  makeCombo,
  resetCombo,
  stepCombo,
  type ComboHit,
  type ComboState,
} from './combo.ts'
import { COMBO_TUNING, comboConnected, cutBlow, flareCancel } from './combo.ts' // combat-depth 15
import {
  DEFAULT_MODE,
  MODES,
  MODE_ORDER,
  type ModeId,
  bastionOut,
  canReinforce,
  canRespawn,
  enemyBastion,
  freshView,
  getMode,
  armyCaps,
  armyScale,
  scaledBots,
  hostile,
  teamsFor,
  modeStatus,
  BEND_RIVAL,
  normalizeSetup,
  objectiveLine,
  reinforceEvery,
  type MatchSetup,
  type MatchView,
  type ModeDef,
  usesDepth,
  isDuelMode,
  trialPeople,
} from './modes.ts'
import { BODY, bodyGone, bodySink } from './bodies.ts'
import { LEGION, hasWarlord, legionStats, pickLegion, slingSpot, bruteIgnores, warlordDue, WARLORD, warlordSlams, warlordSlamWait, type LegionKind } from './legion.ts'
import { WarlordBar } from './warlord-bar.ts'
import { initSpawnPicker, type SpawnPicker } from './spawn-picker.ts'
import type { SpawnDetail } from './assault.ts'
import { legionCaptain } from './legion-look.ts'
import {
  ASSAULT, assaultDeath, assaultGoal, assaultLine, bandSpawn, garrisonSpawns, openSpawns, playerSpawn, spawnDetails, spawnName, stripAlong, suggestSpawn, linePips, newAssault, postAwake, postDefenders, stepAssault, throneBroken,
  throneOpen, zoneName, zoneOpen, type AssaultState, type ZoneState,
} from './assault.ts'
import { fortLines, fortressColliders, fortressFeatures, type FortFeature } from './fortress.ts'
import {
  RAM, SIEGE, TOOLS, breakShare, breakables, canBoard, cellOf, crossingAt, crossingPos, flowField, inMoatWater, lineClear, newRam, siegeDamage, siegeGrid,
  stepAlong, stepRam, toolTimes, type Crossing, type RamState, type SiegeGrid, type ToolKind,
} from './siege-tools.ts'
import { SIEGE_LOOK, SiegeVisuals } from './siege-visuals.ts'
import { breakCue } from './siege-sfx.ts'
import { WARBAND, fieldShares, type Squad, type SquadOrder } from './warband.ts'
import { getWarband } from './army-builder.ts'
import { HeroCards, type HeroCardView } from './hero-cards.ts'
import { initPhoneHud, phoneHud, showBrief } from './phone-hud.ts'
import { HERO, HEROES, allyHeroes, downedPulse, heroCall, heroHomes, heroPost, playerHero, reviveRate, ringHeal, stepRing, type HeroId, type MateView, type PostWorld } from './heroes.ts'
import { STAND, aliveCap, bledOut, endlessSize, newStand, revived, reviveStep, spawnPlan, standLine, standStatus, stepStand, type StandState, waveSize, wavesToWin } from './stand.ts'
import { CALLS, gateName, heartCall, newCalls, overrunCall, overrunText, standMood, waveCall, type CallState } from './stand-calls.ts'
import { SetupPanel } from './setup-panel.ts'
import { canStart as canStartTac, blowResult, guardTriangle, makeTactical, noteAction, onDeflect, onGuardBreak, perfectDeflect, staminaShare, stepTactical, type TacticalState } from './combat/tactical-combat.ts' // tactical non-spam combat
import { GUARD, dropGuard, makeGuard, resetGuard, resolveGuard, stepGuard, type GuardState } from './guard.ts'
// combat-depth 2: the combat lab (test hook only: dummy, scripted presses, event log)
// combat-depth 3: the combat runner (new combat rules run here, through a small host)
import { CombatRunner, type CombatHost, type CombatUnit } from './combat-run.ts'
import { BALANCE, type BalanceKind } from './balance.ts' // combat-depth 5
import { CombatHud, type SurgeView } from './combat-hud.ts' // combat-depth 5
import { EndingMarks } from './combat-marks.ts' // combat-depth 5
import { REWARD, parryExtra } from './rewards.ts' // combat-depth 6
import { wasPerfect } from './guard.ts' // combat-depth 6
import { stepRoot } from './guard.ts' // combat-depth 15
import { ASSIST, HIT_STOP, pickEnder } from './assist.ts' // combat-depth 16
import { EVADE, SHED, botSheds, perfectDodge, shedSpot } from './evade.ts' // combat-depth 7, 8
import { EvadeVisuals } from './evade-visuals.ts' // combat-depth 7
import { BOT_COMBAT, backsOff, guardKind, guardPress, botSurge } from './bot-combat.ts' // combat-depth 9
import { STYLE, styledSkill, wantsWall } from './fight-style.ts'
import { answerTo, keepAway, newEyes, spentFor, spot, wantsPunish, READ, READ_SKILL, type BendField, type Eyes } from './bot-react.ts'
import { botHeavy, type BotHeavyKind } from './bot-combat.ts' // combat-depth 17
import { AURA, applyAura, applyWorld, auraFor, makeAura, stepAura, worldAura, type AuraState } from './aura.ts' // combat-depth 18
import { lastBreathDone, lastBreathReady, makeLastBreath, type LastBreathState } from './surge.ts' // combat-depth 27
import { AwakenRunner } from './awaken-run.ts' // Tim 14 Dec: the Awakening's look and moves
import { AWAKEN_FX } from './awaken.ts'
import { GuardWalls, type GuardView } from './guard-wall.ts' // Tim 14 Dec: blocking raises the element's wall
import { GUARD_LOOK } from './guard-look.ts'
import { ChargeRunner } from './element-charge-run.ts' // Tim 14 Dec: the slide became the Element Charge
import { CHARGE, botCharges } from './element-charge.ts'
import { bedCount, cancelBark, newBarks, pickBark, voiceKind, type BarkEvent } from './barks.ts'
import type { Speaker } from './voice-lines.ts'
import { AWAKEN, startAwakening, stepAwakening, greyBack, greyFromBlock, type Awakening } from './surge.ts' // combat-depth 26
import { SURGE, SURGE_STRIKE, canEmpower, gainSurge, makeSurgeButton, segments, spendSurge, stepSurgeButton, type SurgeAct, type SurgeEvent } from './surge.ts' // combat-depth 23-24
import { ULTIMATE, flashTime, galeStep, phoenixHeight, ultCameraSpot, ultDamage, ultMove, ultTargets, type UltKind, type UltMove } from './ultimate.ts' // combat-depth 25
import { UltimateVisuals } from './ultimate-visuals.ts' // combat-depth 25
import { TellVisuals } from './tell-visuals.ts' // combat-depth 30
import { tellKind, tellSeen, type TellKind } from './tells.ts' // combat-depth 30
import { autoBlocks } from './guard-assist.ts'
import { makeStunCap, stepStunCap, type StunCap } from './stun-cap.ts' // combat-depth 39
import { CAPTAIN_PERIL, PERIL, PERIL_NAME, TURN_MODES, headStomp, perilAnswer, perilOutcome, takeToken, type PerilKind } from './peril.ts' // combat-depth 31
import { PerilVisuals } from './peril-visuals.ts' // combat-depth 31
import { RIVAL, RIVALS, rivalCall, rivalFullName, rivalLine, rivalPeril, rivalPhase } from './rival.ts' // combat-depth 32
import { recordRival } from './account-panel.ts' // combat-depth 32
import { STANDOFF, canChallenge, judge, makePlan, streakCut, winDamage, type StandPlan, type StandResult, type StandSkill } from './standoff.ts' // combat-depth 34
import { StandoffHud } from './standoff-hud.ts' // combat-depth 34
import { DUEL, newDuel, parseFoe, ringPush, roundLabel, stepDuel, timeLeft, toWin, type DuelFoe, type DuelState } from './duel.ts' // combat-depth 35
import { DUEL_ELEMENT, answered, attackBegan, blowLead, duelHealth, duelMarks, graceOver, mayAttack, mayChain, newFoePace, newMercy, openRound, putOnMark, showElement, startStep, stepFoePace, stepMercy, walkIn, type AttackKind, type FoePace, type Mercy } from './duel-pace.ts'
import { DuelHud } from './duel-hud.ts' // combat-depth 35
// Trial 2 (Stone and Tide): the bending moves
import { BendRunner, type BendStick, type BendStrike, type OpenTarget } from './bending-run.ts'
import { OPEN, bodyPace, openPace, stepClear, stopsAt } from './bend-open.ts'
import type { ThingKind } from './bending-world.ts'
import { BEND_MOVES, FAMILY_NAME, WALL_MOVES, isRide, type BendMoveId } from './bending-moves.ts'
import { BENDING } from './bending.ts'
import { FIGHT, blowStop, shoved, type BlowEffect } from './bending-fight.ts'
import { bendGuide, bendHint, bendKit, type BendDevice } from './bending-input.ts'
import { bendPose, bodyPart, dropV68, v68Status } from './bending-body.ts'
import { ownLegs } from './motion-drive.ts'
import { dropForge, forgeChoice, forgeStatus, forgetForge, loadForge, pickForge } from './motion-loader.ts'
import { libraryMode } from './motion-cast.ts'
import { MotionStage } from './motion-stage.ts'
import { dojoRead, type DojoRead } from './dojo.ts' // combat-depth 36
import { DojoHud } from './dojo-hud.ts' // combat-depth 36
import { ENDING, END_PARTICLES, canEnd, canGroundFinish, endDamage, endMove, type EndMove } from './finisher.ts' // combat-depth 28
import { initSurgeTouch, type SurgeLook, type SurgeTouch } from './surge-input.ts' // combat-depth 23
import { initBlockTouch } from './block-input.ts' // Tim 12 Dec: the phone Block button
import { initPadHud, type PadHud } from './pad-hud.ts' // Tim 14 Dec: the controller's moves on screen
import { padStyle } from './gamepad.ts'
import { initMoveWheel, type MoveWheel } from './move-wheel-hud.ts' // Tim 12 Dec: the move wheel
import { WHEEL, type WheelItem } from './move-wheel.ts'
import { REACTION, canReact, clearAura, firestorm, makeReact, react, reacted, reactionDamage, stepReact, type Reaction, type ReactState } from './aura.ts' // combat-depth 19
import { ReactionWords } from './reaction-words.ts' // combat-depth 19
import { affinity, affinityBalance, affinityDamage, affinityParry } from './affinity.ts' // combat-depth 20
import { hitBalance } from './balance.ts' // combat-depth 20
import { REDIRECT, canRedirect, redirectTarget } from './peril.ts' // combat-depth 21
import { AuraRims } from './aura-visuals.ts' // combat-depth 18
import { HEAVY, SOLDIER_TYPES, armourTakes, cancelHeavy, enderFor, heavyBusy, heavyHit, heavyMove, lightsDone, makeHeavy, startHeavy, stepHeavy, type HeavyKind, type HeavyState } from './heavy.ts' // combat-depth 11
import { JUGGLE, juggleGravity, juggleHit, juggleHittable, juggleLaunch, makeJuggle, stepJuggle, useBound, useDrop, type JuggleState } from './juggle.ts' // combat-depth 13
import { DROP, canDrop, dropHeight, dropPhase, dropSpin, dropTime } from './drop.ts' // combat-depth 14
import { initHeavyTouch } from './heavy-input.ts' // combat-depth 11
import { LAB, PRESS_ACTIONS, dummyPlan, makePress, normalizeBehaviour, pressesAt, prunePresses, type DummyBehaviour, type Press, type PressAction } from './combat-lab.ts'
import {
  clamp,
  coreDamageTaken,
  desiredVelocity,
  inMeleeArc,
  resist,
  resolveCircle,
  separatePairsGrid,
  slideVelocity,
  smoothstep,
  strikeFor,
  type Circle,
} from './sim.ts'
import { DEFAULT_MAP, arenaHeart, currentMap, fortressHeart, getMap, mapList, normalizeMap, registerMap, useMap, type MapDef } from './maps.ts'
import { HOLLOW_CITADEL, MAP_DEFS, mapFromQuery } from './map-defs.ts'
import { bootStage, liftLoad, loadingUp, matchStage, showMatchLoad } from './loading-screen.ts'
import { BOOT_ORDER, LOAD, captainsFor, settleWaited, settled, stageShare } from './load-plan.ts'
import { wearing } from './samurai.ts'
import { ARENA, arenaGates, arenaSpawn, arenaWay, type ArenaDef } from './arena.ts'
import { BACKDROP_FAR, FAR_LOOK } from './backdrop.ts'
import { buildWorld, createTower, createWall, groundColorAt, type CoreNodes, type World } from './world.ts'
import { CITY, doorBetween, doorOpen, gateSpot, routeTo, type CitySpot } from './base-plan.ts'
import { createGate } from './cities.ts'
import { HARMONY, HARMONY_MOVES, damageScale, harmonyMove, inFlow, moveCost, nextHarmony, normalizeBender, pickBotStance } from './harmonist.ts'

type Role = 'player' | 'defend' | 'march' | 'skirmish'
type Command = { kind: 'core'; faction: ElementId } | { kind: 'unit'; id: number }

interface Fighter {
  /** Look plan Step 86: the last spot this fighter stood out of deep lake water. */
  dryX?: number
  dryZ?: number
  id: number
  faction: ElementId
  // the element this fighter bends with (moves, fists, effects): its faction, except a Harmonist
  // (MASTER_PLAN 9.5), whose element follows the move chosen in the Swap cycle
  bendEl: ElementId
  // the element whose armour the fighter wears in the crowd and as a lent captain: its faction, except a
  // Fortress Siege squad soldier (10.6) of another element than its side's
  skin: ElementId
  // Last Stand (MASTER_PLAN 9.3): which of the five heroes this ally is (the player's is `playerHero`)
  hero?: HeroId
  // Last Stand (MASTER_PLAN 9.4): the Hollow Legion's kind for the horde
  legion?: LegionKind
  role: Role
  x: number
  z: number
  yaw: number
  hp: number
  maxHp: number
  radius: number
  speed: number
  damage: number
  period: number
  reach: number
  alive: boolean
  figure: Figure
  swing: number
  /** a bot's: which blow of its element's chain this swing is (combo.ts) */
  swingStep: number
  cooldown: number
  hits: number[]
  burnT: number
  // seconds since a fire hit heated this fighter's armour (MASTER_PLAN 6.1); -1 = cold
  heatT: number
  // seconds left soaked by a water hit, and of frost on the armour from an ice hit (MASTER_PLAN 6.2)
  soakT: number
  frostT: number
  // element marks building up over the fight (look plan Step 22, marks.ts)
  marks: Marks
  /** look plan Step 30.2: match time until which this squad leader carries the tall banner */
  bannerUntil: number
  /** look plan Step 27.1: a lent captain's share in its cross-fade with the crowd soldier (1 = whole), and
   *  whether it is fading back out to be returned to the pool */
  capFade: number
  capLeaving: boolean
  // look plan Step 38: the legs' turn off the facing while strafing (eased), and a backpedal
  hipYaw: number
  strafeBack: boolean
  // look plan Step 41: the step-in slide toward a strike's target (m/s) and the seconds left of it
  stepVx: number
  stepVz: number
  stepT: number
  /** Step 45: seconds before this fighter can hit a wall again */
  wallCd: number
  /** Step 47: seconds into this flight (-1 not flying), seconds into the tumble after the meter ran out (-1 none),
   *  and the drawn yaw at the last animation step (for the bank) */
  flyT: number
  /** Step 53: a bot's current circling pick (-1 / 0 / 1), seconds to the next, and its slide roll */
  strafeSide: number
  strafePickT: number
  slideRoll: number
  /** Tim 14 Dec: seconds before this fighter's next Element Charge */
  chargeCd: number
  /** the player's last call this fighter heard and follows (Tim 14 Dec: "help me", "charge") */
  orderN?: number
  tumbleT: number
  animYaw: number
  /** look plan Step 29: a crowd soldier's stride phase in cycles of its moving clip (random start, so lines do not step together) */
  gait: number
  dustT: number // combat-depth 18: Dusted (Earth's aura)
  // seconds left of an air hit's gust whipping hair and cloth, and its push (m/s, world) (MASTER_PLAN 6.4)
  gustT: number
  gustX: number
  gustZ: number
  // hit reactions (MASTER_PLAN 6.6): clean hits taken and the side of the last one; seconds since a
  // knockdown (-1 = standing) and since the last one began; blade bounces off a block
  hitsN: number
  hitSideV: HitSide
  hitT: number
  downT: number
  sinceDown: number
  recoilsN: number
  // getting hit (MASTER_PLAN 8.4): staggers taken, seconds since the last began, its length; the weight
  // and tier of the last clean hit
  staggersN: number
  sinceStagger: number
  staggerLen: number
  lastWeight: number
  burnDps: number
  burnAcc: number
  slowT: number
  kx: number
  kz: number
  hurt: number
  guard: number
  deadT: number
  bob: number
  moving: number
  lean: number
  stuckT: number
  /** Last Stand arena (9.7): how close the horde fighter has got to the Heartstone, for how long no closer, and a detour's time left. */
  progD: number
  progT: number
  detourT: number
  detours: number
  sampleT: number
  sampleX: number
  sampleZ: number
  commandT: number
  command: Command | null
  lane: number
  homeX: number
  homeZ: number
  // Jump / dodge state (move.ts). Bots carry one too but stay on the ground for now.
  mv: MoveState
  // Animation only: air and landing shapes, and seconds into a double-jump flip (-1 = none).
  motion: MotionPose
  flipT: number
  // Block / parry state (guard.ts), and seconds left staggered by a parry (cannot move or swing).
  grd: GuardState
  stunT: number
  // MASTER_PLAN 2.6: hits taken on the guard and parries made (counters; the animator reacts to changes)
  guardHits: number
  parries: number
  // The player's 4-hit combo (combo.ts). Bots still use the single swing (swing / cooldown).
  combo: ComboState
  // Bending (bend.ts): the Strike button's tap / hold state, cooldown, a pending air slam, the bot's
  // next think time, and a one-tick cast for the animator.
  strike: StrikeButton
  bendCd: number
  /** a bot's seconds until its next element technique (MASTER_PLAN 8.5) */
  techCd: number
  /** seconds until a bot may use its next skill move (8.9: wall, control, utility) */
  kitCd: number
  slam: BendMove | null
  bendThinkT: number
  // One-tick karate kata for the animator ('' = none) and seconds until its bend fires.
  cast: string
  castLead: number
  // Animation only: banking into turns (radians), and last frame's facing to measure the turn.
  bank: number
  prevYaw: number
  /** The facing the body is drawn with (smoothness pass): eases after `yaw`, which bots snap when they strike or cast. */
  drawYaw: number
  /** A bot Harmonist's Storm meter (9.7; the player's is `Game.stormMeter`). */
  stormM: number
  /** Match time the Harmonist last hurt this fighter (-1 = never): a kill soon after is his assist (9.7). */
  harmT: number
  // Seconds left facing the camera after a bend (the body turns back to running after).
  castFaceT: number
  /** class (MASTER_PLAN 5.4) and the damage share from an officer's aura (1 = none) */
  cls: ClassId
  auraK: number
  /** last dodge cool-down seen, to scale a new one by the class */
  dodgeSeen: number
}

interface BendShot {
  shot: BendFlight
  move: BendMove
  owner: Fighter
  mesh: THREE.Object3D
  hit: Set<number>
  spin: number
  dir: BendDir
  // how big it sounds (element-sfx.ts shotSize: a charged shot is bigger)
  size: number
  // trail spawn carries (fire: flames / smoke / embers; water: spray / mist / drops) and the fire
  // light slot (MASTER_PLAN 6.1); `wet`: metres the water jet has flown since its last wet streak
  trail: { flames: number; smoke: number; embers: number; light?: number; wet?: number }
  // it has already burst (hit something or the ground)
  done: boolean
  // a guard turned it aside: its mesh went to the glances (Tim 13 Dec)
  glanced?: boolean
}

interface PendingBend {
  f: Fighter
  move: BendMove
  dir: BendDir
  t: number
  yaw: number
  rock: THREE.Mesh | null
  /** how much further out the shot starts (m): a rock grown by the duel look must not start inside its thrower */
  out: number
}

interface Structure {
  id: number
  faction: ElementId
  /** 'gate': a city's door (MASTER_PLAN 8.2), broken down to get in; opens for its own side. 'breach': a
   * fortress gate or weak wall section (10.9, siege-tools.ts): no mesh of its own (the fortress draws it) */
  kind: 'wall' | 'tower' | 'gate' | 'breach'
  /** breach: the fortress's id for it, wood (Fire x3) or stone (Earth x2), the break stage shown */
  breakId?: string
  wood?: boolean
  stage?: number
  x: number
  z: number
  yaw: number
  hp: number
  maxHp: number
  radius: number
  /** a long wall (the Earth Art's in a one-on-one): its line reaches this far each way from the middle (m) */
  span?: number
  mesh: THREE.Group
  alive: boolean
  cooldown: number
  starter: boolean
  art: boolean
  ttl: number
  flash: number
  /** towers (MASTER_PLAN 5.3): wind-up / cool-down state, the locked target and where the shot will go */
  tw: TowerState
  tgt: number
  aimX: number
  aimZ: number
  /** the landing ring shown while a lobbing tower winds up (index into towerMarks, -1 = none) */
  mark: number
  /** gates: how far open the door stands, 0 shut .. 1 open */
  open: number
}

interface TowerMark {
  mesh: THREE.Mesh
  /** the shot it belongs to once fired (it stays until the shot lands), else -1 */
  shot: number
  /** seconds left to fade after a cancel */
  fade: number
}

interface Pulse {
  mesh: THREE.Mesh
  life: number
  max: number
  grow: number
}

interface Shot {
  mesh: THREE.Mesh
  alive: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  faction: ElementId
  targetId: number
  life: number
  /** share of the tower type's damage (starter towers hit softer) */
  power: number
  /** lob = falls under gravity and bursts on the ground; bolt = flies straight and hits the first foe */
  lob: boolean
  /** landing ring index for a lob, -1 none */
  mark: number
}

/** A horde soldier as the move kit and techniques see it (10.7): it has `hordeI`, a Fighter never does. */
interface HordeUnit {
  id: number
  faction: ElementId
  x: number
  z: number
  yaw: number
  radius: number
  alive: boolean
  hp: number
  maxHp: number
  mv: { y: number }
  hordeI: number
}
const HORDE_ID = 1_000_000
/** ... and gates, towers and cores as the player's bending sees them (openTargets) */
const STRUCT_ID = 5_000_000
const CORE_ID = 6_000_000
/** a base siege's soldiers, turrets and walls (src/bases/integration/stage3) as the player's moves know them */
const SIEGE_ID = 7_000_000
/** how far (m) toward the sun the ground is held before it is looked up in the shadow map */
const SHADOW_BIAS = 0.03
/** Fortress Siege flyover (10.12): scratch points, and seconds to ease down behind the player after the last key */
const _flyPos = new THREE.Vector3()
const _flyLook = new THREE.Vector3()
const FLY_LAND = 1.6
const _wingL = new THREE.Vector3()
const _wingR = new THREE.Vector3()
const _wingAt = new THREE.Vector3()

/** A siege tool standing on the field (10.9): its crossing, the height of each point, and its times. */
interface SiegeTool {
  id: string
  c: Crossing
  /** world height at each of the crossing's points */
  ys: number[]
  born: number
  ready: number
  /** when it goes (born + ready + life) */
  until: number
  by: Fighter | null
}

type Focus =
  | { kind: 'core'; faction: ElementId }
  | { kind: 'unit'; id: number }
  | { kind: 'struct'; id: number }
  | { kind: 'point'; x: number; z: number }

// What a bot is doing with its skills (MASTER_PLAN 5.1): a planned guard, its chain of hits, a dodge, a flight.
interface BotAct {
  pressAt: number
  releaseAt: number
  comboLeft: number
  comboLen: number
  dodgeX: number
  dodgeZ: number
  dodgeAt: number
  scanT: number
  flyThinkT: number
  flyUntil: number
  flyJumpT: number
  /** the player's bending (bot-react.ts): what it has seen, the way a guard faces and until when, a jump, a flip and a
   * wall to come (at; -1 none), going in on a missed move until, when it was thrown into the air (-1: it is not), and
   * how far it keeps off after this chain (0..1) */
  eyes: Eyes
  faceX: number
  faceZ: number
  faceUntil: number
  jumpAt: number
  flipAt: number
  wallAt: number
  punishUntil: number
  airAt: number
  apart: number
}

interface BotMind {
  focus: Focus | null
  target: Fighter | null
  lastThink: number
  nextThink: number
  retreatUntil: number
  retreatCoolUntil: number
  retreatX: number
  retreatZ: number
  pushUntil: number
  waitT: number
  slot: { x: number; z: number } | null
  slotBase: number
  closing: boolean
  dest: { x: number; z: number }
  /** where it is marching (MASTER_PLAN 5.3: squads form by goal), null = not marching anywhere */
  goal: string | null
  goalX: number
  goalZ: number
}

type Phase = 'menu' | 'intro' | 'play' | 'ending' | 'ended'

const SWING = 0.46
/** ... and when in it a bot's first blow lands; the rest of its chain keep the combo's own time (combo.ts) */
const SWING_HIT = 0.18
/** Trial 2: the most stone dust a fighter's armour takes on (0..1). */
const BEND_DUST = 0.3
/** Trial 2's camera: so far back (m) and so far right of the player (m), turned this much past the line to the foe
 *  (radians): the player stands left of the middle, the foe just right of it. While cover stands between the two it
 *  looks `over` steeper (radians), over the top. */
const BEND_CAM = { dist: 5.2, pitch: 0.24, side: 1.35, turn: 0.1, over: 0.2, ease: 3 }
/** Captains per element kept ready in the pool (smoothness pass), per quality tier low / medium / high. */
const POOL_READY = [2, 3, 4] as const
/** Captains lent to soldiers in one frame (smoothness pass). */
const LENDS_PER_FRAME = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1 : 2
// A bot's follow-up hits in a chain come this share of its swing period apart (MASTER_PLAN 5.1).
const BOT_CHAIN_GAP = 0.5
// Conquest raid waves (MASTER_PLAN 5.3): how long each lasts and the share of the time a side raids.
const RAID_WAVE = 40
const RAID_SHARE = 0.35
// A double jump is a front flip that takes this long.
const FLIP_TIME = MOVE.flipTime
// MASTER_PLAN 2.6: the smallest skid back (m/s of knockback) on a blocked hit, and a parry's hit-stop (s)
const GUARD_SKID = 2.2
const PARRY_HIT_STOP = 0.06

// With the sky lighting everything (environment map), the flat fill lights are turned down.
/** Step 44: the slide's spray: a puff every `every` s, `puff` particles, a wet streak `wetLen` m on wet ground. */
export const SLIDE_FX = { every: 0.07, puff: 2, wetLen: 1.2 }

const ENV_LIGHT = { ambient: 0.06 }
/** Step 54.3: most bodies soldiers step round (the dead lie 4 s, bodies.ts) */
const BODY_MAX = 48

// Turn toward an angle with an eased finish: k = how quickly it closes the gap (1/s), maxRate = rad/s.
function turnToward(cur: number, target: number, dt: number, k: number, maxRate: number): number {
  const d = Math.atan2(Math.sin(target - cur), Math.cos(target - cur))
  const step = d * (1 - Math.exp(-k * dt))
  const lim = maxRate * dt
  return cur + Math.max(-lim, Math.min(lim, step))
}

/** Which way a running fighter faces: on the ground a little ahead of the run, and round at once when they turn back. */
function runYaw(f: Fighter, it: MoveIntent): number {
  const { mv } = f
  const own = !mv.flying && mv.grounded && !isDodging(mv) && !isSliding(mv)
  return (own ? runFacing(mv.vx, mv.vz, it.wantX, it.wantZ) : null) ?? Math.atan2(mv.vx, mv.vz)
}

// Bending is karate: which kata (tools/rigging/kata.py) throws each element's bend (move-anim.ts).
const KATA = BEND_CLIP

// Bend-flight look: per-frame trail particles per emitter, and the earth launch pillar's life.
const TRAIL_RATE = 38
const FLIGHT_NAME: Record<ElementId, string> = { fire: 'Fire jets', water: 'Water spout', earth: 'Rock ride', air: 'Glide' }
// The rock slab tilts with the rider's bank.
const bankRock = (bank: number): number => -bank * 0.8

// How the slash trail sits for each kind of cut: tilt about x, roll about z, mirror, height.
const SLASH_LOOK: Record<ComboHit['kind'], { tilt: number; roll: number; flip: number; y: number }> = {
  overhead: { tilt: 0.35, roll: -1.2, flip: 1, y: 1.25 },
  diagonal: { tilt: 0.35, roll: -0.6, flip: 1, y: 1.2 },
  reverse: { tilt: 0.35, roll: -0.6, flip: -1, y: 1.2 },
  horizontal: { tilt: 1.2, roll: 0, flip: 1, y: 1.1 },
  backhand: { tilt: 1.2, roll: 0, flip: -1, y: 1.1 },
  thrust: { tilt: 0.1, roll: -1.5, flip: 1, y: 1.15 },
  rising: { tilt: 0.35, roll: 1.2, flip: 1, y: 1.3 },
  slam: { tilt: 1.45, roll: 0, flip: 1, y: 0.25 },
  spin: { tilt: 1.45, roll: 0, flip: 1, y: 1.0 },
  sweep: { tilt: 1.45, roll: 0, flip: 1, y: 0.45 },
}


function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`Missing #${id}`)
  return node as T
}

// The HUD is brought up to date every frame. A write makes the page work its styles out anew even when nothing is
// different (over 4 ms a frame on a phone, with the stylesheets' many `:has()` rules), so only what changed is written.
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text
}
function setHidden(node: HTMLElement, hidden: boolean): void {
  if (node.hidden !== hidden) node.hidden = hidden
}

/** Step 97 hook `leakInfo`: tagged GPU resources and their labels, dropped on dispose. */
const leakTags = new Map<object, string>()
const texWatch = { on: false, live: new Set<THREE.Texture>() }
/** The menu's game mode tiles: a short tag, one line and a colour each. */
const MENU_TILES: Record<ModeId, { tag: string; line: string; color: string }> = {
  siege: { tag: 'Classic', line: 'Break the enemy cores; hold your own.', color: '#c9a14a' },
  conquest: { tag: 'Classic', line: 'Hold the command posts; run them out of tickets.', color: '#56b4e9' },
  stand: { tag: 'Classic · heroes', line: 'Five heroes hold the Heartstone against ten waves.', color: '#cc79a7' },
  assault: { tag: 'Classic · war band', line: 'Fight up the Long Road and break the Hollow Throne.', color: '#a58bd6' },
  depth: { tag: 'New fighting', line: 'Bastion Siege with Balance, heavies, Surge and Endings.', color: '#ff7a2a' },
  duel: { tag: 'New fighting', line: 'You against one captain, in rounds. Dojo to practise.', color: '#e8d27a' },
  trial: { tag: 'Trial · new look', line: 'Realistic samurai duel on the Drowned Field.', color: '#8fb3a0' },
  trial2: { tag: 'Trial 2 · elemental arts', line: 'Command stone, tide, flame or gale: every move on one button.', color: '#6fb7c9' },
}

/** smoothness pass: stick push that skips a standoff (before Punch is held) */
const STANDOFF_SKIP = 0.5

export class Game {
  private renderer: THREE.WebGLRenderer
  private lodBuf = new THREE.Vector2()
  private lodForce: number | null = null // test hook: one level for every captain
  // phones never draw the full 62k-triangle captain: their closest level is the 40k one
  private lodMin = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1 : 0
  private scene = new THREE.Scene()
  private fx = new FxBus(this.scene)
  // grey smoke needs normal blending (fx is additive); fire flames, scorch, lights (MASTER_PLAN 6.1)
  private smokeFx = new FxBus(this.scene, { size: 260, blend: 'normal' })
  private fire!: FireVisuals
  private water!: WaterVisuals
  private earth!: EarthVisuals
  private air!: AirVisuals
  // signature moves (MASTER_PLAN 7.1): which move the Art button uses, the energy bar, and what is running
  private sig!: SignatureVisuals
  // the two element buttons (8.9, kit.ts): the attack button's move and the skill button's move
  private slot: KitSlot = 'shot'
  private slotB: KitSlot = 'wall'
  private kit!: KitRunner
  // combat-depth 3: the combat runner (`this.combat` is the damage numbers, so this one is `fight`)
  private fight!: CombatRunner
  private fightUnits: CombatUnit[] = []
  private fightSlowT = 0
  private fightSlowK = 1
  /** Harmony Storm (9.6): the Harmonist's super mode, its meter (0..1, kept through a match) and HUD. */
  private storm!: StormRunner
  private awakenRun!: AwakenRunner
  private guardWalls!: GuardWalls
  private charge!: ChargeRunner
  private guardList: GuardView[] = []
  private guardWas = new Set<number>()
  private stormMeter = 0
  private stormHud: StormHud | null = null
  /** Punch held in the storm (fires the orbit). */
  private stormFire = false
  /** Slow motion as the storm starts (real seconds left). */
  private stormSlowT = 0
  /** Extra camera distance in the storm (eased). */
  private stormZoom = 0
  /** His height when the landing slam began. */
  private stormSlamY = 0
  /** Who is in the storm: the player, or Kanade (the bot Harmonist, 9.7). */
  private stormOwner: Fighter | null = null
  /** heavy held last frame in the storm (the Comet Dive goes on the press) */
  private stormHeavyWas = false
  /** Kanade's storm: when he next looks for it, his target, aim and trigger. */
  private botStormThinkT = 0
  private botStormT = 0
  private botStormTarget: Fighter | null = null
  private botStormFire = false
  private botStormYaw = 0
  private botStormPitch = 0
  /** Multi-hits (9.7): the Harmonist's hits in the current window. */
  private harmMultiT = -1
  private harmMultiN = 0
  private readonly stormAim = new THREE.Vector3()
  /** stances before and after a fight, and what hangs loose on the fighters (src/character) */
  private readonly flair = new CharacterFlair(this.scene, { glow: this.fx, haze: this.smokeFx })
  private kitBusy = 0
  // an Element Shot being charged: which button holds it and for how long
  private shotHold: { button: KitButton; t: number } | null = null
  // the ground pound: diving after a double jump and Punch
  private pounding = false
  private poundT = 0
  // the Harmonist (MASTER_PLAN 9.5): on when the setup's Bending is 'harmonist'; the move in the Swap
  // cycle (`HARMONY_MOVES`), seconds since the element last changed, and whether a move went since
  private harmonist = false
  private harmonyI = 0
  private harmonySince = 99
  private harmonyUsed = true
  // element techniques (MASTER_PLAN 8.5): two more moves per element on the Swap cycle
  private tech!: TechniqueRunner
  /** Tim 13 Dec: blocked and parried element shots glance off the guard (deflect.ts, glance-run.ts) */
  private glances!: Glances
  /** how the last blow through hurtFighter met the guard: 'none' when it never got that far */
  private lastGuard: 'none' | 'hit' | 'blocked' | 'parried' = 'none'
  private techBusy = 0
  /** techniques bots have used this match (test hook) */
  private botTechs = 0
  /** skill moves (8.9) used by bots this match, for the test hook */
  private botKits = 0
  private energy: number = SIGNATURE.energy.max
  private energyIdle = 99
  private flameOn = false
  private flameAcc = 0
  private flameSfx = 0
  private readonly flameKey: { light?: number } = {}
  private whipRun: { t: number; hit: Set<number>; prevTip: THREE.Vector3; has: boolean } | null = null
  private fissures: { x: number; z: number; dirX: number; dirZ: number; len: number; t: number; went: number; laid: number; target: Fighter | null }[] = []
  private readonly whipTip = new THREE.Vector3()
  // Earth stone walls rising out of the ground in segments (MASTER_PLAN 6.3)
  private risingWalls: { mesh: THREE.Object3D; t: number }[] = []
  // the player's blade tip last frame, for the water ribbon and flung drops
  private wPrev = new THREE.Vector3()
  private wHas = false
  // the bend hit being dealt is the ice spear (frost on the armour)
  private iceHit = false
  // blade tip last frame (fire ember trail) and per-shot spawn carries
  private tipPrev = new THREE.Vector3()
  private tipHas = false
  private tipNow = new THREE.Vector3()
  private tipBase = new THREE.Vector3()
  // Bending fists (MASTER_PLAN 8.1): both knuckles and elbows this frame, how long the combo has run
  // and how long since it last ran (the fists show the element in between), and the gauntlets.
  private fistL = new THREE.Vector3()
  private fistR = new THREE.Vector3()
  private elbowL = new THREE.Vector3()
  private elbowR = new THREE.Vector3()
  private fistRun = 0
  private fistSince = 99
  private fistShown = 0
  private fists!: FistVisuals
  private camera: THREE.PerspectiveCamera
  private world!: World
  private treadK = 0
  // Footprints and drag marks (MASTER_PLAN 3.4)
  private marks!: GroundMarks
  private blobs!: BlobShadows
  private banners!: SquadBanners
  // Step 39: the faint diamond over the lock-on target (always in the scene, parked far below when unused,
  // so its program compiles at load) and seconds since the player last turned the view by hand
  private lockMark!: THREE.Mesh
  private handLookT = 99
  private capLeavingN = new Map<ElementId, number>()
  private sprintWas = false
  // look plan Step 37: lock-on target (fighter id, -1 none), how long it has been out of sight, the stance, a lock
  // asked for by the controls (Step 40), the stance setting and the time since the player last fought
  private lockId = -1
  private lockHidden = 0
  private lockHeld = false
  private stanceMode: StanceMode = 'auto'
  private stance = newStance()
  private fightAgo = Infinity
  private lockFoes: LockFoe[] = []
  // Step 38: the target the player strafes round this tick (null = moving freely) and the held distance
  private strafeLock: Fighter | null = null
  private orbitHold = -1
  private tracks = new WeakMap<Fighter, TrackState>()
  // lagoon ripples from wading fighters (MASTER_PLAN 3.6)
  private wades = new WeakMap<Fighter, WadeState>()
  private readonly newMarks: Mark[] = []
  private trackTime = 0
  private input: Input
  private audio = new AudioBus()
  private music = new MusicBus(
    () => this.audio.getContext(),
    (group) => this.audio.output(group),
  )
  private ambience = new Soundscape()
  // bot skill for this match (MASTER_PLAN 5.1) and each bot's planned moves
  private skill: Skill = SKILL.samurai
  /** The skill level a bot plays at: Last Stand's ally heroes (9.3) fight at Samurai whatever the enemy skill. */
  private levelOf(f: Fighter): Difficulty {
    if (f.hero) return 'samurai'
    // combat-depth 32: rivals fight at shogun skill (and warlords; at Master, both at that)
    return this.level !== 'master' && (f.legion === 'warlord' || this.rival?.f === f) ? 'shogun' : this.level
  }
  /** ... and its numbers, as its element fights (fight-style.ts). */
  private skillOf(f: Fighter): Skill {
    return styledSkill(this.levelOf(f), f.bendEl)
  }
  private level: Difficulty = 'samurai'
  private retreatTuning: BrainTuning = { ...BRAIN, retreatBelow: SKILL.samurai.retreatBelow }
  private acts = new WeakMap<Fighter, BotAct>()
  /** Counts for the test hook `botSkill()`. */
  private botStats = { guards: 0, blocks: 0, parries: 0, dodges: 0, flights: 0, seen: 0, walls: 0, jumps: 0, punishes: 0, catches: 0, chains: 0, swings: 0, heals: 0 }
  private botIntent: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }
  private musicWanted = false
  private musicStarted = false
  private musicIntensity = 0
  private musicPulseT = 0
  private coreThreatT = 0
  private perf!: PerfGovernor
  private feel!: GameFeel
  private combat!: CombatText
  private projVec = new THREE.Vector3()
  private projOut = { sx: 0, sy: 0, visible: false }
  private minimap: Minimap | null = null
  private minimapFaction: ElementId | null = null
  private radarShown = false
  private lastCorePing = -10
  private radarPlayer = { x: 0, z: 0, yaw: 0 }
  private radarStructs: MapStructure[] = ORDER.map((id, i) => ({
    id: -1 - i,
    faction: id,
    kind: 'core' as const,
    x: LAYOUTS[id].x,
    z: LAYOUTS[id].z,
    alive: true,
  }))
  private minds = new WeakMap<Fighter, BotMind>()
  // Squads (MASTER_PLAN 5.3)
  private squads = new Map<number, SquadSlot>()
  private squadBy = new Map<number, Fighter>()
  private squadLag = new Map<number, number>()
  private squadsAt = 0
  private aurasAt = 0
  private classStats = { inAura: 0 }
  private squadStats = { squads: 0, flanking: 0, inFormation: 0, holding: 0 }
  private attackers: ReadonlyMap<number, readonly Attacker[]> = new Map()
  private attackersAt = -1
  private fighters: Fighter[] = []
  private structures: Structure[] = []
  private shots: Shot[] = []
  // Landing rings for lobbing towers (MASTER_PLAN 5.3), pooled.
  private towerMarks: TowerMark[] = []
  private pulses: Pulse[] = []
  private circles: Circle[] = []
  /** the cities on the map, for routing through their gates, and each gate's shut circles (world frame) */
  private citySpots: CitySpot[] = citySpotsNow()
  // look plan Step 9.2: the cities whose own light tints the fill near them, and the time of day's fill colours
  private lightCities: LightCity[] = []
  private readonly hemiSkyBase = new THREE.Color()
  private readonly hemiGroundBase = new THREE.Color()
  private readonly tintOut = { sky: [1, 1, 1] as [number, number, number], ground: [1, 1, 1] as [number, number, number] }
  // look plan Step 10: the tone curve, the time of day's exposure, and the eye's eased exposure now
  private toneCurve: ToneCurve = TONE.pick
  // look plan Step 24: team rims on foes (null = phones only), and a colour reused for it
  private teamRimOn: boolean | null = null
  private coarseRim: boolean | null = null
  private readonly rimCol = new THREE.Color()
  private baseExposure = 1.08
  private eyeExposure = 0
  /** worlds built after the first (map switches), for the test hook */
  private mapsBuilt = 0
  private gateShut = gateShutNow()
  private phase: Phase = 'menu'
  private element: ElementId = 'earth'
  /** The mode being played (modes.ts). */
  private mode: ModeDef = MODES[DEFAULT_MODE]
  /** Soldiers each bastion keeps on the field (army size, step 3), and how much bigger than standard. */
  private armyCap = Object.fromEntries(ORDER.map((id) => [id, MODES[DEFAULT_MODE].bots.cap])) as Record<ElementId, number>
  private armyK = 1
  private setupPanel: SetupPanel | null = null
  private setupFor: ElementId = 'earth'
  /** What the player picked before the match (mode, teams, ally); remembered in `eb_match`. */
  private setup: MatchSetup = normalizeSetup(loadMatchSetup(), 'earth')
  /** The match as modes.ts sees it; `cores` is `coreState`, `fielded` is recounted each tick. */
  private view: MatchView = freshView(MODES[DEFAULT_MODE], this.setup, 'earth')
  private matchTime = 0
  private introT = 0
  /** Fortress Siege's intro flyover (10.12): the path and its length, or null for the usual circle */
  private fly: { path: FlyKey[]; time: number } | null = null
  /** maps whose flyover has played since the page opened (a rematch goes straight in) */
  private flown = new Set<string>()
  /** Fortress Siege's announcer calls made this match (10.12) */
  private aCalls: AssaultCalls = newAssaultCalls()
  private endTimer = 0
  private endKind: 'win' | 'lose' = 'lose'
  private stats = { time: 0, kills: 0, cores: 0, deaths: 0, damage: 0, posts: 0 }
  // Match flow (MASTER_PLAN 5.5): the countdown clock (-1 = none) and the pause menu
  private countT = -1
  private countShown = ''
  private paused = false
  private pauseEl = el<HTMLElement>('ebf-pause')
  private countEl = el<HTMLElement>('ebf-count')
  // Conquest (MASTER_PLAN 5.2): the posts and tickets, their look, and one reused unit list
  private posts: Posts | null = null
  private postVis: PostVisuals | null = null
  private postUnits: PostUnit[] = []
  private postMarks: HTMLElement[] = []
  private artCd = 0
  // MASTER_PLAN 6.5: an Art winding up (its warning ring shows), whether this match's camera moment has
  // played, and the camera moment running
  private pendingArt: { f: Fighter; t: number; fx: number; fz: number; yaw: number } | null = null
  private artSeen = false
  // the match-winning blow (MASTER_PLAN 6.6): where the last kill or core break happened, and the
  // slow-motion close-up's clock (-1 = off)
  private lastBlow = { x: 0, y: 0, z: 0, t: -99 }
  private finishT = -1
  private artCine: { t: number; yaw: number } | null = null
  /** Step 52.2: the short low camera on a core break near you */
  private coreCine: { t: number; x: number; z: number } | null = null
  private coreCines = 0
  private artWarn: THREE.Mesh | null = null
  private artCone: THREE.Mesh | null = null
  /** The warlord's War Slam winding up (9.4 extra): its own slot and ring, so it never blocks the player's Art. */
  private warSlam: { f: Fighter; t: number } | null = null
  private warSlamRing: THREE.Mesh | null = null
  /** When each warlord may slam next (match time). */
  private warSlamAt = new WeakMap<Fighter, number>()
  private warlordBar: WarlordBar | null = null
  /** Fortress Siege: where the player comes back (a band spawn id; null = the furthest open) and the card that picks it */
  private spawnChoice: string | null = null
  private spawnPicker: SpawnPicker | null = null
  private pickT = 0
  private pickDetails: SpawnDetail[] | null = null
  /** Slams landed this match (test hook). */
  private warSlams = 0
  private readonly cineAim = new THREE.Vector3()
  private readonly cineLook = new THREE.Vector3()
  private readonly finishPos = new THREE.Vector3()
  private artMax = 6
  private regenWait = 0
  // getting hit (MASTER_PLAN 8.4): the hit being dealt is a combo finisher; the player's damage graphics
  private blowFinisher = false
  // combat-depth 2: the combat lab. Off (and free) until a test hook turns it on.
  private labOn = false
  private labQuiet = false
  private labDummy: { id: number; behaviour: DummyBehaviour; t: number; swings: number; perils: number; homeX: number; homeZ: number } | null = null
  private labPresses: Press[] = []
  private combatLog: { t: number; kind: string; by: number; on: number; dmg?: number; pressAgo?: number; note?: string }[] = []
  // army size per team (MASTER_PLAN 8.3; null = the mode's cap)
  private lastDamage = 0
  private hitLog: { w: number; dmg: number; maxHp: number; knock: number; fin: boolean; player: boolean; by: boolean }[] = []
  private hurtFx!: HurtOverlay
  // combat-depth 5: the Balance bars (`ebb-`) and the Ending marks over broken fighters
  private fightHud!: CombatHud
  private endMarks!: EndingMarks
  private tellVis!: TellVisuals // combat-depth 30
  private perilVis!: PerilVisuals // combat-depth 31
  private perils: { by: Fighter; v: Fighter; kind: PerilKind; name: string; t: number; yaw: number; x: number; z: number; done: boolean; outcome: string; jumps: number; ring: number; answer: number }[] = []
  private perilCd = new Map<number, number>()
  private tokens = new Map<number, number>()
  // combat-depth 32: the rival captain this match (called once; never back once beaten)
  private rival: { f: Fighter; el: ElementId; pips: number; phase: number; perils: number } | null = null
  private rivalCalled = false
  private rivalBeaten: ElementId | null = null
  private rivalCheckT = 0
  // combat-depth 34: the standoff (D8); `stand` is Last Stand's, so this one is `sOff`
  private sOff: { foe: Fighter; plan: StandPlan; t: number; held: boolean; released: number | null; result: StandResult; px: number; pz: number; fx: number; fz: number; yaw: number; feintI: number; slid: boolean } | null = null
  private sOffAfter: { until: number; cut: number; near: number; inAt: number; wasHeld: boolean } | null = null
  private sOffHud: StandoffHud | null = null
  private challengeHold = 0
  private struckAt = new Map<number, number>()
  private holdBackUntil = 0
  private standoffLog: { result: StandResult; at: number; plan: StandPlan }[] = []
  /** combat-depth 39: per fighter, how long held stunned in a row (stun-cap.ts) */
  private stunCaps = new Map<number, StunCap>()
  // combat-depth 35: the Duel (duel.ts) and its HUD; `duelFoe` is the opponent
  private duel: DuelState | null = null
  private duelFoe: Fighter | null = null
  // Trial (Tim 16 Dec: "less spammy ... like two people are actually fighting"): the foe fights in beats (trial-rhythm.ts)
  private trialBeat: TrialBeat | null = null
  /** Duel (duel-pace.ts): when the foe may attack, what a blow may do to the player, and how long the foe's blow takes to land */
  private duelPace: FoePace | null = null
  private mercy: Mercy | null = null
  private blowIn = 0
  /** frames drawn since the match was shown: the first steps of its clock are small */
  private shownFrames = 0
  private trialBusy = false
  private trialBlocked = false
  private trialWhiff = false
  private trialStats = { swings: 0, elements: 0, enters: 0, punishes: 0, flights: 0 }
  private duelPick: DuelFoe = { el: 'fire', rival: false }
  private duelHud: DuelHud | null = null
  private duelCallT = 0
  // the 100-clip motion library and the characters of character-forge (motion-stage.ts)
  private motion!: MotionStage
  // Trial 2 (bending-run.ts): built when it is first started. An early Punch press is kept for `bendPunch` s; `bendLift`:
  // the camera looks over cover standing between the two
  private bending: BendRunner | null = null
  private bendStick: BendStick = { x: 0, z: 0, sprint: false, jump: false, riding: false }
  private bendPunch = 0
  private bendPunchWas = false
  private bendLift = 0
  /** the element behind every punch and kick, and the hits in a row (strike-visuals.ts, combo-count.ts, combo-hud.ts) */
  private strikes!: StrikeVisuals
  private count: ComboCount = newCount()
  private comboHud: ComboHud | null = null
  /** where the player's blows landed, on the page (hit-confirm.ts) */
  private hitMarks: HitConfirm | null = null
  /** when the player last struck a foe (and whom), was struck by one, and the two last met (hit-feel.ts `isClash`) */
  private readonly clash = { mine: -9, on: -1, theirs: -9, by: -1, last: -9 }
  /** Trial 2's foe: its last blow and when it began */
  private foeBlow = { step: -1, t: -9 }
  private comboRun = { on: -1, n: 0, t: -9, best: 0 }
  private dojoHud: DojoHud | null = null // combat-depth 36
  private dojoLast: DojoRead | null = null
  private dojoSeen = 0
  private tellF = new Map<number, Fighter>()
  private labPerilKind: PerilKind | null = null
  private auraRims!: AuraRims // combat-depth 18
  private auras = new Map<number, { f: Fighter; s: AuraState }>() // combat-depth 18
  private auraWorldT = 0
  // combat-depth 19: reactions: per-target state, the last Air hit on each foe (Firestorm), steam / magma zones,
  // the floating words, Surge earned before the meter exists (Step 23 takes it), a swirl under way
  private reacts = new Map<number, ReactState>()
  private airAt = new Map<number, number>()
  private rzones: { kind: 'steam' | 'magma'; x: number; z: number; until: number; by: Fighter; puffT: number }[] = []
  private words!: ReactionWords
  // combat-depth 23: the Surge meter (D4) by fighter id (SURGE.start until first changed), the player's button
  private surgeV = new Map<number, number>()
  private surgeBtn = makeSurgeButton()
  private surgeTouch: SurgeTouch | null = null
  // Tim 12 Dec: the move wheel (move-wheel-hud.ts); `wheelKeyed` = opened by Z, so the mouse is taken back on close
  private wheel: MoveWheel | null = null
  private padHud: PadHud | null = null
  // Battle voices (sound plan Step 4): barks.ts decides who shouts what, audio.ts plays it
  private barkSt = newBarks()
  private voiceMade = { shouts: 0, fallbacks: 0, quiet: 0, grunts: 0, events: 0, orders: 0, answered: 0, lines: {} as Record<string, number> }
  private bedAt = 0
  // the player's calls (Tim 14 Dec): "Charge!" with the Element Charge, "Help me!" when hurt; allies near answer and go
  private order: { kind: 'charge' | 'help'; n: number; until: number; x: number; z: number } | null = null
  private orderNo = 0
  private orderCd = 0
  private volleyAt = 0
  private pushGoal = new Map<number, string>()
  private wheelKeyed = false
  // combat-depth 24: Empowered moves: armed while the Surge button is down as a move starts; then x1.4 for a while
  private empowerArm = false
  private empowerUntil = new Map<number, number>()
  /** combat-depth 24: a Surge Strike's wall splat / crumple stops the hit's own knockback */
  private knockCut: Fighter | null = null
  // combat-depth 25: the Ultimate running now (one at a time on the field) and its looks
  // combat-depth 28: Ending Strikes running (one per caster)
  private ends: { by: Fighter; v: Fighter; m: EndMove; t: number; hit: boolean; x: number; z: number; vx: number; vz: number; yaw: number; soldier: boolean; puffT: number }[] = []
  private ult: { by: Fighter; kind: UltKind; m: UltMove; t: number; phase: 'flash' | 'cine'; targets: Fighter[]; x: number; z: number; yaw: number; cx: number; cz: number; hit: boolean; landed: boolean; gale: number; puffT: number } | null = null
  private ultVis!: UltimateVisuals
  // combat-depth 26: Awakening by fighter id, and grey (recoverable) health: victim id -> { by: awakened attacker, hp }
  private awaken = new Map<number, { f: Fighter; a: Awakening }>()
  private grey = new Map<number, { by: number; hp: number }>()
  /** combat-depth 27: Last Breath per fighter (once a match) */
  private breath = new Map<number, LastBreathState>()
  private ultLog: { by: number; kind: UltKind; el: ElementId; caught: number; t: number }[] = []
  private advantageOn = true // combat-depth 20: the Element advantage setting
  /** Auto block setting (guard-assist.ts) and how many blows it has blocked (hook `combatInfo().autoBlocked`) */
  private autoBlockOn = false
  private autoBlocked = 0
  /** The new fighting is on (Combat Depth and Duel modes, or a lab hook); every other mode plays the classic fighting. */
  private get depth(): boolean {
    return usesDepth(this.mode.id) || this.labOn
  }
  private heavyPressAt = -99 // combat-depth 21
  private swirling = false
  // combat-depth 7: the perfect dodge's after-image and Shed Step's husks
  private evadeVis!: EvadeVisuals
  // combat-depth 8: who hit each fighter last (and how many in a row), and bots waiting to shed this tick
  private lastHit = new Map<number, { by: number; n: number; t: number }>()
  private shedQueue: Fighter[] = []
  // combat-depth 9: two bot captains fighting each other for the lab (`botDuel` hook)
  private labDuel = new Set<number>()
  // combat-depth 11: heavy attacks by fighter id, the heavy button last tick, the heavy whose blow is landing now,
  // and when the player's last light started (a swipe-up on Punch cancels the light it began)
  private heavies = new Map<number, HeavyState>()
  private juggles = new Map<number, { f: Fighter; s: JuggleState }>() // combat-depth 13
  // combat-depth 14: the player's last Rising launch (time, foe) and the Element Drop under way
  private risingAt = -99
  private risingOn = -1
  private drop: { by: Fighter; v: Fighter; t: number; startY: number; yaw0: number } | null = null
  private heavyWas = false
  private heavyBuf = 0 // combat-depth 12
  private assisted = new Set<number>() // combat-depth 16: heavies the assist picked
  private assistForce: boolean | null = null
  // combat-depth 17: bot captains with a heavy under way, and how long each holds it
  private botHeavyFs = new Set<Fighter>()
  private botHold = new Map<number, number>()
  private heavyCtx: { by: Fighter; hit: ReturnType<typeof heavyHit>; kind: HeavyKind } | null = null
  // tactical non-spam combat: the player's stamina, attack commitment, flow chains and spam falloff
  private readonly tac: TacticalState = makeTactical()
  private tacDeflect = false
  private tacBar: HTMLElement | null = null
  private tacFill: HTMLElement | null = null

  private tacWord(f: Fighter, text: string, colour: number): void {
    this.words.show(text, colour, f.x, heightAt(f.x, f.z) + f.mv.y + 2.4, f.z)
  }

  /** Every frame: stamina regen, phases, dodge / flip notes, and the small stamina bar. */
  private stepTacticalFrame(dt: number): void {
    const p = this.player()
    if (!p || this.phase === 'menu') {
      if (this.tacBar) this.tacBar.style.display = 'none'
      return
    }
    const t = this.tac
    if (p.mv.dodged && t.phase !== 'windup' && t.phase !== 'active') noteAction(t, 'dodge')
    if (p.mv.flipped && t.phase !== 'windup' && t.phase !== 'active') noteAction(t, 'flip')
    stepTactical(t, dt, p.mv.grounded, Math.hypot(p.mv.vx, p.mv.vz) > 0.6)
    if (t.event === 'winded') this.tacWord(p, 'WINDED', 0xffb347)
    if (!this.tacBar) {
      const bar = document.createElement('div')
      bar.id = 'eb-tac-stamina'
      bar.setAttribute('aria-label', 'Stamina')
      bar.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);bottom:calc(max(10px,env(safe-area-inset-bottom)) + 64px);width:180px;height:6px;border-radius:3px;background:rgba(10,14,18,.55);border:1px solid rgba(246,236,210,.35);pointer-events:none;z-index:5'
      const fill = document.createElement('div')
      fill.style.cssText = 'height:100%;width:100%;border-radius:3px;background:#e8c66a;transform-origin:left center;transition:transform .08s linear'
      bar.appendChild(fill)
      this.hud.appendChild(bar)
      this.tacBar = bar
      this.tacFill = fill
    }
    this.tacBar.style.display = this.pairBend ? 'none' : 'block'
    this.tacFill!.style.transform = `scaleX(${staminaShare(t).toFixed(3)})`
    this.tacFill!.style.background = t.windedT > 0 ? '#d9534f' : t.stamina < 25 ? '#e8a04a' : '#e8c66a'
  }

  /** A player blow landed: flow bonus or spam falloff on its damage. */
  private tacBlow(f: Fighter): number {
    if (f.role !== 'player' || this.pairBend) return 1
    const r = blowResult(this.tac)
    if (r.flow) this.tacWord(f, 'FLOW', 0x9ff0ff)
    else if (r.spam && this.tac.event === 'spam') this.tacWord(f, 'SPAM', 0xb0b0b0)
    return r.k
  }
  private lightStartT = -9
  // combat-depth 12: a vanguard's front block is open (after a Breaker) until this match time
  private shieldOpen = new Map<number, number>()
  private hintT = 0
  private nextId = 1
  private startersMade = false
  /** The arena this match is played in (the Ruined Plain), or null on a map of cities. */
  private arena: ArenaDef | null = null
  /** Look plan Step 86: the map has a lake (deep water stops fighters on foot). */
  private lake = false
  private last = performance.now()
  private pacer = newPacer()
  private spawnCd: Record<ElementId, number> = { earth: 11, fire: 11, air: 11, water: 11 }
  private camYaw = 0.4
  private camPitch = 0.4
  private camDist = 6.7
  // Settings (5.5): camera distance multiplier, field-of-view offset in degrees, team colour set.
  private camScale = 1
  private fovAdd = 0
  /** 0..1: how much of the upright phone's framing there is (portrait-cam.ts); 0 on every wide picture */
  private upright = 0
  private teamColors: TeamColors = 'element'
  // Closest the camera may zoom (the camClose test hook lowers it for close-up screenshots).
  private camMin = 5.2
  private camFeel = makeCamFeel()
  /** the turn a look by hand still has to make, the speed of the lock-on swing, how far back the walls let the camera
   *  sit, and the foe it keeps in the picture */
  private readonly cineFrom = new THREE.Vector3()
  private lookYaw = 0
  private lookPitch = 0
  private swingV = 0
  private camReach = 99
  private framed = -1
  // Test hook pinCamera: a fixed camera for before / after screenshots (null = normal camera).
  private camPin: { from: THREE.Vector3; to: THREE.Vector3 } | null = null
  private camPos = new THREE.Vector3(40, 50, 40)
  private readonly duelCam = makeDuelCam()
  private desiredPos = new THREE.Vector3()
  private lookTarget = new THREE.Vector3()
  private sun!: THREE.DirectionalLight
  private post!: PostFX
  private sky!: THREE.Mesh
  private readonly skyUniforms = skyUniforms()
  private skyMat!: THREE.ShaderMaterial
  private hemi!: THREE.HemisphereLight
  private ambient!: THREE.AmbientLight
  /** Weather (3.7): rain, splashes, wet materials, stronger gusts and a grey sky. */
  /**
   * Switch to a map (MASTER_PLAN 8.7): point the rules at it (maps.ts `useMap`), take the old drawn world
   * out and build the new one. Nothing happens when it is the map already standing, so a match on the
   * same map starts as fast as before. Call before the match's structures and fighters are placed.
   */
  private loadMap(id: string): void {
    if (!useMap(id)) return
    // the gates and gate towers stood where the last map's cities were: build them again for this one
    for (let i = this.structures.length - 1; i >= 0; i--) {
      if (!this.structures[i].starter) continue
      // freed, not only taken out (Step 97: every switch left the gates, towers and cores on the GPU)
      this.disposeObject(this.structures[i].mesh)
      this.structures.splice(i, 1)
    }
    this.startersMade = false
    this.world.dispose()
    this.world = buildWorld(this.scene)
    this.world.setPlantDetail(this.perf.tier)
    this.citySpots = citySpotsNow()
    this.gateShut = gateShutNow()
    this.marks.clear()
    this.blobs?.clear()
    this.mapsBuilt++
    // a backdrop on the horizon needs a longer view
    // and a big map (10.15) needs to see down its whole length
    this.camera.far = Math.max(currentMap().backdrop ? BACKDROP_FAR : 700, Math.min(2000, WORLD_HALF * 2))
    this.camera.updateProjectionMatrix()
    // look plan Step 83: the map's own time of day (if it has one), else the setting; and its grade
    if (this.skyMat) this.applyTimeOfDay(currentMap().look?.time ?? getSettings().timeOfDay)
    // the map's ground switches (they were only set at start-up)
    const look = lookFor(currentMap().id)
    GROUND_DETAIL.bomb.value = this.perf.tier === 'low' ? 0 : look.bomb
    GROUND_DETAIL.tri.value = look.triplanar ? 1 : 0
    GROUND_DETAIL.cloud.value = this.perf.tier === 'low' ? 0 : look.cloudShadow ?? 0
  }

  private setWeather(w: Weather): void {
    this.weather = w
    this.wfx.setWeather(w)
    if (this.skyMat) this.applyTimeOfDay(this.timeOfDay)
  }

  // Time of day (3.1): the current look and the direction toward the sun.
  private timeOfDay: TimeOfDay = DEFAULT_TIME
  // this match's weather (MASTER_PLAN 3.7): picked from the match setup at start
  private weather: Weather = 'clear'
  private wfx!: WeatherFX
  private sunDir = new THREE.Vector3(34, 62, 16).normalize()
  private slash!: THREE.Mesh
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private edge = {
    primary: false,
    art: false,
    swap: false,
    swapBack: false,
    skill: false,
    skillSwap: false,
    skillSwapBack: false,
    jump: false,
    dodge: false,
    dodgeSide: 0,
    dash: false,
    storm: false,
    // Step 40: lock on / let go, switch target, a tap on the look area
    lock: false,
    switchDir: 0 as -1 | 0 | 1,
    tapAt: null as { x: number; y: number } | null,
  }
  private moveIntent: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }
  private figRoll: FigureRoll = { dirX: 0, dirZ: 1, angle: 0 }
  // Motion-captured captains: last visual time (for the animation clock) and a reused state object.
  private visTime = -1
  private capState = makeCaptainState()
  private animAcc = new WeakMap<Fighter, number>()
  // Armies (MASTER_PLAN 8.3): far soldiers are drawn by the crowd; the nearest get a pooled full captain
  private crowd = new Crowd(this.scene)
  // realism pass: soft contact shadows under bodies and boots (contact-shadow.ts)
  private contact = new ContactShadows(this.scene, window.matchMedia('(pointer: coarse)').matches)
  private contactAt = new THREE.Vector3()
  private contactTo = new THREE.Vector3()
  /** how far the sun's shadows stand off the ground now (m; followSun) */
  private shadowOff = 0.1
  /** what boots kick up (foot-kick.ts), and what each fighter's feet have been doing */
  private kicks = new FootKicks(this.scene, window.matchMedia('(pointer: coarse)').matches)
  private stances = new WeakMap<Fighter, Stance>()
  private kickTint = new THREE.Color()
  private groundCol = new THREE.Color()
  private bounceTo: RGB = [0, 0, 0]
  private capFree = new Map<ElementId, Captain[]>()
  /** the sky-made light map's render target (buildSkyEnvironment), freed when it is rebuilt */
  private envTarget: THREE.WebGLRenderTarget | null = null
  private capMaking = new Map<ElementId, number>()
  private capFresh = new WeakSet<Fighter>()
  private crowdList: Fighter[] = []
  private fgrid = new Map<number, Fighter[]>()
  private fcells: number[] = []
  /** test hook `fullCaptains(n)`: this many full captains at any distance (null = by quality and range) */
  private fullForce: number | null = null
  private crowdDist: number[] = []
  private crowdWas: boolean[] = []
  private crowdGlow = new THREE.Color()
  private crowdLook: CrowdLook = {
    alive: true, deadT: 0, downT: -1, fall: REACT.down.fall, lie: REACT.down.lie, rise: REACT.down.rise,
    sinceStagger: Infinity, staggerLen: 0, hitT: Infinity, swing: -1, speed: 0, stride: 0, idle: 0,
  }
  // Bending: live shots, moves waiting on their wind-up, the tap buffer, and the charge glow.
  private bendShots: BendShot[] = []
  private pendingBends: PendingBend[] = []
  private tapBuf = 0
  private simFrozen = false
  /** test hook filmLook: the frame loop stands aside while a capture steps and draws each frame itself */
  private filmHold = false
  private chargeOrb: THREE.Mesh | null = null
  // Bend-flight props for the player: fire jet flames, water spout, earth slab, launch pillars.
  private flyProps: {
    flames: THREE.Mesh[]
    spout: THREE.Mesh
    slab: THREE.Mesh
    bones: THREE.Object3D[]
    owner: Fighter | null
  } | null = null
  private pillar!: PillarVisuals
  private jumps!: JumpBoosts
  private trailAcc = 0
  // Flight props ease in at take-off and out at the drop-out (MASTER_PLAN 2.7).
  private flyK = 0
  private flyLast: FlightKind = 'jet'
  private spoutTop = 0
  private grassT = 0
  private slabFall: { x: number; y: number; z: number; vy: number; yaw: number; roll: number } | null = null
  private bendMats = new Map<string, THREE.Material>()
  private idleIntent: MoveIntent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }

  private menu = el<HTMLElement>('menu')
  private hud = el<HTMLElement>('hud')
  private heroCards: HeroCards | null = null
  private heroCardList: HeroCardView[] = []
  private end = el<HTMLElement>('end')
  private fieldnote = el<HTMLElement>('fieldnote')
  private hintEl = el<HTMLElement>('hint')
  private lookmsg = el<HTMLElement>('lookmsg')
  private hurtEl = el<HTMLElement>('hurt')

  constructor(canvas: HTMLCanvasElement) {
    const coarse = window.matchMedia('(pointer: coarse)').matches
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !coarse,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.25 : 1.6))
    this.renderer.setSize(window.innerWidth, window.innerHeight, false)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.setToneCurve(getSettings().toneCurve)
    this.renderer.toneMappingExposure = 1.08
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.12, 700)
    this.feel = new GameFeel(this.camera)
    // Tim 13 Dec: the player's own element blasts kick the camera (move-power.ts blastShake; Screen shake setting applies)
    setBlastShake((a) => this.feel.addTrauma(a))
    this.input = new Input(
      canvas,
      () => this.phase === 'play',
      // what a controller drives: menus and dialogs, or the fight
      () => (this.phase !== 'play' || this.paused || this.overlayOpen() ? 'menu' : 'play'),
    )
    this.feel.phone = window.matchMedia('(pointer: coarse)').matches
    this.feel.rumble = (ms, strong) => this.input.rumble(ms, strong)
    const accents = {} as Record<ElementId, string>
    for (const id of ORDER) accents[id] = hexCss(ELEMENTS[id].accent)
    this.combat = new CombatText(
      el('hud'),
      this.onPage,
      { maxNumbers: 24, maxFeed: window.innerHeight <= 500 ? 3 : 4, colors: accents },
    )
  }

  init(): void {
    preloadFigures()
    void this.warmCaptains()
    this.scene.background = new THREE.Color(0xc9d7e4)
    this.scene.fog = new THREE.Fog(0xe4d5b6, 60, 260)
    this.hemi = new THREE.HemisphereLight(0xc5d7ea, 0x7a6246, 0.95)
    this.scene.add(this.hemi)
    this.ambient = new THREE.AmbientLight(0xfff4e4, 0.22)
    this.scene.add(this.ambient)
    this.sun = new THREE.DirectionalLight(0xfff0d4, 3.1)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(window.matchMedia('(pointer: coarse)').matches ? 1024 : 2048, 2048)
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = 260
    this.scene.add(this.sun)
    this.scene.add(this.sun.target)

    const skyMat = skyMaterial(this.skyUniforms)
    this.skyMat = skyMat
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(360, 20, 12), skyMat)
    this.scene.add(this.sky)
    this.applyTimeOfDay(DEFAULT_TIME)

    this.world = buildWorld(this.scene)
    this.marks = new GroundMarks(this.scene)
    this.blobs = new BlobShadows(this.scene)
    this.banners = new SquadBanners(this.scene)
    this.lockMark = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, fog: false }),
    )
    this.lockMark.scale.set(1, 1.7, 1)
    this.lockMark.position.set(0, -1e4, 0)
    this.lockMark.frustumCulled = false
    this.lockMark.renderOrder = 3
    this.lockMark.name = 'eb-lock-mark'
    this.scene.add(this.lockMark)
    this.wfx = new WeatherFX(this.scene, (x, z) => this.world.wetAt(x, z))
    this.fire = new FireVisuals(
      this.scene,
      this.fx,
      this.smokeFx,
      (x, z) => this.world.wetAt(x, z),
      (x, z) => footSurface(x, z, (a, b) => this.world.wetAt(a, b)) === 'grass',
    )
    this.water = new WaterVisuals(this.scene, this.fx, this.smokeFx, (x, z) => this.world.wetAt(x, z))
    this.earth = new EarthVisuals(this.scene, this.smokeFx)
    this.earth.groundTint = groundColorAt
    this.pillar = new PillarVisuals(this.scene, this.earth, this.smokeFx)
    this.sig = new SignatureVisuals(this.scene)
    this.fists = new FistVisuals(this.scene, this.water)
    this.air = new AirVisuals(this.scene, this.smokeFx, (x, z, k) => this.world.waveGrass(x, z, k))
    this.tech = new TechniqueRunner(this.scene, this.techHost(), {
      fx: this.fx, smoke: this.smokeFx, fire: this.fire, water: this.water, earth: this.earth, air: this.air, audio: this.audio,
    })
    this.fight = new CombatRunner(this.fightHost()) // combat-depth 3
    this.glances = new Glances(this.fx, this.fire, heightAt, (x, z) => this.airFar(x, z))
    this.motion = new MotionStage({
      kit: { fx: this.fx, smoke: this.smokeFx, fire: this.fire, water: this.water, earth: this.earth, air: this.air },
      column: (cap) => {
        const f = this.wearer(cap)
        // (the second jump has its own geyser: not two)
        return !!f && (this.jumps.carries(f.id) || !!this.bending?.spout(f.id))
      },
      ground: heightAt,
      step: (cap, x, z, size) => {
        const f = this.wearer(cap)
        // (every footprint and every landing is heard already: a clip's own steps count on the spot)
        if (f && f.mv.landT <= 0 && Math.hypot(f.mv.vx, f.mv.vz) < 0.6) this.footstep(f, size > 0.8 ? 'land' : size > 0.5 ? 'run' : 'walk', x, z)
      },
      // (runs, stops, landings and falls raise theirs as they happen: stepStance; here what is left, evades and take-offs)
      dust: (cap, role, x, z, size) => {
        const f = this.wearer(cap)
        if (f && !/sprint|land|knock/i.test(role)) this.footKick('roll', f, size, x, z, f.mv.vx, f.mv.vz)
      },
      swish: (cap, _x, _y, _z, size) => {
        const f = this.wearer(cap)
        if (f) this.audio.cut(size > 0.8 ? 'spin' : 'thrust', 0.12, f.role === 'player' ? undefined : this.soundAt(f))
      },
      shake: (x, z, size) => this.earthShake(x, z, size),
      stop: (cap, size) => {
        if (this.wearer(cap)?.role === 'player') this.feel.hitStop(0.02 + 0.06 * size)
      },
    })
    this.kit = new KitRunner(this.scene, this.kitHost(), {
      fx: this.fx, smoke: this.smokeFx, fire: this.fire, water: this.water, earth: this.earth, air: this.air, audio: this.audio,
    })
    this.storm = new StormRunner(this.scene, this.kitHost(), {
      fx: this.fx, smoke: this.smokeFx, fire: this.fire, water: this.water, earth: this.earth, air: this.air, audio: this.audio,
    })
    this.awakenRun = new AwakenRunner(this.scene, this.kitHost(), {
      fx: this.fx, smoke: this.smokeFx, fire: this.fire, water: this.water, earth: this.earth, air: this.air, audio: this.audio,
    })
    this.guardWalls = new GuardWalls(this.scene, {
      fx: this.fx, smoke: this.smokeFx, fire: this.fire, water: this.water, earth: this.earth, air: this.air, audio: this.audio,
    })
    this.strikes = new StrikeVisuals(this.scene, {
      fx: this.fx, smoke: this.smokeFx, fire: this.fire, water: this.water, earth: this.earth, air: this.air, audio: this.audio,
    })
    this.jumps = new JumpBoosts(this.scene, {
      fx: this.fx, smoke: this.smokeFx, fire: this.fire, water: this.water, earth: this.earth, air: this.air, audio: this.audio,
    })
    this.strikes.press = (x, z, k) => this.world.pressGrass(x, z, k)
    this.charge = new ChargeRunner(this.scene, this.kitHost(), {
      fx: this.fx, smoke: this.smokeFx, fire: this.fire, water: this.water, earth: this.earth, air: this.air, audio: this.audio,
    }, (v) => this.disarm(v as Fighter))
    this.slash = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.05, 4, 14, 1.4),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    this.slash.visible = false
    this.scene.add(this.slash)
    const ring = new THREE.RingGeometry(0.85, 1.15, 28)
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(
        ring,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      )
      mesh.rotation.x = -Math.PI / 2
      mesh.visible = false
      this.scene.add(mesh)
      this.pulses.push({ mesh, life: 0, max: 1, grow: 4 })
    }

    const shotGeo = new THREE.SphereGeometry(0.16, 6, 5)
    for (let i = 0; i < 32; i++) {
      const mesh = new THREE.Mesh(
        shotGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      )
      mesh.visible = false
      this.scene.add(mesh)
      this.shots.push({
        mesh,
        alive: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        faction: 'earth',
        targetId: -1,
        life: 0,
        power: 1,
        lob: false,
        mark: -1,
      })
    }
    // a thin ring on the ground where a lob will land, sized to its burst
    const markGeo = new THREE.RingGeometry(0.86, 1, 40)
    markGeo.rotateX(-Math.PI / 2)
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(
        markGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
      )
      mesh.visible = false
      mesh.renderOrder = 2
      this.scene.add(mesh)
      this.towerMarks.push({ mesh, shot: -1, fade: 0 })
    }

    this.perf = new PerfGovernor(this.renderer, {
      light: this.sun,
      scene: this.scene,
      // Post effects follow the quality tier (high: MSAA + AO + heat haze + shafts + bloom + grade, medium: heat haze + 16-sample shafts + bloom + grade + SMAA, low: none; `lookInfo()` lists them).
      onTier: (tier) => {
        this.post?.setTier(tier)
        this.world?.setPlantDetail(tier)
        this.wfx?.setTier(tier)
        this.fire?.setTier(tier)
        this.water?.setTier(tier)
        this.earth?.setTier(tier)
        this.air?.setTier(tier)
        this.marks?.setTier(tier)
        this.kicks?.setTier(tier)
        this.awakenRun?.setTier(tier)
        this.bending?.setTier(tier)
        // (these three were only set at start-up: a phone that dropped to Low kept their full looks)
        this.auraRims?.setTier(tier)
        this.strikes?.setTier(tier)
        this.jumps?.setTier(tier)
        GROUND_DETAIL.bomb.value = tier === 'low' ? 0 : lookFor(currentMap().id).bomb
        GROUND_DETAIL.cloud.value = tier === 'low' ? 0 : lookFor(currentMap().id).cloudShadow ?? 0
        COAT.strength.value = COAT.tier[tier]
      },
      onScale: () => this.post?.setSize(window.innerWidth, window.innerHeight),
    })
    this.post = new PostFX(this.renderer, this.scene, this.camera)
    this.post.setGrade(gradeFor(this.timeOfDay, this.weather, currentMap().look?.grade))
    this.post.setSize(window.innerWidth, window.innerHeight)
    this.hurtFx = new HurtOverlay(this.hurtEl, (share) => this.post.setDrain(share))
    { const ht = initHeavyTouch(); this.input.heavyTouch = ht.held } // combat-depth 11
    { this.surgeTouch = initSurgeTouch(); this.input.surgeTouch = this.surgeTouch.held } // combat-depth 23
    { const bt = initBlockTouch(); this.input.blockTouch = bt.held } // Tim 12 Dec: the phone Block button
    this.padHud = initPadHud(this.pauseEl)
    this.wheel = initMoveWheel({
      items: () => this.wheelItems(),
      pick: (it) => this.wheelPick(it),
      freeMouse: () => {
        this.wheelKeyed = true
        if (document.pointerLockElement) document.exitPointerLock()
      },
      closed: () => {
        if (!this.wheelKeyed) return
        this.wheelKeyed = false
        if (this.phase === 'play' && !this.paused) {
          try { void (this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}) } catch { /* the next click locks it */ }
        }
      },
      canOpen: () => this.phase === 'play' && !this.paused && !this.overlayOpen() && !this.storm.active && !!this.player(),
      back: () => {
        this.input.swapBackEdge = true
      },
    })
    this.fightHud = new CombatHud(document.getElementById('hud') as HTMLElement, document.getElementById('hpfill')?.parentElement ?? null) // combat-depth 5
    this.endMarks = new EndingMarks(this.scene) // combat-depth 5
    this.tellVis = new TellVisuals(this.scene) // combat-depth 30
    this.perilVis = new PerilVisuals(this.scene) // combat-depth 31
    this.auraRims = new AuraRims(this.scene) // combat-depth 18
    this.words = new ReactionWords(el('hud')) // combat-depth 19
    this.hitMarks = new HitConfirm(el('hud'))
    this.evadeVis = new EvadeVisuals(this.scene) // combat-depth 7
    this.ultVis = new UltimateVisuals(this.scene) // combat-depth 25
    this.post.setTier(this.perf.tier)
    this.compileIntoScene()
    this.world.setPlantDetail(this.perf.tier)
    this.wfx.setTier(this.perf.tier)
    this.fire.setTier(this.perf.tier)
    this.auraRims?.setTier(this.perf.tier) // combat-depth 18
    this.water.setTier(this.perf.tier)
    this.earth.setTier(this.perf.tier)
    this.air.setTier(this.perf.tier)
    this.marks.setTier(this.perf.tier)
    this.kicks.setTier(this.perf.tier)
    this.awakenRun.setTier(this.perf.tier)
    this.strikes.setTier(this.perf.tier)
    this.jumps.setTier(this.perf.tier)
    GROUND_DETAIL.bomb.value = this.perf.tier === 'low' ? 0 : lookFor(currentMap().id).bomb
    GROUND_DETAIL.tri.value = lookFor(currentMap().id).triplanar ? 1 : 0
    GROUND_DETAIL.cloud.value = this.perf.tier === 'low' ? 0 : lookFor(currentMap().id).cloudShadow ?? 0
    // look plan Step 63: marks never reach under a wall (distance to the nearest collider's edge)
    GroundDecals.clearAt = (x, z) => {
      let d = Infinity
      for (const c of this.nearCircles(x, z)) d = Math.min(d, Math.hypot(c.x - x, c.z - z) - c.r)
      return Math.max(0, d)
    }
    // look plan Step 20.1: the lacquer's clear coat by tier (a shared uniform, never a shader change)
    COAT.strength.value = COAT.tier[this.perf.tier]
    initPhoneHud()
    this.applySettings(getSettings())
    onSettingsChange((s) => this.applySettings(s))
    this.bindUi()
    this.resize()
    window.addEventListener('resize', () => this.resize())
    this.expose()
    this.menu.hidden = false
    document.body.dataset.state = 'menu'
    addSettingsButton()
    addHelpButton()
    features.mount(this.featureContext())
    // Tim 16 Dec (loading screen): the field's shaders compile in the background before its first frame; that
    // frame used to compile them all at once and froze the page for seconds (12.6 s of a boot here)
    void this.compileQuiet()
    requestAnimationFrame(this.frame)
  }

  /** Compiles everything in the scene in the background (parallel where the browser can); no frame is drawn meanwhile. */
  private async compileQuiet(): Promise<void> {
    this.compiling++
    try {
      await this.renderer.compileAsync(this.scene, this.camera)
    } catch {
      /* only a head start */
    } finally {
      this.compiling--
    }
  }

  private bindUi(): void {
    // the menu shows every game mode; a mode opens its options, and the side is picked there last
    const choices = el<HTMLElement>('choices')
    for (const m of MODE_ORDER) {
      const tile = MENU_TILES[m]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'choice'
      btn.style.setProperty('--c', tile.color)
      btn.dataset.mode = m
      btn.innerHTML = `<span class="mark"></span><span class="en">${tile.tag}</span><strong>${MODES[m].name}</strong><em>${tile.line}</em>`
      btn.addEventListener('click', () => this.openMode(m))
      choices.append(btn)
    }
    const swatches = Object.fromEntries(ORDER.map((o) => [o, hexCss(ELEMENTS[o].armor)])) as Record<ElementId, string>
    this.setupPanel = new SetupPanel(choices.parentElement as HTMLElement, {
      colors: swatches,
      onStart: (id, setup) => {
        this.setupFor = id
        this.menu.classList.remove('ebq-open')
        // Tim 16 Dec: every match starts behind the loading screen (launch)
        void this.launch(id, setup)
      },
      onBack: () => {
        this.menu.classList.remove('ebq-open')
        const mode = this.setupPanel?.mode ?? this.setup.mode
        const back = this.menu.classList.contains('ebmn-on') ? `[data-act="classic-${mode}"]` : `#choices .choice[data-mode="${mode}"]`
        this.menu.querySelector<HTMLButtonElement>(back)?.focus({ preventScroll: true })
      },
      // Trial 2: the character dropped into the game (V68.glb), or one picked on this device
      character: {
        status: forgeChoice,
        load: async () => void (await loadForge()),
        pick: async () => void (await pickForge()),
        forget: async () => void (await forgetForge()),
      },
    })
    const statsBtn = document.createElement('button')
    statsBtn.type = 'button'
    statsBtn.id = 'btn-stats'
    statsBtn.className = 'stats-btn'
    statsBtn.textContent = '🏆'
    statsBtn.title = 'Stats and trophies'
    statsBtn.setAttribute('aria-label', 'Stats and trophies')
    statsBtn.addEventListener('click', () => openProgress({ accent: '#e2b84a' }))
    el('menu').append(statsBtn)
    // the player account card sits above the bastion choices (account-panel.ts)
    choices.before(makeAccountCard())
    choices.before(makeDesignerCard((back) => this.design(back)))
    progression.card(document.getElementById('ebcd-card'), this.setupFor)
    setDesignerOpener(() => this.design())
    setFactionOpener(() => openFactionPicker({ reduceMotion: this.reduceMotion }))
    // the main menu over the classic one (src/hub)
    mountHub(this.menu, {
      stage: this.motion,
      side: () => this.setupPanel?.side ?? this.setupFor,
      setup: () => this.setup,
      open: (mode, side, setup) => this.openMode(mode, side, setup),
      design: (side, back) => {
        this.setupFor = side
        this.design(back)
      },
    })
    stage2.init({
      reduceMotion: () => this.reduceMotion,
      idle: () => this.phase === 'menu' && !this.launching,
      launch: (side, setup) => {
        this.setupFor = side
        // the War Gate's attack and defense are the base siege (Stage 3)
        const { fight, profile } = stage2.info()
        const what = fight?.what
        if (what?.kind === 'siege') return this.launchSiege(side, siegeOf(what, { walls: profile.levels['outer-walls'], turrets: profile.levels['elemental-turrets'] }, gateStance()), setup)
        return this.launch(side, setup)
      },
      ...stage4.hooks,
    })
    city.init({ stage: this.motion, reduceMotion: () => this.reduceMotion, idle: () => this.phase === 'menu' && !this.launching, walk: { ...stage4.hooks.walk, begin: (root, points) => (stage4.hooks.walk.begin(root, points), stage5.cityDoor(root)) }, audio: this.audio, ambience: () => this.audio.output('ambience') })
    // the title screen, online sieges, the defense while away, the guide and the save's copy (Stage 4)
    stage4.init({
      menu: this.menu,
      openMode: (mode, faction) => this.openMode(mode, toElement(faction)),
      reduceMotion: () => this.reduceMotion,
      idle: () => this.phase === 'menu' && !this.launching,
      busy: () => this.phase !== 'menu' || this.launching || loadingUp() || this.overlayOpen() || !!document.querySelector('.ebi'),
      openSettings: () => openSettings({ accent: '#e2b84a' }),
      name: () => getAccount().name,
      stance: gateStance,
      gl: () => this.renderer.getContext(),
    })
    // visits to other players' bases (Stage 5)
    stage5.init({
      menu: this.menu,
      stage: this.motion,
      reduceMotion: () => this.reduceMotion,
      idle: () => this.phase === 'menu' && !this.launching,
      underSiege: () => !!this.siege,
      voiceOut: () => this.audio.output('voice'),
    })
    const strip = el<HTMLElement>('corestrip')
    for (const id of ORDER) {
      const def = ELEMENTS[id]
      const chip = document.createElement('div')
      chip.className = 'chip'
      chip.dataset.faction = id
      chip.innerHTML = `<span class="swatch" style="background:${hexCss(swatchHex(id, this.teamColors))}"></span><span class="chip-name"><b>${def.name}</b><small>${def.bastion}</small></span><span class="bar"><i></i></span>`
      strip.append(chip)
    }
    this.audio.bindFirstTapUnlock()
    this.music.onStep = (n, when, dur, state, tension) => {
      // (a pause is as calm as the menus)
      if (!this.paused) this.audio.fight.step(n, when, dur, state)
      return this.audio.soundtrack.step(n, when, dur, state, this.paused ? 0 : tension)
    }
    this.audio.setGround(heightAt)
    el('mute').textContent = this.audio.muted ? 'Sound off' : 'Sound'
    el<HTMLButtonElement>('mute').addEventListener('click', () => {
      this.audio.unlock()
      const muted = this.audio.toggle()
      el('mute').textContent = muted ? 'Sound off' : 'Sound'
      this.music.setMuted(muted)
    })
    el<HTMLButtonElement>('rematch').addEventListener('click', () => void this.instantRematch())
    el<HTMLButtonElement>('rechoose').addEventListener('click', () => this.showMenu())
    el<HTMLButtonElement>('resetup').addEventListener('click', () => this.changeSetup())
    // pause menu (MASTER_PLAN 5.5)
    el<HTMLButtonElement>('btn-pause').addEventListener('click', () => this.togglePause(true))
    for (const b of this.pauseEl.querySelectorAll<HTMLButtonElement>('[data-pause]')) {
      b.addEventListener('click', () => this.pauseAction(b.dataset.pause ?? 'resume'))
    }
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'touchmove', 'click', 'contextmenu']) {
      this.pauseEl.addEventListener(ev, (e) => e.stopPropagation())
    }
    window.addEventListener('keydown', (e) => {
      if (this.phase !== 'play') return
      if (this.paused) {
        if (e.key === 'Escape' || e.code === 'KeyP') {
          e.preventDefault()
          this.togglePause(false)
        }
        return
      }
      if ((e.key === 'Escape' && !document.pointerLockElement) || e.code === 'KeyP') {
        if (this.overlayOpen()) return
        e.preventDefault()
        this.togglePause(true)
      }
    })
    // leaving pointer lock (the browser takes Esc for that) or the app going to the background pauses
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.phase === 'play' && !this.overlayOpen() && !this.wheel?.isOpen()) {
        this.togglePause(true)
      }
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.phase === 'play') this.togglePause(true)
    })
    window.addEventListener('keydown', (e) => {
      if (this.phase !== 'menu') return
      if (this.setupPanel?.isOpen) return
      // keys 1-8 pick a game mode
      const n = /^Digit([1-9])$/.exec(e.code)
      const m = n ? MODE_ORDER[Number(n[1]) - 1] : undefined
      if (m) this.openMode(m)
    })
  }

  private sizeW = 0
  private sizeH = 0
  private resize(): void {
    const w = window.innerWidth
    const h = window.innerHeight
    // a phone being turned, or its browser's bars sliding, says so many times over: the same size again only made every
    // target anew
    if (w === this.sizeW && h === this.sizeH) return
    this.sizeW = w
    this.sizeH = h
    this.renderer.setSize(w, h, false)
    this.post?.setSize(w, h)
    this.camera.aspect = w / Math.max(1, h)
    this.upright = portraitShare(this.camera.aspect)
    this.camera.updateProjectionMatrix()
  }

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame)
    if (!frameGate.due(now)) return
    stage2.update((now - this.last) / 1000)
    stage4.update((now - this.last) / 1000)
    stage5.update((now - this.last) / 1000)
    features.update((now - this.last) / 1000)
    // test hook filmLook: frames are stepped and drawn one by one by the capture (trailer.cjs) instead
    if (this.filmHold) {
      this.last = now
      return
    }
    // the character designer covers the screen and draws by itself: the device has one picture to make, not two
    // (the controller still walks its buttons)
    if (city.isOpen) {
      // the walkable city draws by itself too; the controller walks its buttons only while a building's screen is open
      city.update((now - this.last) / 1000)
      this.last = now
      if (stage2.isOpen) this.input.sample()
      return
    }
    // (a visit draws by itself as well)
    if (stage5.isOpen) {
      this.last = now
      if (stage5.buttons) this.input.sample()
      return
    }
    if (designerOpen() || hubUp()) {
      this.last = now
      this.input.sample()
      return
    }
    this.feel.remove()
    const elapsed = (now - this.last) / 1000
    this.last = now
    // Tim 13 Dec "super fluid": steady steps of the screen's own refresh instead of the jittery timestamps
    const raw = startStep(paceFrame(this.pacer, Math.max(0, elapsed)), this.shownFrames)
    if (!this.loadHold) this.shownFrames++
    // before anything is drawn: a new picture size empties the canvas, and drawn after it the frame was black
    this.perf.frame(elapsed, this.phase === 'play' && !this.loadHold && !this.paused && this.compiling === 0 && !this.overlayOpen() && !document.hidden)
    this.input.sample()
    const look = this.input.takeLook()
    // test hook freezeSim: a press stays for advanceSim instead of being spent on a frame that does not step
    if (!(this.simFrozen && this.phase === 'play')) this.takeEdges()

    const time = now / 1000
    this.wheel?.show(this.phase === 'play' && !this.paused && !this.storm.active && !this.bending?.on) // Tim 12 Dec
    if (this.phase === 'menu') this.updateMenuCamera(time)
    else if (this.loadHold) {
      // behind the loading screen (launch): the match is set up and drawn, but its clock does not run yet
      if (this.phase === 'intro') this.updateIntro(0)
      else this.updateCamera(0, { dx: 0, dy: 0, wheel: 0 })
      this.updateVisuals(time)
      this.holdFrames++
      this.holdMs = elapsed * 1000
    } else if (this.phase === 'intro') {
      this.updateIntro(raw)
      this.updateVisuals(time)
      this.updateHud()
    } else if (this.phase === 'play' && (this.paused || this.overlayOpen())) {
      // paused, or a settings / help card is open: the world holds still
      this.updateCamera(0, { dx: 0, dy: 0, wheel: 0 })
      this.updateVisuals(time)
      this.updateHud()
    } else if (this.phase === 'play' && this.countT >= 0 && !countdownDone(this.countT)) {
      // the countdown: look around, nothing moves yet
      this.countT += raw
      this.showCount(countdownLabel(this.countT))
      // (the dust of a stamp before the fight settles while it counts, not all at once at "Hajime!")
      this.fx.update(raw)
      this.smokeFx.update(raw)
      this.updateCamera(raw, look)
      this.updateVisuals(time)
      this.updateHud()
    } else if (this.phase === 'play' || this.phase === 'ending') {
      if (this.countT >= 0 && this.countT < FLOW.count + FLOW.goHold + 0.5) {
        this.countT += raw
        this.showCount(countdownLabel(this.countT))
      } else if (this.standBannerT > 0) {
        // Last Stand: "Wave 3" over the field for a moment as each wave starts
        this.standBannerT -= raw
        this.showCount(this.standBannerT > 0 ? this.standBanner : '')
      }
      let dt = this.phase === 'ending' ? raw * 0.35 : raw
      if (this.finishT >= 0) {
        // the winning blow (MASTER_PLAN 6.6): slower still for a moment, then the usual ending pace
        dt = raw * Math.min(0.35, finishScale(this.finishT, this.reduceMotion))
        this.finishT += raw
        if (this.finishT >= REACT.finish.time) this.finishT = -1
      }
      if (this.fightSlowT > 0) {
        // combat-depth 3: the combat runner's slow motion (perfect parry / dodge, later steps)
        dt *= this.fightSlowK
        this.fightSlowT -= raw
      }
      // the controller's wheel runs on real time (Tim 13 Dec)
      if (this.wheel) {
        this.wheel.padStep(this.input.padWheel, raw)
        this.input.wheelOpen = this.wheel.isOpen()
      }
      // Tim 12 Dec: the world slows (never stops) while the move wheel is open
      if (this.wheel?.isOpen() || this.siege?.slow) dt *= WHEEL.slow
      if (this.stormSlowT > 0) {
        // Harmony Storm going in (9.6): a moment of slow motion
        dt *= STORM.slowMo.scale
        this.stormSlowT -= raw
      }
      // test hook freezeSim: pictures render the frame without moving the game on
      if (!this.simFrozen) this.updateSim(dt * this.feel.timeScale(), raw)
      this.updateCamera(dt, look, raw)
      this.updateVisuals(time)
      this.updateHud()
    } else {
      this.updateCamera(raw, look)
      this.updateVisuals(time)
      this.updateHud()
    }

    this.tintLight()
    this.adaptEye(raw)
    // look plan Step 87.4: the caldera lake's morning mist thins with the match clock
    if (this.lake) LAKE_MIST.value = lakeMist(this.matchTime)
    this.lightFighters(raw)
    WIND_CLOCK.value = time
    this.world.update(time, this.camera.position)
    this.wfx.update(time, this.camera.position)
    // marks age with the match clock (stops in hit-stop and menus)
    this.updateTracks(this.matchTime)
    this.sky.position.copy(this.camera.position)
    this.skyUniforms.uTime.value = time
    this.followSun()
    {
      const me = this.phase === 'play' ? this.player() : null
      this.hurtFx.update(raw, me ? me.hp / me.maxHp : 1, !!me?.alive)
      if (me?.alive && !this.paused) stage2.trail(raw, this.fx, this.smokeFx, { x: me.x, y: me.figure.root.position.y, z: me.z, ground: heightAt(me.x, me.z), vx: me.mv.vx, vz: me.mv.vz })
      this.updateFightHud(raw, me ?? null) // combat-depth 5
      const pl = this.player()
      progression.frame(raw, {
        live: !!me && !this.paused, at: this.phase !== 'menu' && pl ? pl.figure.root.position : null, alive: !!pl?.alive, speed: pl ? Math.hypot(pl.mv.vx, pl.mv.vz) : 0,
        hits: this.count.hits, rowOn: this.count.over < 0, guards: pl ? pl.parries + pl.guardHits : 0, flips: this.jumpMade.flips, kills: this.stats.kills,
      })
    }
    if (this.hintT > 0) {
      this.hintT -= raw
      if (this.hintT <= 0) this.hintEl.textContent = ''
    }
    if (this.callT > 0) {
      this.callT -= raw
      if (this.callT <= 0 && this.callEl) this.callEl.hidden = true
    }
    this.tryStartMusic()
    this.feel.apply(raw)
    this.camera.updateMatrixWorld()
    this.stepTacticalFrame(raw)
    this.combat.update(raw)
    this.words.update(raw, this.camera, this.sizeW, this.sizeH) // combat-depth 19
    this.hitMarks?.update(raw, this.onPage)
    this.updateRadar()
    this.post.setSun(this.sunDir, this.sun.color)
    this.post.setHeat(this.world.heat, time, this.fire.heatSources())
    this.post.setRipples(this.air.ripples())
    // while the whole scene compiles in the background (compileQuiet) a frame would compile it all at once instead
    if (this.compiling === 0) this.post.render()
  }

  // Time of day (3.1): sky colours, sun, fill light, fog and exposure from one preset (sky.ts),
  // then the sky-made environment map is rebuilt so armour and water reflect the new sky.
  private applyTimeOfDay(id: TimeOfDay): void {
    // rain greys the chosen sky (weather.ts)
    const map = currentMap()
    const { faction, look: sky } = battlefieldSky(map.id, this.element, id, map.look?.time)
    const look = weatherLook(sky, this.weather)
    setSky(this.skyUniforms, faction, look)
    this.wfx?.setClimate(faction, look)
    this.timeOfDay = id
    const [dx, dy, dz] = sunDirection(look)
    this.sunDir.set(dx, dy, dz)
    CITY_NIGHT.value = look.lampsOn ? 1 : windowGlow(dy)
    this.skyUniforms.uSun.value.copy(this.sunDir)
    // (armour and steel mirror the arena's own ground under the horizon, not one brown for all of them)
    this.skyUniforms.uGround.value.fromArray(hueToward(bounceColor(look), this.arenaGround(), BOUNCE_LIGHT.mirror))
    this.sun.color.setHex(look.sunColor)
    this.sun.intensity = look.sunIntensity
    this.hemi.color.setHex(look.hemiSky)
    this.hemi.groundColor.setHex(look.hemiGround)
    this.hemiSkyBase.copy(this.hemi.color)
    this.hemiGroundBase.copy(this.hemi.groundColor)
    this.hemi.intensity = look.hemiIntensity
    this.kicks.light(this.sun.color, this.sun.intensity, this.hemi.color, this.hemi.intensity, this.sunDir)
    this.lightFighters(0)
    this.ambient.intensity = ENV_LIGHT.ambient
    const fog = this.scene.fog as THREE.Fog
    fog.color.setHex(look.fogColor)
    // look plan Step 94: a wide map can push its distance fog out (`look.fogScale`; uniforms only)
    const fogK = currentMap().look?.fogScale ?? 1
    fog.near = look.fogNear * fogK
    fog.far = look.fogFar * fogK
    ;(this.scene.background as THREE.Color).setHex(look.fogColor)
    this.baseExposure = look.exposure
    // look plan Step 24: the fighters' rim light follows the time of day
    RIM.color.value.setRGB(...(sky === SKIES[id] ? RIM.tod[id] : sky.glow))
    // look plan Step 11: the colour grade follows the time of day and the weather (uniforms only)
    this.post?.setGrade(gradeFor(id, this.weather, currentMap().look?.grade))
    this.eyeExposure = 0
    this.adaptEye(0)
    BLADE_GLOW.value = look.bladeGlow ?? 0.16
    RIM.viewFill.value = look.viewFill ?? 0
    FAR_LOOK.dim.value = look.farDim ?? 1
    FAR_LOOK.cap.value = look.fogClose ? 0.8 : 0.5
    this.buildSkyEnvironment(look.envIntensity)
  }

  /** The mean colour of the ground in the middle of this map (0..1, as it is painted). */
  private arenaGround(): RGB {
    const c = this.groundCol
    const sum: RGB = [0, 0, 0]
    for (let i = 0; i < 12; i++) {
      const r = 4 + (i % 3) * 7
      c.setRGB(0, 0, 0)
      groundTintAt(Math.sin(i * 2.4) * r, Math.cos(i * 2.4) * r, c).convertLinearToSRGB()
      sum[0] += c.r / 12
      sum[1] += c.g / 12
      sum[2] += c.b / 12
    }
    return sum
  }

  /** The light the ground round the player throws up at the fighters (arena-light.ts), eased as they move. */
  private lightFighters(dt: number): void {
    const p = this.phase === 'menu' ? null : this.player()
    const c = groundTintAt(p?.x ?? 0, p?.z ?? 0, this.groundCol)
    const s = this.sun.color
    const h = this.hemi.color
    const to = groundBounce([c.r, c.g, c.b], [s.r, s.g, s.b], this.sun.intensity, this.sunDir.y, [h.r, h.g, h.b], this.hemi.intensity, this.bounceTo)
    const k = dt > 0 ? 1 - Math.exp(-dt / BOUNCE_LIGHT.ease) : 1
    const b = ARENA_LIGHT.bounce.value
    b.setRGB(b.r + (to[0] - b.r) * k, b.g + (to[1] - b.g) * k, b.b + (to[2] - b.b) * k)
  }

  /** Look plan Step 10.1: the tone curve (only the composer's output pass reads it, so no material rebuilds). */
  private setToneCurve(curve: ToneCurve): void {
    this.toneCurve = isToneCurve(curve) ? curve : TONE.pick
    this.renderer.toneMapping =
      this.toneCurve === 'agx' ? THREE.AgXToneMapping : this.toneCurve === 'neutral' ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping
    this.eyeExposure = 0
    this.adaptEye(0)
  }

  /** Look plan Step 10.2: the exposure eases up inside a city's walls and back down outside (exposure.ts). */
  private adaptEye(dt: number): void {
    const p = this.camera?.position
    const enclosed = p && this.phase !== 'menu' ? insideCity(p.x, p.z, this.lightCities) : 0
    const target = eyeTarget(this.baseExposure, this.toneCurve, enclosed)
    this.eyeExposure = this.eyeExposure > 0 ? easeExposure(this.eyeExposure, target, dt) : target
    this.renderer.toneMappingExposure = this.eyeExposure
  }

  /** Look plan Step 9.2: the fill light takes the colour of the city the camera is in (local-light.ts). */
  private tintLight(): void {
    const p = this.camera.position
    const t = localTint(p.x, p.z, this.lightCities, this.tintOut)
    this.hemi.color.setRGB(this.hemiSkyBase.r * t.sky[0], this.hemiSkyBase.g * t.sky[1], this.hemiSkyBase.b * t.sky[2])
    this.hemi.groundColor.setRGB(this.hemiGroundBase.r * t.ground[0], this.hemiGroundBase.g * t.ground[1], this.hemiGroundBase.b * t.ground[2])
  }

  // Image-based light from our own sky: armour, steel and water reflect it, and shadowed sides pick
  // up its soft colour. Built when the time of day is set (the sky barely changes otherwise).
  private buildSkyEnvironment(intensity: number): void {
    const envMat = this.skyMat.clone()
    envMat.uniforms = this.skyUniforms
    envMat.defines = { ...envMat.defines, ENV: 1 }
    envMat.toneMapped = false
    const envScene = new THREE.Scene()
    const ball = new THREE.SphereGeometry(50, 24, 16)
    envScene.add(new THREE.Mesh(ball, envMat))
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const env = pmrem.fromScene(envScene, 0.02, 0.1, 200)
    pmrem.dispose()
    envMat.dispose()
    ball.dispose()
    const old = this.envTarget
    this.scene.environment = env.texture
    this.envTarget = env
    // the whole old target, not only its texture (Step 97)
    old?.dispose()
    this.scene.environmentIntensity = intensity
  }

  private updateMenuCamera(time: number): void {
    const a = time * 0.07
    this.camera.position.set(Math.sin(a) * 76, 50, Math.cos(a) * 76)
    this.camera.lookAt(0, 0, 0)
    this.camPos.copy(this.camera.position)
  }

  private wantsSkip(): boolean {
    return (
      this.edge.primary ||
      this.input.attack ||
      Math.abs(this.input.forward) > 0.2 ||
      Math.abs(this.input.strafe) > 0.2
    )
  }

  private updateIntro(dt: number): void {
    const player = this.player()
    if (!player) return
    if (this.siege?.cutscene) {
      this.siege.cutscene.update(dt)
      return
    }
    if (!this.loadHold && this.wantsSkip()) {
      this.finishIntro(player)
      return
    }
    this.introT += dt
    if (this.fly) {
      this.flyIntro(player)
      return
    }
    const u = clamp(this.introT / STAT.intro, 0, 1)
    const a0 = -0.55
    const a1 = 1.15
    if (u < 0.55) {
      const k = smoothstep(u / 0.55)
      const a = a0 + (a1 - a0) * k
      this.camera.position.set(Math.sin(a) * 80, 60 - 12 * k, Math.cos(a) * 80)
      this.camera.lookAt(0, 1, 0)
      this.camPos.copy(this.camera.position)
    } else {
      const k = smoothstep((u - 0.55) / 0.45)
      const from = new THREE.Vector3(Math.sin(a1) * 80, 48, Math.cos(a1) * 80)
      this.camYaw = player.yaw
      this.fillCircles()
      const dest = this.desiredCamera()
      this.camera.position.lerpVectors(from, dest.pos, k)
      this.camera.lookAt(this.lookTarget.x * k, 1 + (this.lookTarget.y - 1) * k, this.lookTarget.z * k)
      this.camPos.copy(this.camera.position)
      if (u >= 1) this.finishIntro(player)
    }
  }

  /**
   * Fortress Siege (10.12): fly from the camp up the road to the keep (heights above the ground under each key),
   * then ease down behind the player. A tap or the stick skips it (`wantsSkip`).
   */
  private flyIntro(player: Fighter): void {
    const fly = this.fly as { path: FlyKey[]; time: number }
    const t = Math.min(this.introT, fly.time)
    const k = flyoverAt(fly.path, t, fly.time)
    const gy = (x: number, z: number) => heightAt(x, z)
    _flyPos.set(k.pos.x, k.pos.y + gy(k.pos.x, k.pos.z), k.pos.z)
    _flyLook.set(k.look.x, k.look.y + gy(k.look.x, k.look.z), k.look.z)
    if (!flyoverDone(this.introT, fly.time)) {
      this.camera.position.copy(_flyPos)
      this.camera.lookAt(_flyLook)
      this.camPos.copy(this.camera.position)
      return
    }
    // the last key, then down to the usual camera behind the player
    const u = smoothstep(clamp((this.introT - fly.time) / FLY_LAND, 0, 1))
    this.camYaw = player.yaw
    this.fillCircles()
    const dest = this.desiredCamera()
    this.camera.position.lerpVectors(_flyPos, dest.pos, u)
    _flyLook.lerp(this.lookTarget, u)
    this.camera.lookAt(_flyLook)
    this.camPos.copy(this.camera.position)
    if (u >= 1) this.finishIntro(player)
  }

  /** The element (or Harmonist) and class note: the vitals line, and the phone's start card. */
  private traitText(): string {
    const n = bendKit().order.length
    if (this.mode.id === 'trial2') return `${n} moves: ${bendKit().families.map((f) => FAMILY_NAME[f]).join(', ')}. A move costs stamina, and stamina comes back between moves.`
    const cls = CLASSES[normalizeClass(this.setup.fighterClass)]
    return this.harmonist
      ? `Harmonist: all four elements, each with its own moves; they hit a little softer. ${cls.name}: ${cls.passive}`
      : `${bendKit().families.map((f) => FAMILY_NAME[f]).join(', ')}: ${n} moves. ${ELEMENTS[this.element].trait} ${cls.name}: ${cls.passive}`
  }

  private finishIntro(player: Fighter): void {
    this.phase = 'play'
    // 3, 2, 1, Hajime! (MASTER_PLAN 5.5); the test hook's skipIntro skips it too
    this.countT = this.introT >= 100 ? FLOW.count + FLOW.goHold : 0
    if (this.countT === 0 && isDuelMode(this.mode.id) && !this.duelStill()) {
      // Trial 2: the two get up from one knee while it counts to three, and stand in their guards at "Hajime!"
      if (this.mode.id === 'trial2') for (const g of [player, this.duelFoe]) this.motion.play(g?.figure.anim, 'match.intro', 0, 'air.emote')
      else this.bow(0.35, player, this.duelFoe)
    }
    el('btn-pause').hidden = false
    // the phone's short start card (the goal and the element note), in place of the text on screen
    showBrief(this.hud, this.objectiveText(), this.traitText())
    this.audio.drawSword()
    this.audio.event('drums') // sound plan Step 5: war drums as the match begins
    this.camYaw = player.yaw
    document.body.dataset.state = 'play'
    this.fillCircles()
    this.camFeel = makeCamFeel()
    this.lookYaw = this.lookPitch = this.swingV = 0
    this.camReach = 99
    this.framed = -1
    this.camera.fov = CAMERA.fov
    this.camera.updateProjectionMatrix()
    this.snapCamera()
    const accent = hexCss(ELEMENTS[this.element].accent)
    setSettingsAccent(accent)
    showTutorial({
      touch: this.coarse(),
      art: ART[this.element].name,
      accent,
      own: this.bending?.on ? () => bendGuide(this.bendDevice(), padStyle(this.input.padName), this.openBend ? { goal: this.objectiveText(), lock: !this.duel, all: this.harmonist } : null) : undefined,
      fight: this.depth,
    })
  }

  start(id: ElementId, setup: unknown = this.setup): void {
    if (this.phase === 'play' || this.phase === 'intro' || this.phase === 'ending') return
    closeFactionPicker() // (only a test hook gets here with it up)
    stage2.close()
    city.close()
    stage4.close()
    stage5.close()
    const fromBase = stage2.started(this.baseEnd('left'))
    this.element = id
    this.setup = normalizeSetup(setup, id)
    // (a fight from the base is not what the player picks in the menu)
    this.siege?.dispose()
    this.siege = null
    const siege = this.setup.map?.startsWith('base-siege-') ? this.siegeNext : null
    document.body.classList.toggle('eb-siege', !!siege)
    if (!fromBase && !siege) saveMatchSetup(this.setup)
    // Trial (Tim 16 Dec): the captains wear Fogline's people (captain.ts useTrialLook); pooled captains of the
    // other look are dropped so no soldier borrows one
    const trial = trialPeople(this.setup.mode) && !this.forged()
    if (trial !== trialLook()) {
      useTrialLook(trial)
      this.dropPool()
    }
    // the map (MASTER_PLAN 8.7): rebuilt only when it differs from the one standing
    this.loadMap(this.setup.map ?? DEFAULT_MAP)
    // an arena (the Ruined Plain): the Heartstone, your core, stands in the middle; the others wait hidden outside
    this.arena = arenaHeart(id) ? currentMap().arena ?? null : null
    this.lake = !!currentMap().lake
    // a fortress map (10.1) has no cities: Fortress Siege (10.6) puts a foe's core before the keep as the
    // Hollow Throne and the war band's spawns at the camp
    const fortress = !!currentMap().fortress
    if (fortress) {
      const teams = teamsFor(this.setup, id)
      this.throneOwner = ORDER.find((o) => teams[o] !== teams[id]) ?? 'fire'
      fortressHeart([id, ...ORDER.filter((o) => o !== id && teams[o] === teams[id])], this.throneOwner)
    }
    // a fortress draws its own Hollow Throne (fortress-visuals.ts), so no core shows there; the core stays the
    // Throne's health and hit circle
    // Trial's field has no Heartstone: every core stays hidden at its corner
    this.world.placeCores((o) => (fortress || siege || currentMap().trial ? false : !this.arena || o === id))
    this.citySpots = this.arena || fortress ? [] : citySpotsNow()
    this.lightCities = this.citySpots.length ? ORDER.map((id) => ({ el: id, x: LAYOUTS[id].x, z: LAYOUTS[id].z })) : []
    this.gateShut = gateShutNow()
    this.circlesKey = NaN
    // army size (step 3): soldiers per bastion from the side's size; the mode's numbers scale with it
    const baseMode = getMode(this.setup.mode)
    this.armyCap = armyCaps(baseMode, this.setup, id)
    this.armyK = armyScale(this.armyCap, baseMode)
    this.mode = { ...baseMode, bots: scaledBots(baseMode, this.armyK) }
    if ((this.mode.id === 'stand' || this.mode.id === 'assault') && this.warmed) void this.warmLegion()
    this.level = normalizeDifficulty(this.setup.difficulty)
    this.skill = SKILL[this.level]
    this.retreatTuning = { ...BRAIN, retreatBelow: this.skill.retreatBelow }
    this.acts = new WeakMap()
    this.missedAt = -9
    this.bendField = null
    for (const k of Object.keys(this.botStats) as (keyof typeof this.botStats)[]) this.botStats[k] = 0
    this.setWeather(pickWeather(normalizeWeather(this.setup.weather), Math.random()))
    this.clearDynamics()
    this.perf.newMatch()
    this.marks.clear()
    this.blobs?.clear()
    this.fire.clear()
    this.water.clear()
    this.earth.clear()
    this.air.clear()
    this.sig.clear()
    this.tech.clear()
    this.kit.clear()
    this.glances.clear()
    this.storm.clear()
    document.body.classList.remove('ebz-storm')
    el('btn-attack').textContent = 'Punch'
    this.stormMeter = 0
    this.stormFire = false
    this.stormSlowT = 0
    this.fightSlowT = 0 // combat-depth 3
    this.fight.clear()
    this.evadeVis.clear() // combat-depth 7
    this.lastHit.clear()
    this.labDuel.clear()
    this.heavies.clear()
    this.juggles.clear() // combat-depth 13
    this.botHeavyFs.clear()
    this.auras.clear() // combat-depth 18
    this.reacts.clear() // combat-depth 19
    this.airAt.clear()
    this.rzones.length = 0
    this.surgeV.clear() // combat-depth 23
    this.empowerUntil.clear() // combat-depth 24
    this.ult = null // combat-depth 25
    this.ends.length = 0 // combat-depth 28
    this.awaken.clear() // combat-depth 26
    this.awakenRun?.clear()
    this.barkSt = newBarks()
    this.order = null
    this.orderCd = 0
    this.volleyAt = 0
    this.pushGoal.clear()
    this.bedAt = 0
    this.guardWalls?.clear()
    this.charge?.clear()
    this.guardWas.clear()
    this.breath.clear() // combat-depth 27
    this.grey.clear()
    this.ultVis?.clear()
    this.tellVis?.clear() // combat-depth 30
    this.perilVis?.clear() // combat-depth 31
    this.perils.length = 0
    this.perilCd.clear()
    this.tokens.clear()
    this.rival = null // combat-depth 32
    this.rivalCalled = false
    this.rivalBeaten = null
    this.sOff = null // combat-depth 34
    this.sOffAfter = null
    this.duelPace = null
    this.mercy = null
    this.stunCaps.clear() // combat-depth 39
    this.challengeHold = 0
    this.struckAt.clear()
    this.holdBackUntil = 0
    this.sOffHud?.hide()
    this.duel = null // combat-depth 35
    this.duelFoe = null
    this.duelHud?.hide()
    this.dojoHud?.hide()
    this.dojoLast = null
    this.dojoSeen = 0
    this.comboRun = { on: -1, n: 0, t: -9, best: 0 }
    this.count = newCount()
    this.foeBlow = { step: -1, t: -9 }
    this.tellF.clear()
    this.ultLog.length = 0
    this.surgeBtn = makeSurgeButton()
    this.words?.clear()
    this.hitMarks?.clear()
    Object.assign(this.clash, { mine: -9, on: -1, theirs: -9, by: -1, last: -9 })
    this.auraRims?.clear()
    this.drop = null
    this.risingAt = -99
    this.shieldOpen.clear()
    this.heavyCtx = null
    this.shedQueue.length = 0
    this.stormOwner = null
    this.botStormTarget = null
    this.botStormFire = false
    this.harmMultiT = -1
    this.harmMultiN = 0
    this.kitBusy = 0
    this.shotHold = null
    this.pounding = false
    this.techBusy = 0
    this.botTechs = 0
    this.botKits = 0
    this.fissures = []
    this.whipRun = null
    this.flameOn = false
    this.risingWalls = []
    this.tipHas = false
    this.wHas = false
    this.tracks = new WeakMap()
    this.wades = new WeakMap()
    this.coreMax = this.mode.id === 'stand' ? STAND.heartstone : this.mode.id === 'assault' ? ASSAULT.throneHp : STAT.coreHp
    this.resetCores()
    this.ensureStarters()
    this.view = freshView(this.mode, this.setup, id)
    this.view.cores = this.coreState
    this.stand = null
    this.standSub = null
    this.standReturns = 0
    this.view.stand = undefined
    this.reviveP.clear()
    this.standRevives = 0
    this.standBannerT = 0
    this.calls = newCalls(4)
    this.callLog = []
    this.callT = 0
    if (this.callEl) this.callEl.hidden = true
    if (this.mode.id === 'stand') {
      this.standCamps = ORDER.filter((o) => this.foe(o, id))
      this.stand = newStand(this.standCamps.length, this.setup.endless === true)
      // every city stays in the match: the heroes are never reinforced and the horde comes from stand.ts
      for (const o of ORDER) this.view.troops[o] = 9999
      this.view.stand = { status: 'break', line: standLine(this.stand, 0) }
    }
    this.setupPosts()
    this.setupAssault()
    this.hitCounts = { enemy: 0, allied: 0 }
    this.matchTime = 0
    this.stillUntil = -1
    this.minds = new WeakMap()
    // combat-depth 2: no lab dummy or scripted presses carry into a new match
    this.labDummy = null
    this.labQuiet = false
    this.labPresses = []
    this.combatLog.length = 0
    this.squads.clear()
    this.squadBy.clear()
    this.squadLag.clear()
    this.squadsAt = 0
    this.aurasAt = 0
    this.combat.clear()
    this.lastCorePing = -10
    if (!this.minimap || this.minimapFaction !== id) {
      this.minimap?.dispose()
      this.minimap = new Minimap(el('hud'), { playerFaction: id, colors: this.radarColors(), range: 70 })
      this.minimapFaction = id
    }
    this.minimap.setAllies(ORDER.filter((o) => o !== id && !this.foe(o, id)))
    // look plan Step 95.3: the lake, the island and the causeways on the radar
    const lk = currentMap().lake
    this.minimap.setWater(
      lk ? [{ x: 0, z: 0, r: lk.r }] : [],
      lk ? [{ x: 0, z: 0, r: lk.island }] : [],
      lk ? ORDER.map((o) => { const b = LAYOUTS[o]; const d = Math.hypot(b.x, b.z) || 1; return { x1: (b.x / d) * lk.island, z1: (b.z / d) * lk.island, x2: (b.x / d) * (lk.r + 4), z2: (b.z / d) * (lk.r + 4), w: lk.causeway.half * 2 } }) : [],
    )
    this.minimap.setVisible(false)
    this.radarShown = false
    this.attackers = new Map()
    this.attackersAt = -1
    this.stats = { time: 0, kills: 0, cores: 0, deaths: 0, damage: 0, posts: 0 }
    this.setPaused(false)
    this.countT = -1
    this.showCount('')
    this.artCd = 0
    this.artMax = ART[id].cooldown
    this.pendingArt = null
    this.artSeen = false
    this.finishT = -1
    this.slot = 'shot'
    this.slotB = 'wall'
    this.energy = SIGNATURE.energy.max
    this.energyIdle = 99
    this.lastBlow.t = -99
    this.artCine = null
    this.coreCine = null
    if (this.artWarn) this.artWarn.visible = false
    if (this.artCone) this.artCone.visible = false
    this.warSlam = null
    this.warSlams = 0
    if (this.warSlamRing) this.warSlamRing.visible = false
    this.warlordBar?.hide()
    this.regenWait = 0
    this.hurtFx.clear()
    this.introT = 0
    const wave = this.mode.bots.firstWave
    this.spawnCd = { earth: wave, fire: wave, air: wave, water: wave }
    const lay = LAYOUTS[id]
    const player = this.spawnFighter(id, 'player', lay.spawn.x, lay.spawn.z, lay.yaw)
    this.camYaw = lay.yaw
    const bends = this.mode.id === 'trial2'
    // Trial 2's camera in every mode (the old one only with the old kit)
    this.camPitch = this.oldKit && !bends ? 0.4 : BEND_CAM.pitch
    this.camDist = this.oldKit && !bends ? 6.7 : BEND_CAM.dist
    this.bendPunch = this.bendLift = 0
    el('btn-art').classList.add('sig')
    this.harmonist = normalizeBender(this.setup.bender) === 'harmonist'
    this.harmonyI = 0
    this.harmonySince = 99
    this.harmonyUsed = true
    if (this.harmonist) this.useHarmony(player, 0)
    el('btn-art').textContent = this.slotButton(this.slot)
    el('btn-art2').textContent = this.slotButton(this.slotB)
    this.playerHero = playerHero(id, this.harmonist)
    this.ringT = 0
    this.warlordWave = 0
    this.standCap = null
    this.hordeGate = 0
    if (this.stand) {
      this.heroUp(player)
      this.seedHeroes(id)
    } else if (this.assault) this.seedAssault()
    else if (siege) this.beginSiege(siege, player)
    else for (const faction of ORDER) this.seedArmy(faction)
    const duelish = isDuelMode(this.mode.id)
    // the motion library moves everybody who wears one of character-forge's characters (motion-stage.ts)
    this.motion.on = libraryMode(this.mode.id, this.forged())
    let worn = this.motion.on ? this.motion.character(id, bends ? 'player' : 'trial') : null
    // (an outfit of the character designer's that came as a file is a body of its own, on the same moves)
    const outfit = this.motion.on ? this.motion.body(this.motion.outfit(id, getDesign(id).outfit, bends ? 'player' : 'trial'), id) : null
    const own = outfit ?? this.motion.body(worn, id)
    if (!own) worn = null // (it has not come in: the captain plays the captain's moves)
    if (!bends && !this.oldKit) this.beginOpen(player, worn) // the bending of Trial 2, in every mode
    if (duelish) this.setupDuel(player, worn) // combat-depth 35 (and Trial)
    if (stage2.edge) {
      // the hero of the base: its gear and skills
      player.maxHp *= stage2.edge.health
      player.hp = player.maxHp
      player.speed *= stage2.edge.speed
    }
    const tf = this.duelFoe as Fighter | null // set by setupDuel
    this.trialBeat = this.mode.id === 'trial' && tf ? newBeat(tf.reach, this.skillName(tf), Math.random) : null
    this.trialBusy = this.trialBlocked = this.trialWhiff = false
    this.trialStats = { swings: 0, elements: 0, enters: 0, punishes: 0, flights: 0 }
    // Tim 13 Dec: one on one, so the elements go big (duel-look.ts); not in the Trial (Tim 16 Dec: "less spammy")
    const big = this.mode.id === 'duel'
    setPowerBoost(big ? DUEL_LOOK.count : TRIAL_RHYTHM.powerCount, big ? DUEL_LOOK.blast : TRIAL_RHYTHM.powerBlast)
    // Tim 17 Dec: one on one, the Earth and Water / Ice constructs tower over the fighters (construct-look.ts);
    // every other mode gets the neutral sizes back
    setConstructLook(duelish && !bends) // (Trial 2's constructs are its own)
    this.fight.playerId = player.id // combat-depth 35
    if (this.stand && !this.heroCards) this.heroCards = new HeroCards(this.hud)
    this.heroCards?.show(!!this.stand)
    recordEvent({ type: 'match_start', element: id })
    progression.begin(id, this.scene, this.hud)
    // a big map's ground (10.15): the fine levels round the player now, not a few frames into the match
    this.world.primeGround(player.x, player.z)
    // (a siege always has its walk-up: with Reduce motion it is a few still pictures)
    this.phase = this.reduceMotion && !siege ? 'play' : 'intro'
    ;(this.siege as Stage3 | null)?.init()
    // Fortress Siege (10.12): the flyover up the road once a page visit, in place of the circle
    this.fly = null
    this.aCalls = newAssaultCalls()
    if (this.assault) {
      const path = flyoverPath(this.fort)
      if (wantsFlyover(this.reduceMotion, this.flown.has(currentMap().id), path)) {
        this.fly = { path, time: flyoverTime(path) }
        this.flown.add(currentMap().id)
      }
    }
    document.body.dataset.state = this.phase
    this.menu.hidden = true
    this.fieldnote.hidden = true
    this.hud.hidden = false
    this.end.hidden = true
    if (this.phase === 'play') {
      this.finishIntro(player)
    }
    const touch = this.coarse()
    this.hint(
      this.bending?.on
        ? bendHint(this.bendDevice(), padStyle(this.input.padName))
        : this.input.padConnected
        ? 'Left stick runs, right stick looks. X punches, A jumps, B dodges, RB dashes, LT blocks, Y attacks (LB swaps), D-pad up is your skill (down swaps).'
        : touch
        ? 'Stick to run. Drag the right side to look. Punch, Jump, an attack button and a skill button (swipe them to change move).'
        : 'WASD runs. Mouse looks. Click punches. Q dashes (hold S to dash backward). E attacks (R swaps), F is your skill (T swaps), Z opens the move wheel. Double jump then punch to ground pound.',
    )
    this.hintT = 10
    this.audio.unlock()
    this.audio.ui()
    this.music.stop()
    this.audio.flightLoop(null)
    this.musicStarted = false
    this.musicWanted = true
    this.music.setMuted(this.audio.muted)
    this.tryStartMusic()
    if (own) {
      wearCaptain(player.figure, own)
      this.dressPlayer(outfit ? getDesign(id).outfit : null)
    } else void tryWearGlb(player.figure, id).then(() => this.dressPlayer())
    if (touch) enterPlayMode()
  }

  /** A game mode was picked on the menu: its options, then the side (the last side played, or Earth). */
  private openMode(mode: ModeId, side: ElementId = this.setupPanel?.side ?? this.setupFor, last: unknown = this.setup): void {
    if (this.phase !== 'menu') return
    this.menu.classList.add('ebq-open')
    this.setupPanel?.openMode(mode, side, last)
    if (trialPeople(mode)) void this.preloadTrial()
    if (trialPeople(mode)) void this.preloadBending(mode === 'trial2')
    this.audio.ui()
  }

  /** The setup panel for side `id` in the last mode played (end screen, pause menu, test scripts). */
  private openSetup(id: ElementId): void {
    if (this.phase !== 'menu') return
    this.setupFor = id
    this.menu.classList.add('ebq-open')
    this.setupPanel?.open(id, this.setup)
    this.audio.ui()
  }

  /** Is a settings panel or help card open over the match? (The world holds still under it.) */
  private overlayOpen(): boolean {
    return !!document.getElementById('ebs-settings-overlay') || !!document.getElementById('ebt-tutorial') || !!document.getElementById('eba-overlay') || designerOpen() || factionPickerOpen() || stage2.isOpen || city.isOpen || stage5.isOpen
  }

  // ---------------- the character designer (character-designer.ts, gear.ts) ----------------

  /** the body that is dressed as designed, and the outfit file it wears (null: plates over its own robes) */
  private dressed: { cap: Captain; file: OutfitTier | null } | null = null

  /** Open the designer for the element being played; what is chosen is on the fighter as soon as it closes. */
  private design(back?: () => void): void {
    openDesigner({
      stage: this.motion,
      el: this.phase === 'menu' ? this.setupFor : this.element,
      worn: this.playerWears(),
      onClose: () => {
        if (this.phase !== 'menu') void this.changeClothes()
        else progression.card(document.getElementById('ebcd-card'), this.setupFor)
        back?.()
      },
    })
  }

  /** The exported character the player's body is, or null. */
  private playerWears(): string | null {
    const cap = this.player()?.figure.anim
    return cap ? this.motion.whose(cap) : null
  }

  /** In a running match: another outfit that is a body of its own is put on as soon as it is in; everything else at once. */
  private async changeClothes(): Promise<void> {
    const p = this.player()
    const old = p?.figure.anim
    if (!p || !old) return
    const tier = getDesign(p.faction).outfit
    const who = this.mode.id === 'trial2' ? 'player' : 'trial'
    const file = this.motion.on ? this.motion.outfit(p.faction, tier, who) : null
    const want = this.motion.on ? (file ?? this.motion.character(p.faction, who)) : null
    if (want !== null && want !== this.playerWears()) {
      await this.motion.ready([want], () => new Promise<void>((r) => requestAnimationFrame(() => r())), 5)
      // (the match ended, or another outfit was picked, while it came)
      if (this.player() !== p || p.figure.anim !== old || getDesign(p.faction).outfit !== tier) return
      const cap = this.motion.body(want, p.faction)
      if (cap) {
        old.root.removeFromParent()
        p.figure.owned = p.figure.owned.filter((m) => m !== old.material)
        wearCaptain(p.figure, cap)
        this.dressPlayer(file ? tier : null)
        await this.compileQuiet()
        return
      }
    }
    this.dressPlayer()
    await this.compileQuiet()
  }

  /** The player's fighter as designed for its element (nobody else wears it). `file`: the outfit file its body is. */
  private dressPlayer(file?: OutfitTier | null, late = true): void {
    const p = this.player()
    const cap = p?.figure.anim
    if (this.dressed && this.dressed.cap !== cap) {
      wearGear(this.dressed.cap, plainDesign(), this.element)
      this.dressed = null
    }
    if (!p || !cap) return
    if (file === undefined) file = this.dressed?.file ?? null
    this.dressed = { cap, file }
    const d = getDesign(p.faction)
    // (an outfit of its own whose file did not come: the body keeps the one it has, under built plates if that is the robes)
    const kit = this.motion.gearNow(cap)
    wearGear(cap, d, this.harmonist ? 'black' : p.faction, { plates: !file, kit })
    stage2.dress(cap, p.faction, this.harmonist)
    // character-forge's gauntlets and accessories are still on their way: built ones until they are in
    if (!kit && late) {
      void this.motion.gear(this.motion.whose(cap), d).then((come) => {
        if (!come || this.player()?.figure.anim !== cap) return
        this.dressPlayer(undefined, false)
        void this.compileQuiet()
      })
    }
  }

  private showCount(label: string): void {
    if (label === this.countShown) return
    this.countShown = label
    this.countEl.hidden = !label
    this.countEl.classList.toggle('go', label === FLOW.goWord)
    // a new span restarts the pop animation for each number
    const span = document.createElement('span')
    span.textContent = label
    this.countEl.replaceChildren(span)
    if (label === FLOW.goWord) this.audio.drawSword()
    else if (label) this.audio.ui()
  }

  private setPaused(on: boolean): void {
    this.paused = on
    this.pauseEl.hidden = !on
    document.body.classList.toggle('ebf-paused', on)
    el('btn-pause').hidden = on
  }

  private togglePause(on: boolean): void {
    if (on && (this.paused || !canPause(this.phase, this.overlayOpen()))) return
    if (!on && !this.paused) return
    this.setPaused(on)
    if (on) {
      if (document.pointerLockElement) document.exitPointerLock()
      this.input.clearEdges()
      el('ebf-pause-mode').textContent = `${this.mode.name} · ${ELEMENTS[this.element].bastion}`
      el('ebf-pause-line').textContent = this.objectiveText()
      this.pauseEl.style.setProperty('--accent', hexCss(ELEMENTS[this.element].accent))
      const base = stage2.kind
      const button = (what: string): HTMLElement => this.pauseEl.querySelector<HTMLElement>(`[data-pause="${what}"]`)!
      button('restart').hidden = base === 'siege'
      button('setup').hidden = base !== null
      button('quit').textContent = base === 'siege' ? 'Give up the siege' : base ? 'Back to base' : 'Quit to menu'
      this.pauseEl.querySelector<HTMLButtonElement>('.ebf-primary')?.focus({ preventScroll: true })
      this.audio.ui()
    }
  }

  private pauseAction(what: string): void {
    if (what === 'resume') this.togglePause(false)
    else if (what === 'restart') {
      this.setPaused(false)
      this.phase = 'ended'
      stage2.again()
      void this.launch(this.element, this.setup)
    } else if (what === 'setup') {
      this.setPaused(false)
      this.changeSetup()
    } else if (what === 'settings') {
      openSettings({
        accent: hexCss(ELEMENTS[this.element].accent),
        onClose: () => this.pauseEl.querySelector<HTMLButtonElement>('.ebf-primary')?.focus({ preventScroll: true }),
      })
    } else if (what === 'character') {
      this.design(() => this.pauseEl.querySelector<HTMLButtonElement>('[data-pause="character"]')?.focus({ preventScroll: true }))
    } else if (what === 'quit') {
      this.setPaused(false)
      this.showMenu()
    }
  }

  /** Back to the menu with this bastion's setup panel open (end screen and pause menu). */
  private changeSetup(): void {
    const id = this.element
    this.showMenu()
    this.openSetup(id)
  }

  /** What a fight from the base (src/bases/integration/stage2) comes to. */
  private baseEnd(outcome: FightEnd['outcome']): FightEnd {
    if (this.siege) return { outcome, damage: this.stats.damage, ...this.siege.outcome }
    const at = stage2.target
    const core = at && this.coreState[at]
    return { outcome, damage: this.stats.damage, destroyed: core ? (core.alive ? 1 - Math.max(0, core.hp) / this.coreMax : 1) : 0 }
  }

  private showMenu(): void {
    const left = this.baseEnd('left')
    this.setPaused(false)
    this.countT = -1
    this.showCount('')
    this.setupPanel?.close()
    this.menu.classList.remove('ebq-open')
    this.siege?.dispose()
    this.siege = null
    document.body.classList.remove('eb-siege')
    this.clearDynamics()
    this.resetCores()
    for (const s of this.structures) {
      if (!s.starter) continue
      s.mesh.visible = false
    }
    this.phase = 'menu'
    this.menu.hidden = false
    this.fieldnote.hidden = false
    this.hud.hidden = true
    this.end.hidden = true
    document.body.dataset.state = 'menu'
    if (document.pointerLockElement) document.exitPointerLock()
    setSettingsAccent('#e2b84a')
    this.haltMusic()
    progression.card(document.getElementById('ebcd-card'), this.element)
    if (stage2.home(left)) this.setup = normalizeSetup(loadMatchSetup(), this.element)
  }

  /**
   * The end screen's Instant Rematch (src/progression): the same match again on the field that stands, with no loading
   * screen, no fly-in and only the last beat of the count. `start` makes the fighters, stamina, cool-downs and rounds
   * anew; everything they need is still in memory from the match just played.
   */
  /** A match is shown now: what the frames behind the loading screen taught the pacer is forgotten. */
  private freshClock(): void {
    this.pacer = newPacer()
    this.shownFrames = 0
  }

  private async instantRematch(): Promise<void> {
    if (this.launching || this.phase !== 'ended' || !progression.endSeen()) return
    this.launching = true
    const t0 = performance.now()
    try {
      // (another outfit may have been picked on the end screen: a moment for its body, never a long one)
      if (this.motion.on) {
        const who = this.mode.id === 'trial2' ? 'player' : 'trial'
        const wear = this.motion.outfit(this.element, getDesign(this.element).outfit, who) ?? this.motion.character(this.element, who)
        if (wear !== this.playerWears()) await Promise.race([this.motion.ready([wear], () => new Promise<void>((r) => requestAnimationFrame(() => r()))), this.sleep(1200)])
      }
      stage2.again()
      this.start(this.element, this.setup)
      const p = this.player()
      if (!p) return
      this.fly = null
      if (this.siege?.cutscene) this.siege.go()
      if ((this.phase as string) === 'intro') {
        this.introT = 100 // (no fly-in, and nobody gets up from one knee)
        this.finishIntro(p)
      }
      // a duel of rounds has a count of its own ("Round 1 ... Hajime!"); everywhere else one beat, then "Hajime!"
      const rounds = this.duel && !this.pairBend && !this.duelStill()
      this.countT = rounds ? FLOW.count + FLOW.goHold : FLOW.count - 1
      this.freshClock()
    } finally {
      this.launching = false
      this.loadLog.push({ kind: 'match', mode: this.mode.id, map: this.setup.map, total: +((performance.now() - t0) / 1000).toFixed(2), stages: { rematch: 1 }, capped: false })
      if (this.loadLog.length > 12) this.loadLog.shift()
    }
  }

  // ---------------- the base siege (src/bases/integration/stage3) ----------------

  private siege: Stage3 | null = null
  /** The siege the next match on its map is (kept for a restart). */
  private siegeNext: Stage3Start | null = null

  private launchSiege(side: ElementId, s: Stage3Start, setup: Partial<MatchSetup> = {}): Promise<void> {
    this.siegeNext = s
    const map = siegeMap(s.options.defender, side, getMap('ruined-plain'))
    registerMap(map)
    return this.launch(side, { ...setup, mode: 'siege', map: map.id, weather: 'clear' })
  }

  /** The fight in place of the armies and cores: the player's fighter at its place, everybody else is the siege's own. */
  private beginSiege(s: Stage3Start, player: Fighter): void {
    this.siege = new Stage3(s, {
      scene: this.scene, camera: this.camera, crowd: this.crowd, fx: this.fx, smoke: this.smokeFx, earth: this.earth, air: this.air,
      audio: this.audio, music: this.music, hud: this.hud, heightAt, surfaceAt,
      tier: () => this.perf.tier,
      hero: () => this.player(),
      hurtHero: (damage, x, z, knock) => {
        const p = this.player()
        const run = this.openBend
        if (!p?.alive || run?.untouched || run?.sheltered(p.x, p.z, x, z, damage)) return
        this.hurtFighter(p, null, { damage, burn: 0, burnDps: 0, slow: 0, knock }, { x, z })
      },
      placeHero: (x, z, yaw) => {
        const p = this.player()
        if (!p) return
        const at = resolveCircle(x, z, p.radius, this.world.colliders)
        Object.assign(p, { x: at.x, z: at.z, yaw, drawYaw: yaw, kx: 0, kz: 0 })
        p.mv.vx = p.mv.vz = 0
        this.camYaw = yaw
        this.fillCircles()
        this.snapCamera()
      },
      announce: (text) => this.announce(text),
      shake: (x, z, k) => this.earthShake(x, z, k),
      popup: (x, y, z, damage) => this.popup(x, y, z, damage, this.element),
      reduceMotion: () => this.reduceMotion,
      speaks: () => getSettings().battleChatter !== 'off',
      keysFree: () => this.phase === 'play' && !this.paused && !this.overlayOpen(),
      gameCamera: (eye, look) => {
        this.camYaw = player.yaw
        this.fillCircles()
        eye.copy(this.desiredCamera().pos)
        look.copy(this.lookTarget)
      },
      play: () => {
        this.introT = 100
        this.finishIntro(player)
      },
    })
    const at = this.siege.spawn
    Object.assign(player, { x: at.x, z: at.z, yaw: at.yaw, drawYaw: at.yaw })
    this.camYaw = at.yaw
  }

  private clearDynamics(): void {
    this.bending?.stop()
    this.kicks.clear()
    this.duelBlastAt.clear()
    this.strikes.clear()
    this.jumps.clear()
    this.clearBends()
    this.lockId = -1
    this.lockHeld = false
    this.stance = newStance()
    this.strafeLock = null
    this.orbitHold = -1
    this.vault = null
    this.fightAgo = Infinity
    for (const f of this.fighters) {
      this.returnCaptain(f)
      disposeFigure(f.figure)
    }
    this.fighters.length = 0
    this.crowd.clear()
    for (let i = this.structures.length - 1; i >= 0; i--) {
      const s = this.structures[i]
      if (s.starter) continue
      this.disposeObject(s.mesh)
      this.structures.splice(i, 1)
    }
    for (const shot of this.shots) {
      shot.alive = false
      shot.mesh.visible = false
      shot.mark = -1
    }
    for (const m of this.towerMarks) {
      m.mesh.visible = false
      m.shot = -1
      m.fade = 0
    }
  }

  private resetCores(): void {
    if (!this.world) return
    for (const id of ORDER) {
      const core = this.world.cores[id]
      const nodes = core
      nodes.crystal.visible = true
      nodes.beam.visible = true
      nodes.rubble.visible = false
      nodes.light.intensity = 16
    }
  }

  // the cores' full health: the Heartstone in Last Stand is tougher (MASTER_PLAN 9.2)
  private coreMax = STAT.coreHp
  // Last Stand (9.2): the waves (stand.ts), the camps they come from, downed heroes' revive progress,
  // teammates the player brought back, and the wave banner
  private stand: StandState | null = null
  // Fortress Siege (10.6): the lines, tickets and zones (assault.ts), the citadel's features, whose core is the
  // Hollow Throne, the war band's squads (warband.ts) and the stand-in garrison per spawn (until 10.7's horde)
  private assault: AssaultState | null = null
  private fort: FortFeature[] = []
  private throneOwner: ElementId = 'fire'
  private band: { squad: Squad; share: number; faction: ElementId; order: SquadOrder; members: Fighter[]; wait: number; champ: Fighter | null }[] = []
  private bandOf = new WeakMap<Fighter, number>()
  private bandLost = 0
  private garrison: { id: string; line: number; x: number; z: number; members: Fighter[]; wait: number; hordeWait: number }[] = []
  /** posts owed an elite bender: one spawns a tick (a fighter builds its figure; a whole line at once stutters a phone) */
  private eliteDue: number[] = []
  /** 10.9: fortress parts broken open, the way-finding grid over the colliders and its flow fields per goal */
  private siegeOpen = new Set<string>()
  private siegeG: SiegeGrid | null = null
  private siegeGKey = NaN
  private siegeFields = new Map<number, Int16Array>()
  private siegeBuilt = 0
  /**
   * 10.9 siege tools: ladders, Earth ramps, Air updrafts and ice bridges standing now (`siege-tools.ts` rules,
   * chat B's `siege-visuals.ts` looks), who is climbing one (`climbs`: the tool and seconds up it), the tool a war
   * band bot is making for (`boardWant`), when a part's attackers may make the next tool (`toolNext`), and the ram.
   */
  private siegeVis: SiegeVisuals | null = null
  private tools: SiegeTool[] = []
  private toolN = 0
  private climbs = new Map<Fighter, { tool: SiegeTool; t: number }>()
  private boardWant = new WeakMap<Fighter, SiegeTool>()
  private toolNext = new Map<string, number>()
  private toolThinkT = 0
  private ram: { st: RamState; b: Structure; id: string; crew: Fighter[]; crewT: number; pushers: number } | null = null
  /**
   * The horde (10.7; horde.ts, horde-visuals.ts): hundreds of ashigaru that are not Fighters. `hordePost[i]` is the
   * garrison post slot i belongs to; `hordeFoes` / `hordeFoeOf` are the war band and you as the horde sees you;
   * `hordeUnits` are stand-ins (one per slot) so the move kit, techniques and the Storm can hit them like
   * fighters (`unitsNow`).
   */
  private horde: Horde | null = null
  private hordeVis: HordeVisuals | null = null
  private hordePost = new Int16Array(0)
  private hordeFoes: HordeFoe[] = []
  private hordeFoeOf: Fighter[] = []
  private hordeUnits: HordeUnit[] = []
  private unitList: (Fighter | HordeUnit)[] = []
  private hordeKills = 0
  private zoneViews: PostView[] = []
  private standCamps: ElementId[] = []
  private reviveP = new Map<Fighter, number>()
  private standRevives = 0
  /** Last Stand (9.3): the player's hero, and the Water hero's healing-ring timer. */
  private playerHero: HeroId = 'fire'
  private ringT = 0
  /** The wave whose warlord has come (9.4). */
  private warlordWave = 0
  /** Test hook only: the alive cap instead of the device's (benchmarks). */
  private standCap: number | null = null
  /** Balance runs (9.7, test hook `standIn`): a hero bot plays the player's hero; the player waits off the field, untouchable. */
  private standSub: Fighter | null = null
  /** Horde fighters sent back to their camp after getting wedged in the ruins (balance runs read it). */
  private standReturns = 0
  private heroWorld: PostWorld | null = null
  private heroWorldAt = -1
  private reviveRings: THREE.Mesh[] = []
  private standBanner = ''
  private standBannerT = 0
  /** Last Stand announcer (9.7): what has been called, the line under the wave banner, and how long it shows. */
  private calls: CallState = newCalls(4)
  private callEl: HTMLElement | null = null
  private callT = 0
  private callCheckT = 0
  private callLog: string[] = []

  private coreState: Record<ElementId, { hp: number; alive: boolean }> = {
    earth: { hp: this.coreMax, alive: true },
    fire: { hp: this.coreMax, alive: true },
    air: { hp: this.coreMax, alive: true },
    water: { hp: this.coreMax, alive: true },
  }

  private coreNodes(id: ElementId): CoreNodes {
    return this.world.cores[id]
  }

  private ensureStarters(): void {
    for (const id of ORDER) {
      this.coreState[id] = { hp: this.coreMax, alive: true }
    }
    // an arena or a fortress has no city gates or gate towers
    if (this.arena || currentMap().fortress) return
    if (this.startersMade) {
      for (const s of this.structures) {
        if (!s.starter) continue
        s.hp = s.maxHp
        s.alive = true
        s.mesh.visible = true
        s.mesh.scale.set(1, 1, 1)
        s.cooldown = 0.4
        s.tw = makeTower()
        s.mark = -1
        s.open = 0
      }
      return
    }
    for (const id of ORDER) {
      for (const t of LAYOUTS[id].towers) this.addStructure(id, 'tower', t.x, t.z, true)
      // the city's door (MASTER_PLAN 8.2)
      const lay = LAYOUTS[id]
      const g = gateSpot(lay.yaw)
      this.addStructure(id, 'gate', lay.x + g.x, lay.z + g.z, true, false, lay.yaw)
    }
    this.startersMade = true
  }

  /** Last Stand (9.3): the four ally heroes, each from a city on your side, lined up just inside the Heartstone's gate. */
  /** A Last Stand hero's health and damage (HERO.hp / HERO.damage times a captain's). */
  private heroUp(f: Fighter): void {
    f.maxHp *= HERO.hp
    f.hp = f.maxHp
    f.damage *= HERO.damage
  }

  private seedHeroes(id: ElementId): void {
    const lay = LAYOUTS[id]
    const fx = Math.sin(lay.yaw)
    const fz = Math.cos(lay.yaw)
    const partner = ORDER.find((o) => o !== id && !this.foe(o, id)) ?? id
    const allies = allyHeroes(this.playerHero)
    // in the arena all five are one company round the Heartstone (no cities to come out of)
    const homes = this.arena ? allies.map(() => id) : heroHomes(id, partner, allies)
    allies.forEach((h, k) => {
      if (this.arena) {
        const a = (k + 0.5) * (Math.PI / 2) + Math.PI / 4
        const at = resolveCircle(Math.sin(a) * 7, Math.cos(a) * 7 - 2, 0.5, this.world.colliders)
        const look = h === 'harmonist' ? id : h
        const f = this.spawnFighter(id, 'defend', at.x, at.z, Math.atan2(at.x, at.z), look)
        f.hero = h
        f.bendEl = HEROES[h].el
        f.homeX = at.x
        f.homeZ = at.z
        this.heroUp(f)
        return
      }
      const side = (k - 1.5) * 3
      const at = resolveCircle(lay.spawn.x - fz * side + fx * 3, lay.spawn.z + fx * side + fz * 3, 0.5, this.world.colliders)
      // the Harmonist ally wears the captain of its home city, recoloured in all four (9.5)
      const look = h === 'harmonist' ? homes[k] : h
      const f = this.spawnFighter(homes[k], 'defend', at.x, at.z, lay.yaw, look)
      f.hero = h
      f.bendEl = HEROES[h].el
      f.homeX = at.x + fx * 4
      f.homeZ = at.z + fz * 4
      this.heroUp(f)
    })
  }

  private seedArmy(faction: ElementId): void {
    const lay = LAYOUTS[faction]
    const rival = enemyBastion(faction, this.matchView())
    const goal = rival ? LAYOUTS[rival] : lay
    const march = (t: number, side: number) => {
      const x = lay.spawn.x + (goal.x - lay.spawn.x) * t + side
      const z = lay.spawn.z + (goal.z - lay.spawn.z) * t
      this.spawnFighter(faction, 'march', x, z, lay.yaw)
    }
    // The opening army, in this order; a mode can start with fewer.
    const army = [
      () => this.spawnFighter(faction, 'defend', lay.spawn.x + 2.2, lay.spawn.z - 0.6, lay.yaw),
      () => march(0.36, 2.4),
      () => march(0.24, -2.4),
      () => this.spawnFighter(faction, 'skirmish', lay.x * 0.52, lay.z * 0.52, lay.yaw),
    ]
    const start = Math.min(this.mode.bots.start, this.armyCap[faction])
    for (const spawn of army.slice(0, start)) spawn()
    // bigger armies (step 3): the rest of the opening marches out in ranks of three behind them
    for (let i = army.length; i < start; i++) {
      const rank = Math.floor((i - army.length) / 3)
      march(Math.max(0.04, 0.3 - rank * 0.045), (((i - army.length) % 3) - 1) * 2.2)
    }
  }

  /** Spawns soldiers round a bastion's spawn point until it has `n` (test hook `army`, MASTER_PLAN 8.3). */
  private fillArmy(faction: ElementId, n: number): void {
    const lay = LAYOUTS[faction]
    let have = 0
    for (const f of this.fighters) if (f.alive && f.faction === faction && f.role !== 'player') have++
    for (let k = 0; have < n; k++, have++) {
      const at = armySpot(k, lay.spawn.x, lay.spawn.z)
      const p = resolveCircle(at.x, at.z, 0.5, this.world.colliders)
      const role: Role = k % 10 === 0 ? 'defend' : k % 4 === 0 ? 'skirmish' : 'march'
      this.spawnFighter(faction, role, p.x, p.z, lay.yaw)
    }
  }

  /** `look`: an ally hero (Last Stand 9.3) who wears a full captain of that element and has a captain's stats. */
  private spawnFighter(faction: ElementId, role: Role, x: number, z: number, yaw: number, look?: ElementId, opts?: { skin?: ElementId; cls?: ClassId; /** wears this one instead of its element's captain */ body?: Captain | null }): Fighter {
    const def = ELEMENTS[look ?? faction]
    const hero = role === 'player' || !!look
    // class (MASTER_PLAN 5.4): the player's from the match setup, bots' from the mix
    const cls: ClassId = opts?.cls ?? (role === 'player' ? normalizeClass(this.setup.fighterClass) : look ? 'samurai' : pickBotClass(Math.random()))
    const skin = look ?? opts?.skin ?? faction
    const stats = applyClass(
      {
        hp: hero ? def.playerHp : def.soldierHp,
        speed: hero ? def.playerSpeed : def.soldierSpeed,
        damage: hero ? def.playerDamage : def.soldierDamage,
        period: hero ? def.attackPeriod : def.soldierPeriod,
        reach: hero ? STAT.attackReach : STAT.soldierReach,
      },
      cls,
    )
    const fig = makeFigure(skin, hero)
    const radius = hero ? STAT.playerRadius : STAT.soldierRadius
    const spot = resolveCircle(x, z, radius, this.world.colliders)
    const lane = ((this.nextId % 5) - 2) * 0.8
    const fighter: Fighter = {
      id: this.nextId++,
      faction,
      bendEl: opts?.skin ?? faction,
      skin,
      role,
      x: spot.x,
      z: spot.z,
      yaw,
      hp: stats.hp,
      maxHp: stats.hp,
      radius,
      speed: stats.speed,
      damage: stats.damage,
      period: stats.period,
      reach: stats.reach,
      alive: true,
      figure: fig,
      swing: -1,
      swingStep: 0,
      cooldown: role === 'march' ? 0.3 : 0,
      hits: [],
      burnT: 0,
      heatT: -1,
      soakT: 0,
      frostT: 0,
      marks: newMarks(),
      bannerUntil: 0,
      capFade: 1,
      capLeaving: false,
      hipYaw: 0,
      strafeBack: false,
      stepVx: 0,
      stepVz: 0,
      stepT: 0,
      wallCd: 0,
      flyT: -1,
      strafeSide: 0,
      strafePickT: 0,
      slideRoll: 1,
      chargeCd: 0,
      tumbleT: -1,
      animYaw: 0,
      gait: Math.random(),
      dustT: 0, // combat-depth 18
      gustT: 0,
      gustX: 0,
      gustZ: 0,
      hitsN: 0,
      hitSideV: 'front',
      hitT: 9,
      downT: -1,
      sinceDown: Infinity,
      recoilsN: 0,
      staggersN: 0,
      sinceStagger: Infinity,
      staggerLen: 0,
      lastWeight: 0,
      burnDps: 0,
      burnAcc: 0,
      slowT: 0,
      kx: 0,
      kz: 0,
      hurt: 0,
      guard: 0,
      deadT: 0,
      bob: Math.random() * 5,
      moving: 0,
      lean: 0,
      stuckT: 0,
      progD: Infinity,
      progT: 0,
      detourT: 0,
      detours: 0,
      sampleT: 0,
      sampleX: spot.x,
      sampleZ: spot.z,
      commandT: 0,
      command: null,
      lane,
      homeX: LAYOUTS[faction].spawn.x + (role === 'defend' ? lane : 0),
      homeZ: LAYOUTS[faction].spawn.z + (role === 'defend' ? 1.2 : 0),
      mv: makeMoveState(),
      motion: makeMotion(),
      flipT: -1,
      grd: makeGuard(),
      stunT: 0,
      guardHits: 0,
      parries: 0,
      combo: makeCombo(),
      strike: makeStrikeButton(),
      bendCd: 0,
      techCd: BOT_TECH.first[0] + Math.random() * (BOT_TECH.first[1] - BOT_TECH.first[0]),
      kitCd: BOT_KIT.first[0] + Math.random() * (BOT_KIT.first[1] - BOT_KIT.first[0]),
      slam: null,
      bendThinkT: Math.random() * 0.6,
      cast: '',
      castLead: 0.1,
      bank: 0,
      prevYaw: yaw,
      drawYaw: yaw,
      stormM: 0,
      harmT: -1,
      castFaceT: 0,
      cls,
      auraK: 1,
      dodgeSeen: 0,
    }
    fig.root.position.set(fighter.x, heightAt(fighter.x, fighter.z), fighter.z)
    fig.root.rotation.y = yaw
    this.scene.add(fig.root)
    // Everyone wears the rigged, motion-captured samurai of their element (the player's is loaded in
    // start() as before). Soldiers stand a touch smaller than captains.
    fig.root.scale.setScalar((hero ? 1 : 0.94) * CLASSES[cls].scale)
    fig.root.userData.baseScale = fig.root.scale.x
    if (opts?.body) wearCaptain(fig, opts.body)
    else if (look) void tryWearGlb(fig, look)
    else if (!hero) {
      // drawn by the crowd (8.3); if its bake fails, the soldier wears its own full captain as before
      makeCrowd(fig)
      void this.crowd.prepare(skin).then((ok) => {
        if (ok || !fig.root.parent) return
        fig.crowd = false
        crowdFigureLive(fig, true)
        void tryWearGlb(fig, skin)
      })
    }
    this.fighters.push(fighter)
    return fighter
  }

  private player(): Fighter | undefined {
    return this.fighters.find((f) => f.role === 'player')
  }

  private updateSim(dt: number, raw: number): void {
    if (this.phase === 'play') {
      if (this.bending?.on && !this.myStorm) {
        // the bending moves come through bending-input.ts; the old kit's buttons rest
        const e = this.edge
        // (a scripted Dodge is the bending's own)
        if (e.dodge && this.openBend) this.bending.input.push('dodge')
        e.art = e.swap = e.swapBack = e.skill = e.skillSwap = e.skillSwapBack = e.dodge = e.dash = false
        if (this.pairBend || this.duel) {
          // (one foe: every move finds them, nothing to lock on to)
          e.storm = this.pairBend ? false : e.storm
          e.lock = false
          e.switchDir = 0
          e.tapAt = null
        }
      }
      // (no move swaps in Harmony Storm: both element buttons are the air blast)
      const calm = !this.storm.active
      if (this.edge.swap && calm) this.swapSlot()
      if (this.edge.swapBack && calm) this.swapSlot(true)
      if (this.edge.skillSwap && calm) this.swapSkill()
      if (this.edge.skillSwapBack && calm) this.swapSkill(true)
      // the right-stick click (storm + lock) calls the storm only when there is one to call (Step 40.3)
      const stormCall = this.harmonist && (this.storm.active || canStart(this.stormMeter, false))
      if (this.edge.storm && (!this.edge.lock || stormCall)) this.toggleStorm()
      else if (this.edge.lock) this.toggleLock()
      if (this.edge.switchDir) this.switchLock(this.edge.switchDir)
      if (this.edge.tapAt) this.tapLock(this.edge.tapAt.x, this.edge.tapAt.y)
      // in Harmony Storm the attack element button fires the Storm Volley, the skill button the air blast
      // (Tim 14 Dec: more moves inside the storm; heavy = Comet Dive, dash = Gale Rush, block = Element Ward)
      if (this.storm.active && (this.edge.art || this.edge.skill)) {
        if (this.edge.art && this.stormOwner === this.player()) this.storm.volley(this.camYaw, this.stormPitch())
        if (this.edge.skill) this.storm.blast()
      }
      else {
        // combat-depth 24: with the Surge button held (and a segment), the move is Empowered
        const pl = this.edge.art || this.edge.skill ? this.player() : undefined
        const emp = !!pl && canEmpower(this.surgeBtn, this.surgeOf(pl))
        this.empowerArm = emp && !!this.edge.art
        if (this.edge.art) this.useSlot(this.slot, 'attack')
        this.empowerArm = emp && !!this.edge.skill && !this.surgeBtn.used
        if (this.edge.skill) this.useSlot(this.slotB, 'skill')
        this.empowerArm = false
      }
      this.matchTime += dt
      this.stats.time += dt
      this.artCd = Math.max(0, this.artCd - dt)
      this.mightOn++ // Tim 13 Dec: element hits are mightier (element-might.ts)
      this.stepArt(dt)
      this.stepWarSlam(dt)
      this.stepSignature(dt)
      this.mightOn--
      // the element on the fists (8.1): on game time, so it keeps pace with the fight at any frame rate
      this.updateFists(this.player(), dt)
      stepCount(this.count, dt)
      this.expireArt(dt)
      this.updatePulses(dt)
      this.tickSpawns(dt)
      if (this.stand) this.stepStandMode(dt)
      if (this.assault) this.stepAssaultMode(dt)
      if (this.duel) this.stepDuelMode(dt) // combat-depth 35
      this.countFielded()
      this.tickPosts(dt)
      this.siege?.update(dt)
      this.checkEnd()
    }
    if (this.phase === 'ending') {
      this.endTimer -= raw
      if (this.endTimer <= 0) this.showEnd()
    }
    this.fillCircles()
    this.updateFighters(dt)
    this.bending?.step(dt) // Trial 2: the slabs, walls, spikes and water
    // before the shots, which set this frame's moving air pockets
    this.air.update(dt, this.matchTime)
    this.sig.update(dt, this.matchTime)
    this.mightOn++
    this.updateBends(dt)
    this.mightOn--
    this.glances.update(dt)
    this.strikes.update(dt)
    this.jumps.update(dt, (id) => this.boostFeet(id))
    this.fx.syncScale(this.renderer, this.camera)
    this.fx.update(dt)
    this.smokeFx.syncScale(this.renderer, this.camera)
    syncWaterLight(this.sunDir, this.sun.color, this.hemi.color, this.hemi.groundColor)
    this.smokeFx.update(dt)
    this.fire.update(dt, this.matchTime)
    this.water.update(dt, this.matchTime)
    // a tall spike ring parts toward the camera (earth-fx.ts `spikeOpen`)
    this.earth.viewX = this.camera.position.x
    this.earth.viewZ = this.camera.position.z
    this.earth.update(dt, this.matchTime)
    this.updateRisingWalls(dt)
    this.pulseMusic(dt)
    this.refreshSquads()
    this.refreshAuras()
    this.updateTowers(dt)
    this.updateGates(dt)
    this.updateShots(dt)
    for (let i = this.fighters.length - 1; i >= 0; i--) {
      const f = this.fighters[i]
      if (f.role !== 'player' && !f.alive && bodyGone(f.deadT) && !(this.stand && !this.foe(f.faction, this.element))) {
        this.returnCaptain(f)
        disposeFigure(f.figure)
        this.fighters.splice(i, 1)
      }
    }
  }

  private tickSpawns(dt: number): void {
    if (this.labQuiet || this.siege) return // combat-depth 2: a lab fight has no reinforcements
    if (this.stand) {
      this.standSpawn(dt)
      return
    }
    // Fortress Siege: the war band and the garrison are sent by stepAssaultMode
    if (this.assault) return
    const view = this.matchView()
    for (const id of ORDER) {
      if (!canReinforce(this.mode, view, id)) continue
      this.spawnCd[id] -= dt
      if (this.spawnCd[id] > 0) continue
      this.spawnCd[id] = reinforceEvery(this.mode, id, this.element)
      const alive = this.fighters.filter((f) => f.alive && f.faction === id && f.role !== 'player')
      if (alive.length >= this.armyCap[id]) continue
      const defenders = alive.filter((f) => f.role === 'defend').length
      // Conquest: the gate post is the defence, so one defender is enough (MASTER_PLAN 5.3)
      const role: Role = defenders < (this.posts ? 1 : 2) ? 'defend' : alive.length % 4 === 0 ? 'skirmish' : 'march'
      const lay = LAYOUTS[id]
      // Conquest: reinforcements walk out of the team's post nearest home (home itself if none is held)
      const post = this.posts ? spawnPost(this.posts.views, this.view.teams[id], lay.x, lay.z) : null
      const at = post ? resolveCircle(post.x + (Math.random() - 0.5) * 3, post.z + (Math.random() - 0.5) * 3, 0.5, this.world.colliders) : lay.spawn
      this.spawnFighter(id, role, at.x, at.z, lay.yaw)
      this.view.troops[id] -= 1
    }
  }

  /** Last Stand (9.2): send the wave out of the camps (the cities across the field), under the alive cap. */
  private standSpawn(dt: number): void {
    const st = this.stand as StandState
    let alive = 0
    for (const f of this.fighters) if (f.alive && this.foe(f.faction, this.element)) alive++
    const open = this.standCamps.map((c) => this.coreState[c].alive)
    // every camp broken: the rest of the wave never comes
    if (!open.some(Boolean)) st.toSpawn = 0
    const plan = spawnPlan(st, dt, alive, this.standCap ?? aliveCap(this.coarse()), open)
    for (let i = 0; i < plan.length; i++) {
      const camp = this.standCamps[i]
      const lay = LAYOUTS[camp]
      for (let k = 0; k < plan[i]; k++) {
        const at = this.hordeSpot(lay, 7)
        // the horde always marches (a skirmisher would hang about the centre waiting for company)
        this.makeLegion(this.spawnFighter(camp, 'march', at.x, at.z, at.yaw), pickLegion(Math.random()))
      }
    }
    // from wave 5 a warlord leads the second half of the wave (9.4)
    const skill = normalizeDifficulty(this.setup.difficulty)
    const size = st.endless ? endlessSize(st.wave, skill) : waveSize(st.wave, skill)
    const openCamps = this.standCamps.filter((_, i) => open[i])
    if (st.phase === 'wave' && openCamps.length && warlordDue(st.wave, size - st.toSpawn, size, this.warlordWave === st.wave)) {
      this.warlordWave = st.wave
      const camp = openCamps[Math.floor(Math.random() * openCamps.length)]
      const at = this.hordeSpot(LAYOUTS[camp], 0)
      const lord = this.spawnFighter(camp, 'march', at.x, at.z, at.yaw, camp)
      this.makeLegion(lord, 'warlord')
      this.battleEvent('horn', lord.x, lord.z)
      this.shout('warlord', lord, true)
      const seen = this.player()
      const spotter = seen ? this.nearestOfSide(this.element, seen.x, seen.z, 40) : null
      if (spotter) this.shout('warlord', spotter, true)
      this.hint('A warlord leads this wave. Bring him down!')
      this.hintT = 3
    }
  }

  /**
   * Where a horde fighter steps out: before its camp's city on a map of cities (scattered `spread` m); in the
   * arena, outside one of the four entrances in turn, facing in.
   */
  private hordeSpot(lay: { spawn: { x: number; z: number }; yaw: number }, spread: number): { x: number; z: number; yaw: number } {
    if (this.arena) {
      const p = arenaSpawn(this.arena, this.hordeGate++, Math.random())
      const at = resolveCircle(p.x, p.z, 0.5, this.world.colliders)
      return { x: at.x, z: at.z, yaw: Math.atan2(-at.x, -at.z) }
    }
    const at = resolveCircle(lay.spawn.x + (Math.random() - 0.5) * spread, lay.spawn.z + (Math.random() - 0.5) * spread, 0.5, this.world.colliders)
    return { x: at.x, z: at.z, yaw: lay.yaw }
  }
  private hordeGate = 0

  /** Turns a fresh horde fighter into one of the Hollow Legion (9.4): its numbers, its size. */
  private makeLegion(f: Fighter, kind: LegionKind): void {
    const st = legionStats(kind)
    const def = ELEMENTS[f.faction]
    f.legion = kind
    // the warlord wears a full captain but is measured against a soldier
    const hp = (kind === 'warlord' ? def.soldierHp : f.maxHp) * st.hp
    f.hp = f.maxHp = hp
    f.damage = (kind === 'warlord' ? def.soldierDamage : f.damage) * st.damage
    f.speed *= st.speed
    f.figure.root.scale.multiplyScalar(st.size)
    f.figure.root.userData.baseScale = f.figure.root.scale.x
  }

  // ---------------- Fortress Siege (MASTER_PLAN 10.6; rules in assault.ts) ----------------

  /** The spawn picker (Tim, 13 Dec): while the player is down in Fortress Siege, choose the held base to come back at. */
  private updateSpawnPicker(player: Fighter | undefined): void {
    const down = !!(this.assault && player && !player.alive && this.phase === 'play')
    if (!down) {
      this.spawnPicker?.hide()
      this.pickDetails = null
      return
    }
    if (!this.spawnPicker) this.spawnPicker = initSpawnPicker(this.hud, (id) => this.spawnPick(id))
    const st = this.assault!
    const spots = openSpawns(st, this.fort)
    if (this.spawnChoice && !spots.some((s) => s.id === this.spawnChoice)) this.spawnChoice = null // lost: back to the furthest
    // the detail: counted four times a second, not every frame
    this.pickT -= 1
    if (this.pickT <= 0 || !this.pickDetails || this.pickDetails.length !== spots.length) {
      this.pickT = 15
      this.pickDetails = spawnDetails(st, spots, (x, z, r) => this.countAround(x, z, r))
    }
    const details = this.pickDetails
    const line = st.lines[st.line]
    this.spawnPicker.update({
      spots,
      details,
      chosen: this.spawnChoice,
      suggest: suggestSpawn(details),
      left: this.mode.respawnDelay - player!.deadT,
      front: line ? line.name : 'The Hollow Throne',
      fell: stripAlong(st, spots, player!.z),
    })
  }

  /** Foes (garrison fighters and horde soldiers) and war band fighters within r of a point, for the spawn picker. */
  private countAround(x: number, z: number, r: number): { foes: number; allies: number } {
    let foes = this.horde ? countNear(this.horde, x, z, r) : 0
    let allies = 0
    const r2 = r * r
    for (const f of this.fighters) {
      if (!f.alive || f.role === 'player' || (f.x - x) ** 2 + (f.z - z) ** 2 > r2) continue
      if (this.foe(f.faction, this.element)) foes++
      else allies++
    }
    return { foes, allies }
  }

  /** Pick where the player comes back (null = the furthest open spawn). False for a spawn the war band does not hold. */
  spawnPick(id: string | null): boolean {
    if (!this.assault) return false
    if (id !== null && !openSpawns(this.assault, this.fort).some((s) => s.id === id)) return false
    this.spawnChoice = id
    this.hint(id === null ? 'You will come back at the furthest base.' : `You will come back at ${spawnName(id).replace(/^The /, 'the ')}.`)
    this.hintT = 2
    return true
  }

  /** A new Fortress Siege match: the lines, the zones' banners, the pips over the objective. */
  private setupAssault(): void {
    this.assault = null
    this.spawnChoice = null
    this.band = []
    this.bandOf = new WeakMap()
    this.bandLost = 0
    this.garrison = []
    this.eliteDue = []
    for (let i = this.structures.length - 1; i >= 0; i--) if (this.structures[i].kind === 'breach') this.structures.splice(i, 1)
    this.siegeOpen = new Set()
    this.siegeG = null
    this.siegeFields.clear()
    this.siegeVis?.clear()
    this.tools = []
    this.climbs.clear()
    this.boardWant = new WeakMap()
    this.toolNext.clear()
    this.ram = null
    this.zoneViews = []
    this.view.assault = undefined
    if (this.horde) clearHorde(this.horde)
    this.horde = null
    this.hordeVis?.clear()
    this.hordeKills = 0
    const def = currentMap().fortress
    if (this.mode.id !== 'assault' || !def) return
    // the horde (10.7): one flat set of slots for the whole match, drawn by the crowd
    const slots = hordeCap(this.coarse())
    this.horde = newHorde(slots, normalizeDifficulty(this.setup.difficulty), 7)
    this.hordePost = new Int16Array(slots).fill(-1)
    this.hordeUnits = Array.from({ length: slots }, (_, i) => ({
      id: HORDE_ID + i, faction: this.throneOwner, x: 0, z: 0, yaw: 0, radius: 0.45, alive: false, hp: 0, maxHp: 1, mv: { y: 0 }, hordeI: i,
    }))
    if (!this.hordeVis) this.hordeVis = new HordeVisuals(this.scene, this.crowd)
    void this.hordeVis.prepare()
    this.fort = fortressFeatures(def)
    if (!this.siegeVis) this.siegeVis = new SiegeVisuals(this.scene)
    const st = (this.assault = newAssault(this.fort, fortLines(def)))
    // 10.9: the gates and weak sections, whole again; the walls block until one breaks (fillCircles)
    for (const b of breakables(this.fort)) {
      this.world.fortress?.setBreak(b.id, 0)
      this.structures.push({
        id: this.nextId++, faction: this.throneOwner, kind: 'breach', x: b.x, z: b.z, yaw: 0, hp: b.hp, maxHp: b.hp, radius: b.hitR,
        mesh: new THREE.Group(), alive: true, cooldown: 0, starter: false, art: false, ttl: 0, flash: 0, tw: makeTower(), tgt: -1,
        aimX: b.ox, aimZ: b.oz, mark: -1, open: 0, breakId: b.id, wood: b.wood, stage: 0,
      })
    }
    // nobody runs out of troops: the war band's tickets and the lines decide it
    for (const o of ORDER) this.view.troops[o] = 9999
    this.view.tickets = ORDER.map(() => 9999)
    this.view.tickets[this.view.teams[this.element]] = st.tickets
    this.view.assault = { status: 'play', line: assaultLine(st) }
    // each zone gets a Conquest post's banner and capture ring (post-visuals.ts), in the war band's colour once taken
    this.zoneViews = st.zones
      .filter((z) => z.kind !== 'throne')
      .map((z) => ({ id: z.id, name: zoneName(z.id), x: z.x, z: z.z, radius: z.r, owner: -1, claim: -1, progress: 0, contested: false }))
    if (!this.postVis) this.postVis = new PostVisuals(this.scene)
    this.postVis.build(this.zoneViews, (t) => this.teamColor(t))
    // pips over the objective, one a line (five, or ten with the Long Road)
    const row = document.getElementById('ebk-posts')
    if (row) {
      row.hidden = false
      for (let l = 1; l <= st.lastLine; l++) {
        const m = document.createElement('i')
        m.className = 'ebk-post'
        m.title = st.lines[l].name
        row.append(m)
        this.postMarks.push(m)
      }
    }
  }

  /** The war band at the camp in its squads (warband.ts) and the garrison at its posts. */
  private seedAssault(): void {
    const w = getWarband()
    const shares = fieldShares(w, this.coarse() ? WARBAND.cap.phone : WARBAND.cap.desktop)
    w.squads.forEach((squad, k) => {
      // a squad of an element on your side marches under its own bastion; any other wears its own armour under yours
      const faction = this.foe(squad.element, this.element) ? this.element : squad.element
      this.band.push({ squad, share: shares[k], faction, order: squad.order, members: [], wait: 0, champ: null })
      for (let i = 0; i < shares[k]; i++) this.spawnBand(k, i)
    })
    const st = this.assault as AssaultState
    for (const g of garrisonSpawns(st, this.fort)) {
      const post = { id: g.id, line: g.line, x: g.x, z: g.z, members: [] as Fighter[], wait: 0, hordeWait: 0 }
      this.garrison.push(post)
      // posts further up the road sleep until the war band nears their line (10.17)
      if (postAwake(st, g.line)) this.wakePost(this.garrison.length - 1)
    }
    // at the start (still loading) the first posts' elites all stand at once
    for (const k of this.eliteDue) this.spawnGarrison(this.garrison[k])
    this.eliteDue = []
    // and the way-finding grid with the fields to the first line's zones and the breakable parts (10.9)
    for (const z of st.zones) {
      if (!zoneOpen(st, z)) continue
      this.siegeBuilt = 0
      this.siegeField(z.x, z.z)
    }
    for (const s of this.structures) {
      if (s.kind !== 'breach') continue
      this.siegeBuilt = 0
      this.siegeField(s.aimX, s.aimZ)
    }
  }

  /** One soldier of squad `k` walks out of the war band's furthest spawn (`i` places it in the squad's file). */
  private spawnBand(k: number, i: number): void {
    const b = this.band[k]
    const st = this.assault as AssaultState
    const pl = this.player()
    const sp = bandSpawn(st, this.fort, pl ?? undefined)
    const col = (k - (this.band.length - 1) / 2) * 4
    const at = resolveCircle(sp.x + col + ((i % 2) - 0.5) * 1.6, sp.z - 3 - Math.floor(i / 2) * 1.8, 0.5, this.world.colliders)
    const sq = b.squad
    // the squad's champion is a full captain (lent by look), its Taishō an officer (classes.ts)
    const champion = sq.champion && !b.champ?.alive
    const cls: ClassId = sq.taisho && !champion && !b.members.some((m) => m.alive && m.cls === 'taisho') ? 'taisho' : sq.cls
    const f = this.spawnFighter(b.faction, 'march', at.x, at.z, 0, champion ? sq.element : undefined, { skin: sq.element, cls })
    f.bendEl = sq.element
    f.homeX = sp.x
    f.homeZ = sp.z
    if (champion) b.champ = f
    b.members.push(f)
    this.bandOf.set(f, k)
  }

  /** A post wakes (10.7): its horde in ranks facing down the road, and its few elite benders. */
  private wakePost(k: number): void {
    const st = this.assault as AssaultState
    const post = this.garrison[k]
    const want = postDefenders(st, post.line)
    this.spawnHordeAt(k, want.horde)
    for (let i = post.members.filter((f) => f.alive).length; i < want.elite; i++) this.eliteDue.push(k)
  }

  /** `n` horde soldiers for post `k` (swords in the front ranks, bows behind), placed clear of walls. */
  private spawnHordeAt(k: number, n: number): number {
    const h = this.horde
    if (!h || n <= 0) return 0
    const post = this.garrison[k]
    const split = splitHorde(n)
    const sword = split.sword + split.benders
    const count = sword + split.bow
    // the attackers come up from the south (lower z): face them
    const yaw = Math.PI
    const spots = rankSpots(post.x, post.z + 3, yaw, count, 8, 1.8)
    let made = 0
    for (let j = 0; j < count; j++) {
      const p = resolveCircle(spots[j].x, spots[j].z, 0.45, this.nearCircles(spots[j].x, spots[j].z))
      const i = spawnHorde(h, j < sword ? 'sword' : 'bow', post.line, p.x, p.z, yaw)
      if (i < 0) break
      this.hordePost[i] = k
      made++
    }
    return made
  }

  /** Horde soldiers alive at post `k`. */
  private hordeAt(k: number): number {
    const h = this.horde
    if (!h) return 0
    let n = 0
    for (let i = 0; i < h.n; i++) if (h.state[i] < H_DEAD && this.hordePost[i] === k) n++
    return n
  }

  /** Is this fighter on the war band's side (you or your squads), the side the horde fights? */
  /** Element might (Tim 13 Dec): above 0 while an element move's hits land (Arts, signature moves, techniques, kit, shots). */
  private mightOn = 0

  /** The damage multiplier for a hit by `by` on `victim` (null = a horde soldier): only element hits by the player's side. */
  private mightFor(by: Fighter | null, victim: Fighter | null, always = false): number {
    if ((this.mightOn <= 0 && !always) || !by || this.foe(by.faction, this.element)) return 1
    return mightK(true, victim ? mightTarget(this.balanceKind(victim)) : 'horde')
  }

  private onBandSide(f: Fighter | null): f is Fighter {
    return !!f && !this.foe(f.faction, this.element)
  }

  /** Horde soldiers killed by `by` (10.7): your kills count like any other, and fill the Harmonist's meter. */
  private hordeFell(by: Fighter | null, n: number): void {
    if (n <= 0) return
    this.hordeKills += n
    if (by?.role === 'player') {
      this.stats.kills += n
      for (let k = 0; k < n; k++) {
        recordEvent({ type: 'kill', element: this.element })
        if (this.harmonist && !this.storm.active) this.gainStorm('kill')
      }
    } else if (by?.hero === 'harmonist') for (let k = 0; k < n; k++) this.gainStorm('kill', by)
  }

  /** A blast from `by` at (x, z): every horde soldier within `r` (Arts, slams, blasts). */
  private hordeArea(by: Fighter | null, x: number, z: number, r: number, damage: number, knock = 8): number {
    if (!this.horde || !this.onBandSide(by)) return 0
    const res = hitArea(this.horde, x, z, r, damage * this.mightFor(by, null), knock)
    this.hordeFell(by, res.kills)
    return res.hits
  }

  /** A war band bot with a horde soldier in reach turns and swings at it (10.7; connectSwing does the rest). */
  private bandHordeSwing(f: Fighter): void {
    const h = this.horde
    if (!h || f.role === 'player' || f.swing >= 0 || f.cooldown > 0 || !this.onBandSide(f)) return
    const i = nearestHorde(h, f.x, f.z, f.reach + 0.6)
    if (i < 0) return
    f.yaw = Math.atan2(h.x[i] - f.x, h.z[i] - f.z)
    this.trySwing(f, true)
  }

  /** The horde's turn each tick (10.7): it fights the war band and you; its blows land through `hurtFighter`. */
  private readonly shovePt = { x: 0, z: 0, mv: { y: 0 } }
  private stepHordeTick(dt: number): void {
    const h = this.horde
    if (!h) return
    // who the horde fights, as it sees them (objects reused)
    let n = 0
    for (const f of this.fighters) {
      if (!f.alive || !this.onBandSide(f)) continue
      const o = this.hordeFoes[n] ?? (this.hordeFoes[n] = { x: 0, z: 0, y: 0, alive: true })
      o.x = f.x
      o.z = f.z
      o.y = heightAt(f.x, f.z) + f.mv.y
      o.alive = f.mv.y < 3
      o.vx = f.mv.vx
      o.vz = f.mv.vz
      o.r = f.radius
      this.hordeFoeOf[n] = f
      n++
    }
    this.hordeFoes.length = n
    this.hordeFoeOf.length = n
    const loosed = h.arrowsLoosed
    stepHorde(h, dt, this.hordeFoes, {
      ground: heightAt,
      collide: (p, r) => {
        const q = resolveCircle(p.x, p.z, r, this.nearCircles(p.x, p.z))
        p.x = q.x
        p.z = q.z
        const run = this.openBend
        if (!run) return
        this.shovePt.x = p.x
        this.shovePt.z = p.z
        run.shove(this.shovePt, r)
        p.x = this.shovePt.x
        p.z = this.shovePt.z
      },
    })
    // a volley from the walls: their officer's "Loose!" and the whistle of arrows near the ear (at most every 5 s)
    if (h.arrowsLoosed - loosed >= 2 && this.matchTime >= this.volleyAt) {
      const ear = this.earAt()
      const i = nearestHorde(h, ear.x, ear.z, 45)
      if (i >= 0) {
        this.volleyAt = this.matchTime + 5
        const at = { x: h.x[i], y: heightAt(h.x[i], h.z[i]) + 1.6, z: h.z[i] }
        if (getSettings().battleChatter !== 'off' && this.audio.bark('loose', { kind: 'foe', seed: 900000 + i }, at)) this.voiceMade.shouts++
        this.battleEvent('volley', h.x[i], h.z[i])
        const mate = this.nearestOfSide(this.element, ear.x, ear.z, 20)
        if (mate) this.shout('volley', mate)
      }
    }
    for (let k = 0; k < h.hitCount; k++) {
      const e = h.hits[k]
      const v = this.hordeFoeOf[e.foe]
      if (!v?.alive) continue
      const strike = { damage: e.damage, burn: 0, burnDps: 0, slow: 0, knock: e.kind === 'slash' ? 5 : 1.5 }
      const parries = v.parries
      this.hurtFighter(v, null, strike, { x: e.x, z: e.z })
      // a parried sword staggers the soldier who swung it
      if (e.kind === 'slash' && v.parries !== parries && e.by >= 0) h.stagger[e.by] = 0.9
    }
    // soldiers who fell back from a lost line settle at their new post
    for (let i = 0; i < h.n; i++) {
      if (h.state[i] !== H_MARCH || h.order[h.line[i]] !== 'hold') continue
      if (Math.hypot(h.x[i] - h.postX[i], h.z[i] - h.postZ[i]) < 1.5) h.state[i] = H_HOLD
    }
    // the stand-ins the move kit and techniques see
    this.unitList.length = 0
    for (const f of this.fighters) this.unitList.push(f)
    for (let i = 0; i < h.n; i++) {
      const u = this.hordeUnits[i]
      u.alive = h.state[i] < H_DEAD
      if (!u.alive) continue
      u.faction = this.throneOwner
      u.x = h.x[i]
      u.z = h.z[i]
      u.yaw = h.yaw[i]
      u.hp = h.hp[i]
      u.maxHp = HORDE.stats[h.kind[i] === 1 ? 'bow' : 'sword'].hp
      this.unitList.push(u)
    }
  }

  /** Everyone a move can hit: the fighters, and in Fortress Siege the horde's stand-ins. */
  private unitsNow(): readonly (Fighter | HordeUnit)[] {
    return this.horde ? this.unitList : this.fighters
  }

  /** One Legion soldier of the garrison at its post: the elite benders among the horde (10.7). */
  private spawnGarrison(post: { x: number; z: number; members: Fighter[] }): void {
    const foes = ORDER.filter((o) => this.foe(o, this.element))
    const faction = foes[post.members.length % foes.length] ?? this.throneOwner
    const a = post.members.length * 2.399
    const r = 2 + Math.sqrt(post.members.length) * 1.6
    const at = resolveCircle(post.x + Math.cos(a) * r, post.z + Math.sin(a) * r, 0.5, this.world.colliders)
    const f = this.spawnFighter(faction, 'defend', at.x, at.z, Math.PI)
    this.makeLegion(f, pickLegion(Math.random()))
    f.homeX = at.x
    f.homeZ = at.z
    post.members.push(f)
  }

  /** Who stands in a zone: the war band (attackers) and the garrison (defenders); not those high in the air. */
  private zoneCount(z: ZoneState): { att: number; def: number } {
    let att = 0
    let def = 0
    const r2 = z.r * z.r
    for (const f of this.fighters) {
      if (!f.alive || f.mv.y > 3) continue
      const dx = f.x - z.x
      const dz = f.z - z.z
      if (dx * dx + dz * dz > r2) continue
      if (this.foe(f.faction, this.element)) def++
      else att++
    }
    if (this.horde) def += countNear(this.horde, z.x, z.z, z.r)
    return { att, def }
  }

  /** Fortress Siege each tick: zones, lines, the Throne, reinforcing the war band and the garrison. */
  private stepAssaultMode(dt: number): void {
    const st = this.assault as AssaultState
    const was = st.line
    this.siegeBuilt = 0
    this.stepHordeTick(dt)
    this.stepSiegeTools(dt)
    // woken posts' elites, one a tick, while their line still stands
    const due = this.eliteDue.shift()
    if (due !== undefined && this.garrison[due].line >= st.line) this.spawnGarrison(this.garrison[due])
    for (const e of stepAssault(st, dt, (z) => this.zoneCount(z))) {
      if (e.type === 'zone' && e.id !== 'armoury') {
        this.hint(`We hold ${zoneName(e.id)}.`)
        this.hintT = 2.5
        this.audio.summon()
      } else if (e.type === 'line') {
        // 10.12: the call names what fell and where to go next by what the lines hold
        const next = st.line > e.line && st.line < st.lines.length ? st.lines[st.line] : null
        this.announce(`${lineCall(st.lines[e.line], next)} +${e.bonus} tickets.`)
        this.music.stinger('wave')
      } else if (e.type === 'armoury') {
        this.announce(`The armoury is ours. +${e.bonus} tickets.`)
      }
    }
    if (!this.coreState[this.throneOwner].alive && throneBroken(st)) this.announce('The Hollow Throne is broken!')
    // 10.12: the war band thinning, the Throne cracking (each once a match)
    const tCall = ticketCall(this.aCalls, st.tickets / st.startTickets)
    if (tCall) this.announce(tCall)
    const throne = this.coreState[this.throneOwner]
    const hCall = throne.alive && throneOpen(st) ? throneCall(this.aCalls, throne.hp / this.coreMax) : null
    if (hCall) this.announce(hCall)
    // a line fell: its garrison falls back to the posts still held behind it
    if (st.line !== was) {
      const live = this.garrison.filter((g) => g.line >= st.line)
      for (const g of this.garrison) {
        if (g.line >= st.line) continue
        for (const f of g.members) {
          if (!f.alive) continue
          let best = live[0]
          for (const q of live) if (Math.hypot(q.x - f.x, q.z - f.z) < Math.hypot(best.x - f.x, best.z - f.z)) best = q
          if (!best) continue
          const a = f.id * 2.399
          f.homeX = best.x + Math.cos(a) * 6
          f.homeZ = best.z + Math.sin(a) * 6
          best.members.push(f)
        }
        g.members = []
      }
      // the horde of the lost posts runs back to the nearest post still held, and the next line wakes
      const h = this.horde
      if (h) {
        for (let k = 0; k < this.garrison.length; k++) {
          const g = this.garrison[k]
          if (g.line >= st.line) continue
          let best = -1
          for (let q = 0; q < this.garrison.length; q++) {
            const p = this.garrison[q]
            if (p.line < st.line) continue
            if (best < 0 || Math.hypot(p.x - g.x, p.z - g.z) < Math.hypot(this.garrison[best].x - g.x, this.garrison[best].z - g.z)) best = q
          }
          if (best < 0) continue
          const to = this.garrison[best]
          orderLine(h, g.line, 'fall', to.x, to.z + 6)
          for (let i = 0; i < h.n; i++) {
            if (h.state[i] >= H_DEAD || this.hordePost[i] !== k) continue
            h.line[i] = to.line
            this.hordePost[i] = best
          }
          h.order[g.line] = 'hold'
        }
        for (let k = 0; k < this.garrison.length; k++) {
          const g = this.garrison[k]
          if (g.line > was && postAwake(st, g.line) && this.hordeAt(k) === 0) this.wakePost(k)
        }
      }
    }
    // the war band: each squad keeps its share on the field while there are tickets
    for (let k = 0; k < this.band.length; k++) {
      const b = this.band[k]
      b.members = b.members.filter((f) => f.alive)
      if (b.members.length >= b.share || st.phase !== 'play') continue
      b.wait -= dt
      if (b.wait > 0) continue
      b.wait = ASSAULT.bandEvery
      this.spawnBand(k, b.members.length)
    }
    // the garrison: posts on the lines still standing fill up again, under the alive cap
    let alive = 0
    for (const g of this.garrison) {
      g.members = g.members.filter((f) => f.alive)
      alive += g.members.length
    }
    const cap = this.coarse() ? ASSAULT.garrison.cap.phone : ASSAULT.garrison.cap.desktop
    for (let k = 0; k < this.garrison.length; k++) {
      const g = this.garrison[k]
      if (!postAwake(st, g.line)) continue
      // never in the middle of a fight at the post
      if (this.nearestFighterNear(this.throneOwner, g.x, g.z, ASSAULT.garrison.quiet)) continue
      const want = postDefenders(st, g.line)
      if (alive < cap && g.members.length < want.elite) {
        g.wait -= dt
        if (g.wait <= 0) {
          g.wait = ASSAULT.garrison.every
          this.spawnGarrison(g)
          alive++
        }
      }
      const h = this.horde
      if (h && h.alive < h.n) {
        const short = want.horde - this.hordeAt(k)
        if (short <= 0) continue
        g.hordeWait -= dt
        if (g.hordeWait > 0) continue
        g.hordeWait = ASSAULT.horde.every
        this.spawnHordeAt(k, Math.min(short, ASSAULT.horde.batch))
      }
    }
    // the zones' banners and rings
    const mine = this.view.teams[this.element]
    for (const v of this.zoneViews) {
      const z = st.zones.find((q) => q.id === v.id) as ZoneState
      v.owner = z.taken ? mine : -1
      v.claim = z.progress > 0 && !z.taken ? mine : -1
      v.progress = z.taken ? 1 : z.progress
      v.contested = z.contested
    }
    this.view.tickets[mine] = st.tickets
    // the objective, and how far along the zone you stand in is
    const pl = this.player()
    let line = assaultLine(st)
    if (pl?.alive) {
      const z = st.zones.find((q) => zoneOpen(st, q) && Math.hypot(pl.x - q.x, pl.z - q.z) < q.r)
      if (z) line += z.contested ? ` · ${zoneName(z.id)} is contested` : ` · taking ${zoneName(z.id)} ${Math.round(z.progress * 100)}%`
    }
    this.view.assault = { status: st.phase, line }
  }

  /** A bot's goal in Fortress Siege: the garrison holds its post; the war band follows you, holds or pushes. */
  private assaultThink(f: Fighter, mind: BotMind, seen: Fighter | null): Focus {
    const st = this.assault as AssaultState
    const fight = (t: Fighter): Focus => {
      if (mind.target !== t) {
        mind.slotBase = slotBase(f, t)
        mind.closing = false
      }
      mind.target = t
      mind.slot = slotOffset(f.id, mind.slotBase, this.attackers.get(t.id) ?? [])
      return { kind: 'unit', id: t.id }
    }
    const a = f.id * 2.399
    if (this.foe(f.faction, this.element)) {
      // the garrison: fight what comes near the post, otherwise back to it
      if (seen && Math.hypot(seen.x - f.homeX, seen.z - f.homeZ) < ASSAULT.garrison.aggro && Math.hypot(f.x - f.homeX, f.z - f.homeZ) < ASSAULT.garrison.leash) return fight(seen)
      mind.target = null
      return { kind: 'point', x: f.homeX + Math.cos(a) * 1.2, z: f.homeZ + Math.sin(a) * 1.2 }
    }
    const k = this.bandOf.get(f)
    const b = k === undefined ? null : this.band[k]
    // only what it can get at: not a foe on the far side of a wall or palisade (10.9)
    const grid = this.siegeGridNow()
    const open = (x: number, z: number) => !grid || lineClear(grid, f.x, f.z, x, z)
    if (seen && Math.hypot(seen.x - f.x, seen.z - f.z) < 18 && open(seen.x, seen.z)) return fight(seen)
    mind.target = null
    // no fighter near: the nearest of the horde (10.7), stepping up to sword's reach
    if (this.horde) {
      const i = nearestHorde(this.horde, f.x, f.z, 16)
      if (i >= 0 && open(this.horde.x[i], this.horde.z[i])) {
        const hx = this.horde.x[i]
        const hz = this.horde.z[i]
        const d = Math.hypot(hx - f.x, hz - f.z) || 1
        const stop = Math.max(0, d - f.reach * 0.8)
        return { kind: 'point', x: f.x + ((hx - f.x) / d) * stop, z: f.z + ((hz - f.z) / d) * stop }
      }
    }
    // a goal behind a shut gate or an unbroken wall (10.9): break the nearest way in first
    const go = (x: number, z: number): Focus => this.wayIn(f, x, z) ?? { kind: 'point', x, z }
    // the ram's crew push it (10.9), only turning on a foe right at them
    if (this.ram && this.ram.crew.includes(f)) {
      if (seen && Math.hypot(seen.x - f.x, seen.z - f.z) < 5 && open(seen.x, seen.z)) return fight(seen)
      const r = this.ram.st
      const i = this.ram.crew.indexOf(f)
      const back = SIEGE_LOOK.ram.len / 2 + 0.8
      const side = (i - (this.ram.crew.length - 1) / 2) * 1.3
      const fx = Math.sin(r.yaw)
      const fz = Math.cos(r.yaw)
      return { kind: 'point', x: r.x - fx * back + fz * side, z: r.z - fz * back - fx * side }
    }
    // at the Throne: break it
    if (throneOpen(st)) {
      const t = LAYOUTS[this.throneOwner]
      if (Math.hypot(t.x - f.x, t.z - f.z) < 40 && this.coreState[this.throneOwner].alive) {
        return this.wayIn(f, t.x, t.z) ?? { kind: 'core', faction: this.throneOwner }
      }
    }
    const order = b?.order ?? 'push'
    const pl = this.player()
    if (order === 'follow' && pl?.alive) {
      // a loose ring behind you, each squad on its own side
      const side = ((k ?? 0) - 1.5) * 2.2
      const back = 3 + ((f.id % 3) * 1.4)
      const fx = Math.sin(this.camYaw)
      const fz = Math.cos(this.camYaw)
      return go(pl.x - fx * back - fz * side, pl.z - fz * back + fx * side)
    }
    // hold: guard the war band's furthest spawn, a little up the valley from it (orders come in 10.10)
    if (order === 'hold') {
      const sp = bandSpawn(st, this.fort)
      const ahead = sp.id === 'camp' ? 14 : 8
      return go(sp.x + (((k ?? 0) % 2) - 0.5) * 6 + Math.cos(a) * 2.5, sp.z + ahead + Math.sin(a) * 2.5)
    }
    const g = assaultGoal(st, f)
    const r = g.r * Math.sqrt(hash01(f.id, 7))
    return go(g.x + Math.cos(a) * r, g.z + Math.sin(a) * r)
  }

  /** Last Stand: the waves, the breaks, downed heroes, and the match's status for modes.ts. */
  private stepStandMode(dt: number): void {
    const st = this.stand as StandState
    let foes = 0
    let heroes = 0
    for (const f of this.fighters) {
      if (!f.alive) continue
      if (this.foe(f.faction, this.element)) foes++
      else if (!(this.standSub && f.role === 'player')) heroes++
    }
    const t = stepStand(st, dt, foes, normalizeDifficulty(this.setup.difficulty))
    if (t.started) {
      // the announcer (9.7): the wave's number big, a line under it and the gong
      const call = waveCall(t.started, STAND.waves.length, hasWarlord(t.started), st.endless)
      this.battleEvent('horn')
      this.standBanner = call.title
      this.standBannerT = 2.4
      this.announce(call.line)
    }
    if (t.cleared) this.standBreak(t.cleared)
    // an entrance with a crowd of the horde inside it is called overrun (once in a while)
    this.callCheckT -= dt
    if (this.arena && st.phase === 'wave' && this.callCheckT <= 0) {
      this.callCheckT = 1
      const gates = arenaGates(this.arena)
      const near = gates.map(() => 0)
      const r = CALLS.overrun.range
      for (const f of this.fighters) {
        if (!f.alive || !this.foe(f.faction, this.element)) continue
        for (let i = 0; i < gates.length; i++) if (Math.hypot(f.x - gates[i].x, f.z - gates[i].z) < r) near[i]++
      }
      const i = overrunCall(this.calls, this.matchTime, near)
      if (i >= 0) this.announce(overrunText(gateName(gates[i].ox, gates[i].oz)))
    }
    this.stepDowned(dt)
    this.stepHealRing(dt)
    this.view.stand = { status: standStatus(st, this.coreState[this.element].alive, heroes), line: standLine(st, foes) }
  }

  /** Between waves: everyone gets up, wounds close, broken gates on your side mend a little. */
  private standBreak(wave: number): void {
    for (const f of this.fighters) {
      if (this.foe(f.faction, this.element)) continue
      if (!f.alive) this.reviveHero(f, 1)
      else f.hp = f.maxHp
    }
    this.reviveP.clear()
    for (const s of this.structures) {
      if (s.kind !== 'gate' || this.foe(s.faction, this.element)) continue
      s.hp = Math.min(s.maxHp, s.hp + s.maxHp * STAND.gateMend)
      if (!s.alive && s.hp > 0) {
        s.alive = true
        s.mesh.visible = true
      }
    }
    if (this.stand && wave < wavesToWin(this.stand)) {
      this.hint(`Wave ${wave} held. Breathe: the next one comes in ${STAND.break} s.`)
      this.hintT = 4
      this.music.stinger('wave')
    }
  }

  /** Downed heroes: a teammate standing beside one for STAND.revive seconds brings them back. */
  private stepDowned(dt: number): void {
    for (const f of this.fighters) {
      if (f.alive || this.foe(f.faction, this.element)) continue
      if (bledOut(f.deadT)) {
        this.reviveP.delete(f)
        continue
      }
      let helper: Fighter | null = null
      for (const o of this.fighters) {
        if (!o.alive || o === f || this.foe(o.faction, this.element)) continue
        if (Math.hypot(o.x - f.x, o.z - f.z) > STAND.reviveRange) continue
        helper = o
        if (o.role === 'player') break
      }
      const p = reviveStep(this.reviveP.get(f) ?? 0, !!helper, dt * reviveRate(helper ? this.heroOf(helper) : null, STAND.revive))
      this.reviveP.set(f, p)
      if (f.role === 'player') {
        const h = helper ? this.heroOf(helper) : null
        if (helper && p > 0) this.hint(`${h ? HEROES[h].name : ELEMENTS[helper.faction].name} is bringing you back…`)
        else this.hint(`Hold on, help is coming · ${Math.max(0, Math.ceil(STAND.bleed - f.deadT))} s`)
        this.hintT = 0.5
      }
      if (!revived(p)) continue
      this.reviveP.delete(f)
      this.reviveHero(f, STAND.reviveHp)
      if (helper && helper.role !== 'player' && helper.hero === 'harmonist') this.gainStorm('revive', helper)
      if (helper?.role === 'player') {
        this.standRevives += 1
        if (this.harmonist && !this.storm.active) this.gainStorm('revive')
        this.hint('Teammate back on their feet.')
        this.hintT = 2
      } else if (f.role === 'player') {
        this.hint('Back on your feet!')
        this.hintT = 2
      }
    }
  }

  /** What the ally heroes see (9.3): the Heartstone, your side's gates, the foes and the team; once a tick. */
  private heroWorldNow(): PostWorld {
    if (this.heroWorld && this.heroWorldAt === this.matchTime) return this.heroWorld
    const home = LAYOUTS[this.element]
    // in the arena the heroes' gates are points a short way from the Heartstone towards each entrance
    const gates = this.arena ? arenaGates(this.arena).map((g) => ({ x: g.ox * ARENA.heroHold, z: g.oz * ARENA.heroHold, ox: g.ox, oz: g.oz, alive: true })) : []
    for (const s of this.structures) {
      if (this.arena) break
      if (s.kind !== 'gate' || this.foe(s.faction, this.element)) continue
      const c = LAYOUTS[s.faction]
      const d = Math.hypot(s.x - c.x, s.z - c.z) || 1
      gates.push({ x: s.x, z: s.z, ox: (s.x - c.x) / d, oz: (s.z - c.z) / d, alive: s.alive })
    }
    // the Heartstone's own gate first, so it is held when the field is quiet
    gates.sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z))
    const foes: { x: number; z: number }[] = []
    const mates: MateView[] = []
    for (const f of this.fighters) {
      if (this.foe(f.faction, this.element)) {
        if (f.alive) foes.push({ x: f.x, z: f.z })
        continue
      }
      if (this.standSub && f.role === 'player') continue
      mates.push({ x: f.x, z: f.z, alive: f.alive, hp: f.hp, maxHp: f.maxHp, player: this.standSub ? f === this.standSub : f.role === 'player', saveable: !f.alive && !bledOut(f.deadT) })
    }
    this.heroWorld = { heartstone: { x: home.x, z: home.z }, gates, foes, mates }
    this.heroWorldAt = this.matchTime
    return this.heroWorld
  }

  /** Which hero a fighter on the player's side is. */
  private heroOf(f: Fighter): HeroId | null {
    if (f.role === 'player') return this.standSub ? null : this.playerHero
    return f.hero ?? null
  }

  /** The Water hero's healing ring (9.3): every 20 s, 2 s of healing for teammates around her. */
  private stepHealRing(dt: number): void {
    let healer: Fighter | null = null
    for (const f of this.fighters) if (f.alive && this.heroOf(f) === 'water') healer = f
    if (!healer) return
    const r = stepRing(this.ringT, dt)
    this.ringT = r.t
    if (r.started) {
      this.spawnPulse(healer.x, healer.z, 'water', HERO.ring.radius, 0.6)
      const g = heightAt(healer.x, healer.z)
      this.water.splash(healer.x, g + 0.3, healer.z, 1.2, g, this.perf.tier === 'low')
    }
    if (!r.healing) return
    for (const f of this.fighters) {
      if (!f.alive || this.foe(f.faction, this.element)) continue
      const heal = ringHeal(f.maxHp, Math.hypot(f.x - healer.x, f.z - healer.z), dt)
      if (heal > 0) f.hp = Math.min(f.maxHp, f.hp + heal)
    }
  }

  /** A ring on the ground round each downed teammate that fills while someone revives them (9.3). */
  private updateReviveRings(time: number): void {
    let n = 0
    if (this.stand) {
      for (const f of this.fighters) {
        if (f.alive || this.foe(f.faction, this.element) || bledOut(f.deadT)) continue
        let ring = this.reviveRings[n]
        if (!ring) {
          const geo = new THREE.RingGeometry(0.9, 1.15, 48, 1)
          geo.rotateX(-Math.PI / 2)
          const back = new THREE.Mesh(
            new THREE.RingGeometry(0.9, 1.15, 48, 1).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0x401010, transparent: true, opacity: 0.45, depthWrite: false }),
          )
          ring = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffe080, transparent: true, opacity: 0.9, depthWrite: false }))
          ring.add(back)
          back.position.y = -0.005
          ring.renderOrder = 2
          this.scene.add(ring)
          this.reviveRings.push(ring)
        }
        const p = Math.max(0, Math.min(1, (this.reviveP.get(f) ?? 0) / STAND.revive))
        ring.geometry.setDrawRange(0, Math.round(48 * p) * 6)
        ring.position.set(f.x, surfaceAt(f.x, f.z) + 0.06, f.z)
        const back = ring.children[0] as THREE.Mesh
        ;(back.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.35 * downedPulse(time)
        ring.visible = true
        n++
      }
    }
    for (let i = n; i < this.reviveRings.length; i++) this.reviveRings[i].visible = false
  }

  /** The nearest downed teammate a hero bot can still save, within `range` m. */
  private downedNear(f: Fighter, range: number): Fighter | null {
    let best: Fighter | null = null
    let bd = range
    for (const o of this.fighters) {
      if (o.alive || this.foe(o.faction, f.faction) || bledOut(o.deadT)) continue
      const d = Math.hypot(o.x - f.x, o.z - f.z)
      if (d < bd) {
        bd = d
        best = o
      }
    }
    return best
  }

  /** A downed hero gets up where they lie with `share` of their health. */
  private reviveHero(f: Fighter, share: number): void {
    f.hp = f.maxHp * share
    f.alive = true
    f.deadT = 0
    f.guard = 1.8
    f.burnT = 0
    f.slowT = 0
    f.soakT = 0
    f.frostT = 0
    clearMarks(f.marks)
    f.kx = 0
    f.kz = 0
    f.swing = -1
    f.stunT = 0
    f.downT = -1
    resetMove(f.mv)
    f.flipT = -1
    resetGuard(f.grd)
    resetCombo(f.combo)
    if (f.role === 'player') {
      f.strike = makeStrikeButton()
      f.bendCd = 0
      f.slam = null
      this.audio.drawSword()
    }
  }

  /** The fighter grid (8.3): living fighters by 10 m cell, refilled once a tick (they move < 1 m a tick). */
  private fillFighterGrid(): void {
    for (const list of this.fgrid.values()) list.length = 0
    for (const f of this.fighters) {
      if (!f.alive || (this.standSub && f.role === 'player')) continue // the parked player in a balance run (standIn) is out of the fight
      const k = cellKey(f.x, f.z)
      let list = this.fgrid.get(k)
      if (!list) this.fgrid.set(k, (list = []))
      list.push(f)
    }
  }

  private updateFighters(dt: number): void {
    this.bendField = this.openBend?.field ?? null
    this.fillFighterGrid()
    // Step 54.3: where the fallen lie (soldiers step round them); at most BODY_MAX
    let nb = 0
    for (const f of this.fighters) {
      if (f.alive || nb >= BODY_MAX) continue
      this.bodyPts[nb * 2] = f.x
      this.bodyPts[nb * 2 + 1] = f.z
      nb++
    }
    this.bodyN = nb
    for (const f of this.fighters) {
      if (!f.alive) {
        if (f.deadT === 0 && f.role === 'player') this.openBend?.reset(false)
        f.deadT += dt
        // Killed in the air: the body still falls to the ground (a flight ends at once).
        if (f.mv.flying) stopFlight(f.mv)
        if (!f.mv.grounded) stepMove(f.mv, this.idleIntent, dt)
        if (f.role === 'player' && this.phase === 'play') this.maybeRespawn(f)
        continue
      }
      f.burnT = Math.max(0, f.burnT - dt)
      if (f.heatT >= 0) f.heatT = f.heatT + dt > FIRE.heat.time ? -1 : f.heatT + dt
      f.slowT = Math.max(0, f.slowT - dt)
      f.soakT = Math.max(0, f.soakT - dt)
      fadeMarks(f.marks, dt)
      f.gustT = Math.max(0, f.gustT - dt)
      f.sinceDown += dt
      f.sinceStagger += dt
      f.hitT += dt
      if (f.downT >= 0) {
        f.downT += dt
        if (f.downT >= downTime()) f.downT = -1
      }
      f.frostT = Math.max(0, f.frostT - dt)
      f.dustT = Math.max(0, f.dustT - dt) // combat-depth 18
      f.guard = Math.max(0, f.guard - dt)
      f.hurt = Math.max(0, f.hurt - dt)
      f.commandT = Math.max(0, f.commandT - dt)
      f.stunT = Math.max(0, f.stunT - dt)
      f.wallCd = Math.max(0, f.wallCd - dt)
      f.flyT = f.mv.flying ? (f.flyT < 0 ? 0 : f.flyT + dt) : -1
      if (f.mv.flightSpent) f.tumbleT = 0
      else if (f.tumbleT >= 0) {
        f.tumbleT += dt
        if (f.tumbleT >= FLIGHT_FEEL.tumble || f.mv.grounded) f.tumbleT = -1
      }
      // combat-depth 9: nothing stuns a broken fighter past the end of the break (no stun-locks)
      if (this.fight.bal.size > 0 && f.stunT > 0 && this.fight.isBroken(f.id)) f.stunT = Math.min(f.stunT, this.fight.brokenLeft(f.id))
      // combat-depth 39: the stun-lock cap: never held more than 2.8 s in a row
      let cap = this.stunCaps.get(f.id)
      if (!cap) this.stunCaps.set(f.id, (cap = makeStunCap()))
      const still = this.matchTime < this.stillUntil && this.foe(f.faction, this.element)
      if (still) f.stunT = Math.max(f.stunT, 0.2)
      else if (stepStunCap(cap, f.stunT > 0, dt)) f.stunT = 0
      f.bendCd = Math.max(0, f.bendCd - dt)
      f.techCd = Math.max(0, f.techCd - dt)
      f.kitCd = Math.max(0, f.kitCd - dt)
      if (f.cooldown > 0) f.cooldown -= dt
      if (f.burnT > 0) {
        f.burnAcc += dt
        if (f.burnAcc >= 0.25) {
          f.hp -= f.burnDps * f.burnAcc
          f.burnAcc = 0
          if (f.hp <= 0) this.fell(f, null)
        }
      }
      if (!f.alive) continue
      this.applyHazard(f, dt)
      if (!f.alive) continue
      // 10.9: up a ladder or ramp, carried by an updraft, over an ice bridge: the way moves you
      if (this.assault && this.stepClimb(f, dt)) continue

      let speed = f.speed * this.kit.speedK(f.id)
      if (this.awaken.size > 0 && this.awakened(f)) speed *= AWAKEN_FX.speed // Tim 14 Dec
      if (f.slowT > 0) speed *= 0.58
      // 10.9: wading through the moat
      if (this.assault && f.mv.y < 0.3 && inMoatWater(this.fort, f.x, f.z)) speed *= TOOLS.wade
      if (f.role === 'player') {
        if (comboActive(f.combo)) speed *= COMBOS[f.bendEl][f.combo.step].move
      } else if (f.swing >= 0) speed *= 0.42
      const stunned = f.stunT > 0
      if (stunned) speed = 0

      // combat-depth 2: a lab dummy (test hook / Dojo) runs its scripted behaviour instead of the bot brain
      if (this.labDummy && f.id === this.labDummy.id && this.labDummy.behaviour !== 'bot') {
        this.stepLabDummy(f, dt, stunned)
        continue
      }
      if (this.storm.active && f === this.stormOwner) {
        // Harmony Storm (9.6): he floats and flies; nothing stuns or floors him (the player, or Kanade 9.7)
        this.stormMove(f, dt)
        continue
      }
      if (this.pairBend) {
        this.bendMove(f, dt)
        continue
      }
      if (f.role === 'player' && this.openBend) {
        this.openMove(f, dt, (this.kit.speedK(f.id) * (this.awaken.size > 0 && this.awakened(f) ? AWAKEN_FX.speed : 1) * (f.slowT > 0 ? 0.7 : 1)) * (this.assault && f.mv.y < 0.3 && inMoatWater(this.fort, f.x, f.z) ? TOOLS.wade : 1))
        continue
      }
      if (f.role === 'player') {
        // Block: not while rolling, swinging or staggered. Holding it slows you down.
        const wantBlock = this.input.block && !isDodging(f.mv) && f.swing < 0 && !stunned
        stepGuard(f.grd, wantBlock, dt, parryExtra(f.bendEl)) // combat-depth 6: Water's window is longer
        this.rootStep(f, dt) // combat-depth 15
        if (f.grd.holding) speed *= GUARD.blockMoveSlow
        // Charging is a rooted horse stance: you can only shuffle.
        if (f.strike.charging) speed *= f.mv.grounded ? 0.2 : 0.6
        if (this.heavies.get(f.id)?.phase === 'charge') speed *= HEAVY.chargeMove // combat-depth 11
        let forward = this.input.forward
        let strafe = this.input.strafe
        const mag = Math.hypot(forward, strafe)
        if (this.input.sprint && mag > 0.2) speed *= MOVE_FEEL.sprint
        // Step 36.1: a sprint's first push throws up a puff at the feet
        const sprinting = this.input.sprint && mag > 0.2 && f.mv.grounded && !stunned
        if (sprinting && !this.sprintWas) this.footKick('start', f, 0.8, f.x, f.z, -f.mv.vx, -f.mv.vz)
        this.sprintWas = sprinting
        const fx = Math.sin(this.camYaw)
        const fz = Math.cos(this.camYaw)
        // Screen-right for this camera is (-cos yaw, sin yaw) (see CLAUDE.md); it used to be the
        // other way round, which made strafing mirrored.
        const rx = -Math.cos(this.camYaw)
        const rz = Math.sin(this.camYaw)
        const it = this.moveIntent
        it.wantX = (fx * forward + rx * strafe) * speed
        it.wantZ = (fz * forward + rz * strafe) * speed
        // Step 38: in the fight stance (not sprinting) circle the target at the held distance, a bit slower
        const lock = this.stance.on && !sprinting && !f.mv.flying ? this.lockTarget() : null
        this.strafeLock = lock
        if (lock && mag > 0.2) {
          const o = orbitWant(f.x, f.z, lock.x, lock.z, it.wantX * STRAFE.speed, it.wantZ * STRAFE.speed, this.orbitHold, dt)
          it.wantX = o.x
          it.wantZ = o.z
          this.orbitHold = o.hold
        } else this.orbitHold = -1
        this.slopeSpeed(f, it)
        it.jump = this.edge.jump && !stunned
        this.aimFlip(it, forward, strafe, dt)
        // combat-depth 8: Shed Step: a dodge press in hit-stun leaves a husk and blinks behind the attacker
        if (this.edge.dodge && this.tryShed(f)) this.edge.dodge = false
        // combat-depth 5: a broken player can roll out of the break after 0.5 s (safety roll, short i-frames)
        if (this.edge.dodge && stunned && this.fight.safetyRoll(f.id)) {
          f.stunT = 0
          f.guard = Math.max(f.guard, BALANCE.safetyIframes)
        }
        it.dodge = this.edge.dodge && f.stunT <= 0
        // Tim 14 Dec: a dodge from a sprint is the Element Charge (the slide is gone); cooling down, a plain dodge
        f.chargeCd = Math.max(0, f.chargeCd - dt)
        it.slide = sprinting && f.chargeCd <= 0
        it.charge = it.slide
        {
          const v = Math.hypot(f.mv.vx, f.mv.vz)
          it.slope = v > 0.5 ? (heightAt(f.x + (f.mv.vx / v) * 0.8, f.z + (f.mv.vz / v) * 0.8) - heightAt(f.x, f.z)) / 0.8 : 0
        }
        // Simple phone controls: a dodge swiped left / right on Jump goes to that side of the screen.
        if (it.dodge && this.edge.dodgeSide !== 0) {
          it.wantX = rx * this.edge.dodgeSide * Math.max(speed, 1)
          it.wantZ = rz * this.edge.dodgeSide * Math.max(speed, 1)
        } else if (it.dodge && lock && !sprinting) {
          // Step 49: in the fight stance a dodge goes by the stick relative to the target (left, right, back, in)
          const d = stanceDodgeDir(f.x, f.z, lock.x, lock.z, forward, strafe)
          if (d) {
            it.wantX = d[0] * Math.max(speed, 1)
            it.wantZ = d[1] * Math.max(speed, 1)
          }
        }
        it.dodgeHeld = this.input.dodgeHeld
        // Hold Jump in the air to bend-fly (each element its own way, move.ts FLIGHT).
        it.jumpHeld = this.input.jumpHeld && !stunned
        it.flight = FLIGHT[f.faction]
        if (stunned) stopFlight(f.mv)
        it.faceX = Math.sin(f.yaw)
        it.faceZ = Math.cos(f.yaw)
        // The bending dash (8.1) goes the way the camera looks, or straight back with the stick
        // (or S) pulled back; either way the body keeps facing forward.
        it.dash = this.edge.dash && !stunned && !f.grd.holding
        it.dashBack = this.input.forward < -0.35
        if (it.dash) {
          it.faceX = Math.sin(this.camYaw)
          it.faceZ = Math.cos(this.camYaw)
        }
        // Edges are one press each; the sim can tick more than once per frame.
        this.edge.jump = false
        this.edge.dodge = false
        this.edge.dodgeSide = 0
        this.edge.dash = false
        // Step 42: running into a low wall vaults it (the vault carries you; nothing else moves you meanwhile)
        if (!this.stepVault(f, dt)) {
          this.stepPlayerMove(f, dt)
          this.tellWish(f, it, sprinting)
          const [sx, sz] = this.stepInVel(f, dt)
          this.wallHit(f, this.nearCircles(f.x, f.z))
          const slid = slideVelocity(f.x, f.z, f.mv.vx + f.kx + sx, f.mv.vz + f.kz + sz, f.radius, this.nearCircles(f.x, f.z))
          f.x += slid.vx * dt
          f.z += slid.vz * dt
          if (mag > 0.5 && !stunned && !comboActive(f.combo) && !f.strike.charging) this.tryVault(f)
          this.slideSpray(f, dt)
        }
        f.moving = mag
        f.lean = -strafe // lean into the sideways step (screen-right is the figure's -x)
        // Face where you are going, like a person running; face where the camera looks only while
        // fighting (sword, charge, block, just after a bend) so attacks still go where you aim.
        f.castFaceT = Math.max(0, f.castFaceT - dt)
        const fighting = comboActive(f.combo) || f.strike.charging || f.grd.holding || f.castFaceT > 0 || stunned || isDashing(f.mv)
        const sp = Math.hypot(f.mv.vx, f.mv.vz)
        const lockOn = this.strafeLock && !isDashing(f.mv) && !(isDodging(f.mv) && f.mv.dodgeRoll) && !stunned ? this.strafeLock : null
        if (lockOn) f.yaw = turnToward(f.yaw, Math.atan2(lockOn.x - f.x, lockOn.z - f.z), dt, 14, 12)
        else if (fighting) f.yaw = turnToward(f.yaw, this.camYaw, dt, 16, 14)
        // (a sidestep keeps the facing: it is a step aside, not a turn)
        else if (sp > 0.5 && !(isDodging(f.mv) && !f.mv.dodgeRoll && !f.mv.dodgeAir)) f.yaw = turnToward(f.yaw, runYaw(f, this.moveIntent), dt, f.mv.flying ? 5 : 11, f.mv.grounded ? 11 : 7)
        f.bob += dt * (3 + mag * 9)
        if (this.regenWait > 0) this.regenWait -= dt
        else if (f.hp < f.maxHp) f.hp = Math.min(f.maxHp, f.hp + STAT.regenPerSec * (stage2.edge?.heal ?? 1) * dt)
        const canAttack = !isDodging(f.mv) && !isDashing(f.mv) && !isSliding(f.mv) && !f.grd.holding && !stunned && !this.sOff // combat-depth 34: no attacks in a standoff
        if (this.depth) this.challengeInput(f, mag, dt) // combat-depth 34
        // Strike: a tap is a sword hit (buffered briefly so an early tap still chains); holding charges
        // a bend, and letting go throws it (direction held picks the move).
        if (!canAttack) cancelCharge(f.strike)
        stepStrikeButton(f.strike, this.input.attack && canAttack, f.bendCd <= 0, dt)
        // the ground pound (8.9): double jump, then Punch
        if (f.strike.tapped && !this.pounding && !stunned && !f.mv.flying && canPound(f.mv.grounded, f.mv.airJumpsUsed > 0, f.mv.y)) this.startPound(f)
        if (this.pounding) {
          cancelCharge(f.strike)
          f.strike.tapped = false
          this.tapBuf = 0
        }
        if (f.strike.tapped) this.tapBuf = 0.3
        this.tapBuf = Math.max(0, this.tapBuf - dt)
        // combat-depth 11: the heavy button (D3): a neutral heavy (held: charges), or after 1-3 lights an ender
        const heavyEdge = this.input.heavy && !this.heavyWas
        if (heavyEdge) this.heavyPressAt = this.matchTime // combat-depth 21
        this.heavyWas = this.input.heavy
        // combat-depth 12: the press is buffered briefly, so a heavy pressed during a block recoil still comes out
        this.heavyBuf = heavyEdge ? 0.25 : Math.max(0, this.heavyBuf - dt)
        const heavyGo = this.heavyBuf > 0 && canAttack && !this.pounding
        if (heavyGo) this.heavyBuf = 0
        this.stepPlayerHeavy(f, heavyGo && this.depth, dt)
        if (this.depth) this.stepPlayerSurge(f, canAttack && !this.pounding, dt) // combat-depth 23
        // combat-depth 13: a Rising ender's recovery can be cut short by a light, to chase the launched foe
        const hvNow = this.heavyOf(f)
        if ((this.tapBuf > 0 || this.input.jumpEdge) && (hvNow.kind === 'rising' || hvNow.kind === 'surge') && hvNow.phase === 'recover') cancelHeavy(hvNow) // combat-depth 24: and the Surge Strike (wall splat juggle) // (and a jump, for the Drop: 14)
        const hvBusy = heavyBusy(hvNow) || this.drop !== null
        if (hvBusy) this.tapBuf = 0
        this.stepPlayerCombo(f, this.tapBuf > 0 && !f.strike.charging && !hvBusy, dt)
        if (f.combo.started === 0) this.lightStartT = this.matchTime
        if (f.combo.started >= 0 && this.labOn) this.labLog('light', f, null, { note: String(f.combo.started + 1) })
        this.stepLock(f, dt)
        if (f.combo.started >= 0 || f.combo.queued) this.tapBuf = 0
        if (f.strike.released) this.castBend(f, pickDir(this.input.forward, f.mv.grounded), f.strike.power)
      } else {
        if (f.command && f.commandT > 0 && !this.focusPoint(f.command)) f.commandT = 0
        const focus = this.pickFocus(f)
        const point = this.focusPoint(focus)
        let dest = point ? this.approachPoint(f, focus, point) : { x: f.homeX, z: f.homeZ }
        const dx = dest.x - f.x
        const dz = dest.z - f.z
        const dist = Math.hypot(dx, dz) || 0.0001
        const inSquad = focus.kind === 'core' || focus.kind === 'point' ? this.squadMove(f) : null
        if (inSquad) {
          dest = inSquad
          speed *= inSquad.pace
        } else if ((focus.kind === 'core' || focus.kind === 'point') && dist > 6) {
          dest = {
            x: dest.x + (-dz / dist) * f.lane * 1.7,
            z: dest.z + (dx / dist) * f.lane * 1.7,
          }
        }
        const extra = focus.kind === 'core' ? 1.55 : focus.kind === 'struct' ? 1.05 + this.breachPad(focus.id) : 0.45
        if (point && Math.hypot(point.x - f.x, point.z - f.z) < f.reach + extra) speed = 0
        // Step 54: slow coming onto a spot (not a foe), and stepping round the fallen
        if (focus.kind !== 'unit' && !inSquad) speed *= arriveK(dist)
        if (this.bodyN > 0 && speed > 0) {
          let bd = Infinity
          for (let i = 0; i < this.bodyN; i++) {
            const ex = this.bodyPts[i * 2] - f.x
            const ez = this.bodyPts[i * 2 + 1] - f.z
            if (Math.abs(ex) < 1 && Math.abs(ez) < 1) bd = Math.min(bd, Math.hypot(ex, ez))
          }
          speed *= bodyK(bd)
        }
        const act = this.botAct(f)
        const pace = this.paceOf(f)
        if (pace && pace.tell >= 0) speed *= 0.2 // it stands and draws the element up, in plain sight
        // Guard: hold block from the planned press until the planned release (not while swinging or rolling).
        // combat-depth 9: a bot whose Balance is nearly full stops attacking and blocks to recover it
        const wantBlock = ((this.matchTime >= act.pressAt && this.matchTime < act.releaseAt) || (this.fight.bal.size > 0 && backsOff(this.botCombat(f), this.fight.balanceShare(f.id)))) && f.swing < 0 && !stunned && !isDodging(f.mv)
        stepGuard(f.grd, wantBlock, dt, parryExtra(f.bendEl)) // combat-depth 6: Water's window is longer
        this.rootStep(f, dt) // combat-depth 15
        if (f.grd.holding) speed *= GUARD.blockMoveSlow
        // through a city's gate, never into its wall (MASTER_PLAN 8.2)
        let way = this.arena
          ? arenaWay(this.arena, f.x, f.z, dest.x, dest.z, f.detourT > 0 || (f.stuckT > 1.5 && dist > 8 && this.foe(f.faction, this.element)))
          : this.assault
            ? this.siegeWay(f, dest)
            : routeTo(f.x, f.z, dest.x, dest.z, this.citySpots)
        // look plan Step 95: round the caldera lake or along a causeway, never into open water (not in flight)
        const lakeTo = BOWL.lake && !f.mv.flying ? lakeWay(BOWL.lake, BASE_POS, f.x, f.z, way.x, way.z) : null
        if (lakeTo) way = lakeTo
        // one collider lookup for steering and sliding: the bot does not move in between (shared list, nothing else reads it here)
        const nearWalls = this.nearCircles(f.x, f.z)
        const vel = desiredVelocity(f.x, f.z, way.x, way.z, speed, f.radius, nearWalls)
        // Bots move with the same movement rules as the player (move.ts): acceleration, rolls, jumps, flight.
        const it = this.botIntent
        it.wantX = vel.vx
        it.wantZ = vel.vz
        // Step 53: run lines wander a little; near a foe, circle it (better bots more often); Shogun slides in
        const lvl = this.levelOf(f)
        const foeNear = focus.kind === 'unit' && point && !stunned && f.swing < 0 && !f.grd.holding
        const pd = point ? Math.hypot(point.x - f.x, point.z - f.z) : Infinity
        f.strafePickT -= dt
        if (f.strafePickT <= 0) {
          f.strafePickT = BOT_MOVE.every * (0.7 + 0.6 * Math.random())
          f.strafeSide = strafePick(lvl, Math.random(), Math.random())
          f.slideRoll = Math.random()
        }
        const beat = this.trialBeat && f === this.duelFoe ? this.trialBeat : null
        if (beat && point) {
          const busy = f.swing >= 0 || heavyBusy(this.heavyOf(f))
          const phase = beat.phase
          stepBeat(beat, { dt, dist: pd, reach: f.reach, skill: this.skillName(f), swung: busy && !this.trialBusy, blocked: this.trialBlocked, whiffed: this.trialWhiff }, Math.random)
          if (beat.phase === 'enter' && phase !== 'enter') {
            this.trialStats.enters++
            if (this.trialWhiff) this.trialStats.punishes++
          }
          this.trialBusy = busy
          this.trialBlocked = false
          this.trialWhiff = false
        }
        const want = beat && point && !stunned ? beatWant(beat, pd, (f.x - point.x) / (pd || 1), (f.z - point.z) / (pd || 1), f.speed) : null
        if (want) {
          it.wantX = want.x
          it.wantZ = want.z
        } else if (beat || (foeNear && act.punishUntil > this.matchTime)) {
          // stepping in: straight at the foe (the usual chase)
        } else if (foeNear && point && this.keepsAway(f, act, pd)) {
          // between two chains it stands off as its element does (fight-style.ts), and circles there
          const ux = (f.x - point.x) / (pd || 1)
          const uz = (f.z - point.z) / (pd || 1)
          const st = STYLE[f.bendEl]
          const back = Math.max(-1, Math.min(1, keepAway(st, f.reach, f.cooldown, act.apart) - pd)) * f.speed * 0.7
          const round = (f.strafeSide || (f.id % 2 ? 1 : -1)) * f.speed * BOT_MOVE.pace * st.pace
          it.wantX = ux * back - uz * round
          it.wantZ = uz * back + ux * round
        } else if (foeNear && point && f.strafeSide !== 0 && pd < f.reach + BOT_MOVE.band + 0.5) {
          // the tangent round the foe, holding the distance (the player's circle-strafe, lockon.ts)
          const ux = (f.x - point.x) / (pd || 1)
          const uz = (f.z - point.z) / (pd || 1)
          const sp = f.speed * BOT_MOVE.pace
          const o = orbitWant(f.x, f.z, point.x, point.z, -uz * f.strafeSide * sp, ux * f.strafeSide * sp, Math.max(pd, f.reach * 0.9), dt)
          it.wantX = o.x
          it.wantZ = o.z
        } else if (speed > 0 && dist > BOT_MOVE.wanderFrom) {
          const a = wanderAngle(this.matchTime, f.id, dist)
          const c = Math.cos(a)
          const sn = Math.sin(a)
          it.wantX = vel.vx * c + vel.vz * sn
          it.wantZ = -vel.vx * sn + vel.vz * c
        }
        this.slopeSpeed(f, it)
        it.jump = false
        it.dodge = false
        it.slide = false
        it.charge = false
        // Tim 14 Dec: bots charge through too (the Element Charge replaced the Shogun's slide in)
        f.chargeCd = Math.max(0, f.chargeCd - dt)
        if (foeNear && f.figure.anim && (!beat || beat.phase === 'enter') && (!pace || mayAttack(pace, 'charge')) && botCharges(pd, f.chargeCd, f.slideRoll)) {
          it.slide = true
          it.charge = true
          it.dodge = true
          f.slideRoll = 1
        }
        it.jumpHeld = false
        it.flight = f.figure.anim && !beat ? FLIGHT[f.faction] : null // no flying in the Trial
        it.faceX = Math.sin(f.yaw)
        it.faceZ = Math.cos(f.yaw)
        if (stunned || (beat && f.mv.flying)) stopFlight(f.mv)
        if (!stunned) {
          this.botMoves(f, act, it, point ?? dest, dt)
          this.botReads(f, act, it)
        }
        stepMove(f.mv, it, dt)
        this.tellWish(f, it, false)
        this.classDodge(f)
        if (f.mv.slid && f.mv.charging) this.startCharge(f)
        if (f.mv.flightStarted || f.mv.flying) this.botFlightFx(f, dt)
        let vx = f.mv.vx
        let vz = f.mv.vz
        if (f.stuckT > 0.5 && f.role !== 'defend') {
          const side = Math.sin(this.matchTime * 2.2 + f.id) > 0 ? 1 : -1
          vx += -vel.vz * side * 0.85
          vz += vel.vx * side * 0.85
        }
        const [sx, sz] = this.stepInVel(f, dt)
        this.wallHit(f, nearWalls)
        const slid = slideVelocity(f.x, f.z, vx + f.kx + sx, vz + f.kz + sz, f.radius, nearWalls)
        f.x += slid.vx * dt
        f.z += slid.vz * dt
        const aim = point ?? dest
        // Look where you run until the target is close, then square up to it.
        const bsp = Math.hypot(vx, vz)
        const near = point ? Math.hypot(point.x - f.x, point.z - f.z) < f.reach + 3 : false
        const face = f.grd.holding && act.faceUntil > this.matchTime ? Math.atan2(act.faceX, act.faceZ) : !near && bsp > 0.8 ? (f.mv.grounded ? runFacing(vx, vz, it.wantX, it.wantZ) : null) ?? Math.atan2(vx, vz) : Math.atan2(aim.x - f.x, aim.z - f.z)
        f.yaw = turnToward(f.yaw, face, dt, 7, 8)
        f.moving = Math.min(1, Math.hypot(vx, vz) / Math.max(0.1, f.speed))
        f.lean = 0
        f.bob += dt * (2 + f.moving * 8)
        f.sampleT += dt
        if (f.sampleT > 0.7 && f.role !== 'defend') {
          const moved = Math.hypot(f.x - f.sampleX, f.z - f.sampleZ)
          f.stuckT = moved < 0.45 ? f.stuckT + 0.7 : 0
          f.sampleX = f.x
          f.sampleZ = f.z
          f.sampleT = 0
          // a horde fighter marching on that gets no nearer the Heartstone (wedged in the ruins) takes a detour to a lane
          if (this.arena && dist > 8 && this.foe(f.faction, this.element)) {
            const dh = Math.hypot(f.x - LAYOUTS[this.element].x, f.z - LAYOUTS[this.element].z)
            if (dh < f.progD - 2) {
              f.progD = dh
              f.progT = 0
              f.detours = 0
            } else if ((f.progT += 0.7) > 10) {
              f.detourT = 6
              f.progT = 0
              f.progD = dh
              // three detours and still no nearer: back out to the camp outside the nearest entrance (far from the
              // fight, out of sight behind the walls) to march in again along the lane, so a wave always ends
              if (++f.detours >= 3) {
                const gates = arenaGates(this.arena)
                let gi = 0
                for (let i = 1; i < gates.length; i++) if (Math.hypot(f.x - gates[i].x, f.z - gates[i].z) < Math.hypot(f.x - gates[gi].x, f.z - gates[gi].z)) gi = i
                const at = arenaSpawn(this.arena, gi, Math.random())
                f.x = at.x
                f.z = at.z
                f.mv.vx = 0
                f.mv.vz = 0
                f.detours = 0
                f.detourT = 0
                f.progD = Infinity
                this.standReturns++
              }
            }
          }
        }
        f.detourT = Math.max(0, f.detourT - dt)
        if (!stunned && !f.grd.holding && !isDodging(f.mv)) {
          // Kanade (9.7) calls the Harmony Storm when his meter is full and the fight is big
          if (f.hero === 'harmonist' && this.botStormThink(f, dt)) continue
          this.trySwing(f, false)
          if (this.horde) this.bandHordeSwing(f)
          this.botBend(f, dt)
        }
        // Retreating bots heal once no foe is close (MASTER_PLAN 5.1).
        const mind = this.minds.get(f)
        if (mind && this.matchTime < mind.retreatUntil && f.hp < f.maxHp && this.calmAround(f, 9)) {
          f.hp = Math.min(f.maxHp, f.hp + STAT.regenPerSec * dt)
          this.botStats.heals += dt
        }
      }

      f.kx *= Math.exp(-3.2 * dt)
      f.kz *= Math.exp(-3.2 * dt)
      if (f.role !== 'player') this.stepSwing(f, dt)
    }

    const alive = this.fighters.filter((f) => f.alive)
    separatePairsGrid(alive)
    for (const f of alive) {
      const next = resolveCircle(f.x, f.z, f.radius, this.nearCircles(f.x, f.z), FIELD_LIMIT)
      f.x = next.x
      f.z = next.z
      if (f.role !== 'player') this.openBend?.shove(f, f.radius) // the player's walls keep everybody out
      // look plan Step 86: deep lake water stops a fighter on foot at its edge (flight and jumps cross it)
      if (this.lake) {
        if (!f.mv.flying && f.mv.y < 0.6 && inDeepLake(f.x, f.z)) {
          if (f.dryX !== undefined && f.dryZ !== undefined && !inDeepLake(f.dryX, f.dryZ)) {
            f.x = f.dryX
            f.z = f.dryZ
          }
        } else if (!inDeepLake(f.x, f.z)) {
          f.dryX = f.x
          f.dryZ = f.z
        }
      }
    }
  }

  private applyHazard(f: Fighter, dt: number): void {
    // Spawn guard, or jumping clear of the ground.
    if (f.guard > 0 || f.mv.y > 0.25) return
    for (const h of this.world.hazards) {
      if (Math.hypot(f.x - h.x, f.z - h.z) > h.r) continue
      if (h.kind === 'lava' && f.faction !== 'fire') {
        f.hp -= 12 * dt
        f.hurt = 0.08
        if (f.role === 'player') this.hurtFx.touch(0.45)
        if (f.hp <= 0) this.fell(f, null)
      }
      if (h.kind === 'ice' && f.faction !== 'water') f.slowT = Math.max(f.slowT, 0.2)
      // combat-depth 18: world auras: lava edges Scorch, ice pools Chill
      const wa = worldAura({ lava: h.kind === 'lava', ice: h.kind === 'ice', water: false, rain: false })
      if (wa) applyWorld(this.auraOf(f), wa, this.matchTime)
    }
  }

  private readonly flipAim: FlipAim = { dir: 'front', t: 0 }
  /** Which way a third press now turns the player over: by the stick against the view, a push just let go of included. */
  private aimFlip(it: MoveIntent, forward: number, right: number, dt: number): void {
    it.flip = stepFlipAim(this.flipAim, forward, right, dt)
    // from a standing jump it goes the way the view has it, whichever way the body was still turned
    const turned = it.flip !== 'front'
    it.flipX = turned ? Math.sin(this.camYaw) : undefined
    it.flipZ = turned ? Math.cos(this.camYaw) : undefined
  }

  // Jump, double jump, dodge for the player (rules in move.ts), plus their sounds and shake.
  private stepPlayerMove(f: Fighter, dt: number): void {
    const mv = f.mv
    this.poundHold = Math.max(0, this.poundHold - dt)
    if (this.pounding) {
      // straight down, fast; no steering and no roll on landing
      this.moveIntent.wantX = 0
      this.moveIntent.wantZ = 0
      mv.vx = 0
      mv.vz = 0
      // a beat coiled in the air, then down with everything (pound-pose.ts)
      this.poundT += dt
      mv.vy = poundSpeed(this.poundT, KIT.pound.dive)
      endFlip(mv)
    }
    stepMove(mv, this.moveIntent, dt)
    this.classDodge(f)
    if (mv.slid && mv.charging) this.startCharge(f)
    if (this.pounding && (mv.landed || mv.grounded)) {
      this.pounding = false
      mv.landKind = 'heavy' // Step 48: the three-point landing
      this.poundHold = KIT.pound.settle
      if (this.bending?.on) this.bending.pound(f)
      else this.kit.pound(f, f.bendEl, f.x, f.z)
      this.feel.addTrauma(0.5)
      this.audio.duck(0.9)
    }
    if (mv.landed && f.slam) mv.landKind = 'heavy'
    if (mv.landed && f.slam) {
      // Air slam lands: the hit comes down with you.
      this.areaBend(f, f.x, f.z, f.slam)
      this.audio.elementCues(ELEMENT_SFX[f.bendEl].air.land ?? [])
      if (f.bendEl === 'air') this.airBurst(f.x, f.z, 'slam', 1)
      else this.spawnPulse(f.x, f.z, f.faction, 3 + f.slam.area, 0.5)
      this.feel.addTrauma(0.35)
      this.audio.duck(0.9)
      f.slam = null
    }
    if (mv.dodged) {
      dropGuard(f.grd)
      cancelCharge(f.strike)
      // A dodge cuts the combo short (a hit that has not landed is lost) and starts it over.
      cancelCombo(f.combo)
      f.swing = -1
      f.flipT = -1
      this.audio.dodge()
      this.footstep(f, 'roll')
    }
    if (mv.dashed) {
      // a dash cuts the combo and a charge short, like a dodge, and snaps the body to face forward
      cancelCharge(f.strike)
      // combat-depth 15: Fire's Flare Cancel: a dash in a light's recovery keeps the chain (once per combo)
      if (f.bendEl === 'fire' && flareCancel(f.combo, COMBOS.fire)) {
        this.fight.event('flare', f.id, -1)
        if (this.labOn) this.labLog('flare', f, null)
      } else cancelCombo(f.combo)
      f.swing = -1
      f.yaw = this.camYaw
      this.dashStart(f)
    }
    if (isDashing(mv)) this.dashPush(f, dt)
    // the glide out of a dash keeps the body facing forward too (a backward dash must not turn round)
    if (mv.dashEnded) f.castFaceT = Math.max(f.castFaceT, 0.5)
    if (mv.flightStarted) this.startFlightFx(f)
    if (isDodging(mv)) this.dodgeTrail(f)
    if (mv.jumped) this.audio.jump()
    if (mv.doubleJumped) {
      this.audio.boost(f.bendEl)
      this.jumpMade.boosts++
      this.boostUp(f)
      // the stick asks for a back or a side flip next: turned for it by then, so that it takes off straight
      if (this.flipAim.dir !== 'front') f.castFaceT = Math.max(f.castFaceT, 0.4)
    }
    if (mv.pillarDenied) this.denyPillar(mv.pillarDenied)
    if (mv.flipped) {
      this.jumpMade.flips++
      this.audio.flip(mv.flipDir, f.bendEl)
      f.flipT = 0
      // a flip to the back or a side is seen from behind: the body faces the way the camera looks while it turns
      if (mv.flipDir !== 'front') f.castFaceT = Math.max(f.castFaceT, MOVE.flipTime + 0.1)
      this.jumps.flip(f.bendEl)
    }
    if (f.flipT >= 0) {
      f.flipT += dt
      if (f.flipT >= FLIP_TIME || mv.grounded) f.flipT = -1
    }
    if (mv.landed) {
      const heavy = mv.landImpact >= 1
      this.audio.land(heavy)
      this.footstep(f, 'land')
      if (heavy) {
        this.feel.addTrauma(0.22)
        this.fx.hit(f.x, heightAt(f.x, f.z) + 0.15, f.z, ELEMENTS[f.faction].accent)
      }
      // MASTER_PLAN 2.4: water splashes on any landing in the lagoon; on land a hard landing (or a
      // landing roll) kicks up dust; the grass around the feet is pressed flat and springs back.
      const water = inMoat(f.x, f.z, 1.5)
      // Step 48: the ground reacts by landing kind, scaled by fall speed: a dust ring, pressed grass, Earth cracks
      const kind = mv.landKind
      const re = groundReaction(kind, mv.landImpact)
      if (water && mv.landImpact > 0.15) this.fx.land(f.x, f.z, kind === 'heavy' ? 1 : mv.landImpact, true)
      else if (!water && (mv.landImpact >= 0.9 || mv.landRolled || kind === 'heavy')) this.fx.land(f.x, f.z, kind === 'heavy' ? 1 : mv.landImpact, false)
      if (!water) {
        this.world.pressGrass(f.x, f.z, re.grass)
        // (any lighter landing raises its own ground: stepStance)
        if (kind === 'heavy') this.earth.dustBurst(f.x, f.z, re.dust, re.ring, 1.3)
        if (re.crack > 0 && f.bendEl === 'earth') this.earth.crack(f.x, f.z, re.crack, f.yaw)
      }
      this.landings[kind]++
    }
  }

  /** second jumps, flips and Ground Pounds the player has made (the hook flipInfo) */
  private readonly jumpMade = { boosts: 0, flips: 0, pounds: 0 }
  /** The second jump: the element throws them up from under the feet, once (jump-boost.ts). */
  private boostUp(f: Fighter): void {
    this.jumps.boost(f.id, f.bendEl, f.x, f.z, f.mv.y)
    if (f.bendEl === 'earth') this.pillar.surge(f.id, f.x, f.z, surgeHeight(f.mv.y, PILLAR.height), f.mv.vx, f.mv.vz)
    if (f.mv.y < BOOST.hang) this.world.pressGrass(f.x, f.z, 0.8)
  }

  private readonly boostAt: BoostFeet = { x: 0, z: 0, y: 0 }
  private boostFeet(id: number): BoostFeet | null {
    const f = this.fighters.find((q) => q.id === id)
    return f && f.alive && !f.mv.grounded ? Object.assign(this.boostAt, { x: f.x, z: f.z, y: f.mv.y }) : null
  }

  /** The hands and feet of a flip draw the element after them. */
  private trailFlip(f: Fighter): void {
    const anim = f.figure.anim
    if (!anim?.animator.flipping) return
    const n = this.jumps.trailed
    for (let i = 0; i < n; i++) if (anim.animator.limbEnd(i, this.tipNow)) this.jumps.trail(i, this.tipNow)
  }

  /** Jump held for a pillar that does not come: a dull knock, and why. */
  private denyPillar(why: PillarDeny): void {
    this.pillarNo = { why, n: this.pillarNo.n + 1 }
    this.audio.deny()
  }
  private pillarNo: { why: PillarDeny; n: number } = { why: 'air', n: 0 }

  // A brief element trail behind a dodge (MASTER_PLAN 2.5): Fire embers, Water spray, Earth dust,
  // Air wind streaks, for the first 0.25 s of a sidestep, roll or air dash.
  private dodgeTrail(f: Fighter): void {
    const mv = f.mv
    if (mv.dodgeT > 0.25) return
    const g = heightAt(f.x, f.z) + mv.y
    const kind = f.faction
    const h = kind === 'earth' ? 0.15 : kind === 'water' ? 0.35 : kind === 'fire' ? 0.7 : 0.9
    const n = kind === 'air' ? 1 : 2
    for (let i = 0; i < n; i++) {
      const jx = (Math.random() - 0.5) * 0.5
      const jz = (Math.random() - 0.5) * 0.5
      this.fx.trail(kind, f.x + jx, g + h + Math.random() * 0.4, f.z + jz, -mv.vx * 0.25, kind === 'earth' ? 0.6 : 0.3, -mv.vz * 0.25)
    }
  }

  /** what is left of a Ground Pound's landing, before the next blow */
  private poundHold = 0

  /** Block, or a jump, takes the body out of a blow: a landed one is over at once, and Block takes back one still on its
   *  way. (A finisher that leaps goes up with its own blow.) */
  private cutPunch(f: Fighter, guard: boolean): void {
    const c = f.combo
    if (!comboActive(c)) return
    const hits = COMBOS[f.bendEl]
    const leaving = (f.mv.crouchT >= 0 || !f.mv.grounded) && hits[c.step].launch <= 0
    if (guard || (leaving && comboConnected(c, hits))) cutBlow(c, hits)
  }

  /** Feet to strike from: on the ground, or all but down again; not on the way up, nor in a Ground Pound's landing. */
  private punchFooting(mv: MoveState): boolean {
    return !this.pounding && this.poundHold <= 0 && mv.crouchT < 0 && (mv.grounded || (mv.y < 0.5 && mv.vy <= 0))
  }

  // The player's element combo: start / connect events, lunge, finisher extras.
  private stepPlayerCombo(f: Fighter, pressed: boolean, dt: number): void {
    const c = f.combo
    const hits = COMBOS[f.bendEl]
    // tactical: a committed heavy / cast cannot be cut into by a light until its recovery ends
    if (f.role === 'player' && pressed && !comboActive(c) && !canStartTac(this.tac, 'light')) pressed = false
    // the class sets the sword's tempo (MASTER_PLAN 5.4): Shinobi cut faster, Vanguard slower
    stepCombo(c, hits, pressed, dt / CLASSES[f.cls].period)
    if (f.role === 'player' && c.started >= 0) noteAction(this.tac, 'light')
    // combat-depth 16: Combo assist: the 4th light becomes the ender that suits the target
    if (this.depth && c.started === ASSIST.atHit - 1 && (this.assistForce ?? getSettings().comboAssist) && this.assistEnder(f)) return
    if (this.depth && c.started >= 0 && this.tryEnding(f)) return // combat-depth 28: a light on a Broken foe within 3 m
    if (c.started >= 0) {
      const h = hits[c.started]
      // Cut where you are looking (at the lock-on target when locked), stepping into it; Step 41: a foe
      // 1.5-4 m away draws a short slide in to striking range during the wind-up
      const target = this.stepInTarget(f, this.camYaw)
      f.yaw = target && this.lockId === target.id ? Math.atan2(target.x - f.x, target.z - f.z) : this.camYaw
      if (target) this.startStepIn(f, target, h.reach * f.reach, h.hitAt * CLASSES[f.cls].period, 1)
      const push = h.lunge * 3.2
      f.kx += Math.sin(f.yaw) * push
      f.kz += Math.cos(f.yaw) * push
      f.hits.length = 0
      this.audio.cut(h.kind, h.hitAt)
      if (!this.pairBend) this.warnSwing(f, h.hitAt)
    }
    if (c.connected >= 0) {
      const h = hits[c.connected]
      // (it bites: a kick longer than a fist, the finisher longest)
      if (this.connectSwing(f, h) > 0) this.feel.hitStop(h.stop)
      if (h.launch > 0) launchUp(f.mv, h.launch)
      if (h.shake > 0) {
        this.feel.addTrauma(h.shake)
        // a finisher: music and ambience dip under it (MASTER_PLAN 4.1)
        this.audio.duck(Math.min(1, 0.5 + h.shake))
        this.audio.finisher(h.shake / 0.3)
        if (c.connected === COMBO_LAST) this.audio.comboFinish(f.bendEl)
      }
      if (f.bendEl === 'fire') this.fireConnect(f, c.connected)
      else if (f.bendEl === 'water') this.waterConnect(f, c.connected)
      else if (f.bendEl === 'earth') this.earthConnect(f, c.connected)
      else if (f.bendEl === 'air') this.airConnect(f, c.connected)
      this.punchBurst(f, c.connected, h.limb === 'foot')
    }
    // Keep f.swing meaning "a swing is animating" for the code that checks it.
    f.swing = comboActive(c) ? c.t : -1
  }

  // One-shot presses (jump, dodge, build ...) for this step, then cleared in the input.
  private takeEdges(): void {
    this.edge.primary = this.input.primaryEdge
    this.edge.art = this.input.abilityEdge
    this.edge.swap = this.input.swapEdge
    this.edge.swapBack = this.input.swapBackEdge
    this.edge.skill = this.input.skillEdge
    this.edge.skillSwap = this.input.skillSwapEdge
    this.edge.skillSwapBack = this.input.skillSwapBackEdge
    this.edge.jump = this.input.jumpEdge
    this.edge.dodge = this.input.dodgeEdge
    this.edge.dodgeSide = this.input.dodgeSide
    this.edge.dash = this.input.dashEdge
    this.edge.storm = this.input.stormEdge
    this.edge.lock = this.input.lockEdge
    this.edge.switchDir = this.input.switchDir
    this.edge.tapAt = this.input.tapAt
    this.input.lockedLook = !!this.strafeLock
    this.input.clearEdges()
  }

  // ---------------- Fire effects (MASTER_PLAN 6.1) ----------------

  /**
   * World positions of the striking fist's knuckles (tipNow) and its elbow (tipBase): whichever fist
   * is further out in front (MASTER_PLAN 8.1, the sword is gone). Without hand bones (a soldier
   * figure), a point in front of the chest.
   */
  private fistTip(f: Fighter): boolean {
    const a = f.figure.anim?.animator
    if (a && a.fist('l', this.fistL, this.elbowL) && a.fist('r', this.fistR, this.elbowR)) {
      const fx = Math.sin(f.yaw)
      const fz = Math.cos(f.yaw)
      const right = (this.fistR.x - f.x) * fx + (this.fistR.z - f.z) * fz >= (this.fistL.x - f.x) * fx + (this.fistL.z - f.z) * fz
      this.tipNow.copy(right ? this.fistR : this.fistL)
      this.tipBase.copy(right ? this.elbowR : this.elbowL)
      return true
    }
    const g = heightAt(f.x, f.z) + f.mv.y + 1.25
    this.tipNow.set(f.x + Math.sin(f.yaw) * 0.75, g, f.z + Math.cos(f.yaw) * 0.75)
    this.tipBase.set(f.x + Math.sin(f.yaw) * 0.4, g, f.z + Math.cos(f.yaw) * 0.4)
    return true
  }

  // The Fire combo's blade: an ember trail (cut 1), sparks off the edge (2), a glowing tip (3), flame
  // along the blade on the spin (4). Player only (bots swing the single cut).
  private updateFireBlade(p: Fighter | undefined, dt: number): void {
    let glow = 0
    const active = !!p && p.alive && p.bendEl === 'fire' && comboActive(p.combo)
    if (active && p && this.strikeTip(p, isKick('fire', p.combo.step))) {
      const step = p.combo.step
      const h = COMBOS.fire[step]
      const kind = bladeFx(step)
      const show = bladeShowing(p.combo.t, h.hitAt)
      const g = heightAt(this.tipNow.x, this.tipNow.z)
      const moved = this.tipHas ? this.tipNow.distanceTo(this.tipPrev) : 0
      const inv = dt > 0 ? 1 / dt : 0
      const vx = this.tipHas ? (this.tipNow.x - this.tipPrev.x) * inv : 0
      const vy = this.tipHas ? (this.tipNow.y - this.tipPrev.y) * inv : 0
      const vz = this.tipHas ? (this.tipNow.z - this.tipPrev.z) * inv : 0
      if (kind === 'embers' && show && moved > 0) {
        // a thin ember trail left along the tip's path
        const n = Math.min(24, this.fire.count(moved * FIRE.embersPerMetre))
        for (let i = 0; i < n; i++) {
          const u = Math.random()
          const x = this.tipPrev.x + (this.tipNow.x - this.tipPrev.x) * u
          const y = this.tipPrev.y + (this.tipNow.y - this.tipPrev.y) * u
          const z = this.tipPrev.z + (this.tipNow.z - this.tipPrev.z) * u
          this.fx.emberFall(x, y, z, vx * 0.06 + (Math.random() - 0.5), vy * 0.06 + Math.random() * 0.6, vz * 0.06 + (Math.random() - 0.5), g)
          if (Math.random() < 0.5) this.fx.flame(x, y, z, vx * 0.03, 0.3, vz * 0.03, 0.14 + Math.random() * 0.1, 8 + Math.random() * 5)
        }
      } else if (kind === 'sparks' && show && moved > 0) {
        // sparks scraping off the edge as it cuts
        const n = Math.min(10, this.fire.count(moved * FIRE.sparksPerMetre))
        for (let i = 0; i < n; i++) {
          const u = 0.4 + Math.random() * 0.6
          const x = this.tipBase.x + (this.tipNow.x - this.tipBase.x) * u
          const y = this.tipBase.y + (this.tipNow.y - this.tipBase.y) * u
          const z = this.tipBase.z + (this.tipNow.z - this.tipBase.z) * u
          this.fx.spark(x, y, z, vx * 0.2 + (Math.random() - 0.5) * 3, vy * 0.2 + Math.random() * 2.5, vz * 0.2 + (Math.random() - 0.5) * 3, g)
        }
      } else if (kind === 'tip') {
        // the thrust: the tip heats up orange into the hit
        glow = tipGlow(p.combo.t, h.hitAt)
        if (glow > 0.35 && Math.random() < glow) {
          this.fx.flame(this.tipNow.x, this.tipNow.y, this.tipNow.z, vx * 0.05, 0.4, vz * 0.05, 0.16, 6 + glow * 8)
          if (Math.random() < 0.5) this.fx.emberFall(this.tipNow.x, this.tipNow.y, this.tipNow.z, (Math.random() - 0.5), 0.6, (Math.random() - 0.5), g)
        }
      } else if (kind === 'ring' && show && moved > 0) {
        // the spin: flame runs along the blade
        glow = 0.6
        const n = this.fire.count(4)
        for (let i = 0; i < n; i++) {
          const u = 0.3 + Math.random() * 0.7
          this.fx.flame(
            this.tipBase.x + (this.tipNow.x - this.tipBase.x) * u,
            this.tipBase.y + (this.tipNow.y - this.tipBase.y) * u,
            this.tipBase.z + (this.tipNow.z - this.tipBase.z) * u,
            vx * 0.05, 0.6, vz * 0.05, 0.2, 7 + Math.random() * 4,
          )
        }
      }
      this.tipPrev.copy(this.tipNow)
      this.tipHas = true
    } else this.tipHas = false
    // (the thrust used to heat the katana; the fist's flames now come from updateFists)
    void glow
  }

  // ---------------- Bending fists and the dash (MASTER_PLAN 8.1) ----------------

  /** 0 Low, 1 Medium, 2 High: the effects' quality tier as a number. */
  private fxTier(): number {
    const q = this.fire.quality
    return q === 'low' ? 0 : q === 'medium' ? 1 : 2
  }

  // The element on the player's fists while punching (and a moment after): Fire flames lick up off
  // both fists, Water and Earth wear their gauntlets (fist-visuals.ts) with drips or falling grit,
  // Air spins wisps of wind round the forearms. The rock shell crumbles away when it fades.
  private updateFists(p: Fighter | undefined, dt: number): void {
    const on = !!p && p.alive && comboActive(p.combo)
    if (on) {
      this.fistRun += dt
      this.fistSince = 0
    } else {
      this.fistSince += dt
      if (this.fistSince > FIST.hold + FIST.fade) this.fistRun = 0
    }
    const k = p && p.alive ? fistLevel(this.fistRun, this.fistSince) : 0
    const a = p?.figure.anim?.animator
    const have = !!p && !!a && k > 0.01 && a.fist('l', this.fistL, this.elbowL) && a.fist('r', this.fistR, this.elbowR)
    if (!have || !p) {
      if (this.fistShown > 0.3 && p?.bendEl === 'earth') this.crumbleFists(p)
      this.fistShown = 0
      this.fists.hide()
      return
    }
    // the rock shell starts to shrink: it cracks and sheds grit
    if (p.bendEl === 'earth' && k < this.fistShown - 0.002 && this.fistShown > 0.97) this.crumbleFists(p)
    this.fistShown = k
    this.fists.update(dt, p.bendEl, k, this.fistL, this.fistR, this.elbowL, this.elbowR)
    const tier = this.fxTier()
    const kk = k * FIST.tierShare[tier]
    const g = heightAt(p.x, p.z)
    for (let i = 0; i < 2; i++) {
      const fist = i === 0 ? this.fistL : this.fistR
      const elbow = i === 0 ? this.elbowL : this.elbowR
      if (p.bendEl === 'fire') {
        const c = FIST.fire
        if (Math.random() < c.flames * dt * kk * 2) {
          const n = 1 + (Math.random() < 0.5 ? 1 : 0)
          for (let j = 0; j < n; j++) {
            this.fx.flame(fist.x + (Math.random() - 0.5) * 0.08, fist.y + (Math.random() - 0.5) * 0.08, fist.z + (Math.random() - 0.5) * 0.08,
              (Math.random() - 0.5) * 0.4, c.rise + Math.random() * 0.6, (Math.random() - 0.5) * 0.4, 0.16 + Math.random() * 0.1, c.size[0] + Math.random() * (c.size[1] - c.size[0]))
          }
        }
        if (Math.random() < c.embers * dt * kk) this.fx.emberFall(fist.x, fist.y, fist.z, (Math.random() - 0.5), 0.8, (Math.random() - 0.5), g)
      } else if (p.bendEl === 'water') {
        const c = FIST.water
        if (Math.random() < c.drips * dt * kk) this.fx.droplet(fist.x, fist.y - 0.06, fist.z, (Math.random() - 0.5) * 0.3, -0.2, (Math.random() - 0.5) * 0.3, g, 3 + Math.random() * 2, 1.5)
        if (Math.random() < c.spray * dt * kk) this.fx.spray(fist.x, fist.y, fist.z, (Math.random() - 0.5) * 0.8, Math.random() * 0.5, (Math.random() - 0.5) * 0.8, 0.25, 5 + Math.random() * 3)
      } else if (p.bendEl === 'earth') {
        if (Math.random() < FIST.earth.grit * dt * kk) this.fx.grit(fist.x, fist.y - 0.05, fist.z, (Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6, g)
      } else {
        // wind spinning round the forearm: each wisp starts on a ring round the arm and flies round it
        const c = FIST.air
        if (Math.random() < c.wisps * dt * kk * 2) {
          const ax = fist.x - elbow.x
          const ay = fist.y - elbow.y
          const az = fist.z - elbow.z
          const len = Math.hypot(ax, ay, az) || 1
          // a vector across the arm (arm x up), and the tangent round it (arm x across)
          let px = -az
          let pz = ax
          const pl = Math.hypot(px, pz) || 1
          px /= pl
          pz /= pl
          const ang = Math.random() * Math.PI * 2
          const ca = Math.cos(ang)
          const sa = Math.sin(ang)
          // across-vector rotated about the arm: p*cos + (arm x p)*sin; arm x p = (ay*pz, az*px - ax*pz, -ay*px) / len
          const qx = (ay * pz) / len
          const qy = (az * px - ax * pz) / len
          const qz = (-ay * px) / len
          const u = Math.random()
          const ox = elbow.x + ax * (0.4 + 0.6 * u)
          const oy = elbow.y + ay * (0.4 + 0.6 * u)
          const oz = elbow.z + az * (0.4 + 0.6 * u)
          const rx = px * ca + qx * sa
          const ry = qy * sa
          const rz = pz * ca + qz * sa
          const tx = -px * sa + qx * ca
          const ty = qy * ca
          const tz = -pz * sa + qz * ca
          this.smokeFx.mist(ox + rx * 0.1, oy + ry * 0.1, oz + rz * 0.1, tx * c.swirl + ax / len, ty * c.swirl + ay / len, tz * c.swirl + az / len, 0.3, c.size[0] + Math.random() * (c.size[1] - c.size[0]))
        }
      }
    }
  }

  // The rock gauntlets crack off: grit and a few small chunks drop from both fists.
  private crumbleFists(p: Fighter): void {
    const g = heightAt(p.x, p.z)
    for (const fist of [this.fistL, this.fistR]) {
      this.earth.chunksAt(fist.x, fist.y, fist.z, this.earth.count(2), 0.35, 1.5, 1)
      for (let i = 0; i < this.earth.count(5); i++) this.fx.grit(fist.x, fist.y, fist.z, (Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2, g)
    }
  }

  // A punch landing (8.1): the element bursts forward out of the striking fist, along the facing.
  // Fire: a short cone of flame and a flash. Water: a spray that splashes where it ends. Earth:
  // grit, dust and a few chunks of rock thrown ahead. Air: a gust that ripples the air, flattens the
  // grass ahead and blows the dust. The finisher (hit 4) throws a bigger one.
  /** Duel: when each fighter last set off a combo blast (DUEL_LOOK.gap) */
  private duelBlastAt = new Map<number, number>()

  private punchBurst(f: Fighter, step: number, kick = false): void {
    const mine = f.role === 'player'
    const cam = this.camera.position
    const away = mine ? 0 : Math.hypot(f.x - cam.x, f.z - cam.z)
    if (away > STRIKE.far) return
    this.strikeTip(f, kick)
    const { x, y, z } = this.tipNow
    const last = step >= COMBO_LAST
    if (this.mode.id === 'duel' && wantsHitBlast(step, kick, this.matchTime - (this.duelBlastAt.get(f.id) ?? -99))) {
      this.duelBlastAt.set(f.id, this.matchTime)
      blast(f.bendEl, x, y, z, hitBlast(step, kick), DUEL_LOOK.hitFlash)
    }
    this.strikes.blow({
      el: f.bendEl, second: this.secondSide(f), step, kick, finisher: last, x, y, z, ground: heightAt(x, z), yaw: f.yaw, roll: arcRoll(step, kick), mine,
    }, away < STRIKE.far / 2)
    if (mine) this.audio.element(STRIKE_CUE[f.bendEl], last ? 0.8 : kick ? 0.45 : 0.32)
  }

  /** Stone, Ice, Lightning or Sky is out: a bender's by the stance; among the bots, every other one's. */
  private secondSide(f: Fighter): boolean {
    return this.bending?.on ? (this.bending.second(f.id) ?? f.id % 2 === 1) : f.role !== 'player' && f.id % 2 === 1
  }

  /** `fistTip` for whichever limb strikes: of a kick the foot (tipNow) and its knee (tipBase). */
  private strikeTip(f: Fighter, kick: boolean): boolean {
    if (!kick) return this.fistTip(f)
    if (f.figure.anim?.animator.kickFoot(this.tipNow, this.tipBase)) return true
    const g = heightAt(f.x, f.z) + f.mv.y + 1
    this.tipNow.set(f.x + Math.sin(f.yaw) * 0.9, g, f.z + Math.cos(f.yaw) * 0.9)
    this.tipBase.set(f.x + Math.sin(f.yaw) * 0.45, g, f.z + Math.cos(f.yaw) * 0.45)
    return true
  }

  /** Fists and feet on their way trail their element: the player's first, then whoever is near the camera. */
  private trailStrikes(player: Fighter | undefined): void {
    const one = (f: Fighter, step: number, t: number, hitAt: number): void => {
      const kick = isKick(f.bendEl, step)
      if (trailShows(t, hitAt) && this.strikeTip(f, kick)) this.strikes.trail(f.id, f.bendEl, kick, this.tipBase, this.tipNow)
    }
    if (player?.alive && player.figure.anim && comboActive(player.combo)) one(player, player.combo.step, player.combo.t, COMBOS[player.bendEl][player.combo.step].hitAt)
    const cam = this.camera.position
    for (const f of this.fighters) {
      if (f.role === 'player' || !f.alive || f.swing < 0 || !f.figure.anim) continue
      if (Math.hypot(f.x - cam.x, f.z - cam.z) < STRIKE.far * 0.7) one(f, f.swingStep, f.swing, this.swingHit(f))
    }
  }

  // The dash starts (8.1): the element bursts out on the side opposite the way you go (behind you
  // for a forward dash, in front for a backward one) and throws you.
  private dashStart(f: Fighter): void {
    const mv = f.mv
    const back = mv.dashBack
    const fx = Math.sin(f.yaw)
    const fz = Math.cos(f.yaw)
    const [tx, tz] = thrustDir(back, fx, fz)
    const [px, pz] = thrustPoint(back, f.x, f.z, fx, fz)
    const g = heightAt(px, pz)
    const feet = g + mv.y
    this.audio.dodge()
    this.audio.elementCues(ELEMENT_SFX[f.bendEl].forward.cast, 0.8)
    if (f.bendEl === 'fire') {
      // the first shove: a flash and a thick puff of flame out of the palms and heels
      this.fire.flash(px, feet + 1, pz, FIRE.light.flash * 0.8, FIRE.light.reach)
      const c = DASH_FX.fire
      const n = Math.round(c.kick * FIST.tierShare[this.fxTier()])
      for (let i = 0; i < n; i++) {
        const sp = c.speed * (0.5 + 0.6 * Math.random())
        const h = i % 2 ? feet + 0.25 : feet + 1 + Math.random() * 0.3
        this.fx.jet(px + (Math.random() - 0.5) * 0.4, h, pz + (Math.random() - 0.5) * 0.4, tx * sp + (Math.random() - 0.5) * 3, (Math.random() - 0.2) * 2, tz * sp + (Math.random() - 0.5) * 3, c.life * (0.8 + 0.6 * Math.random()), c.size[1] * (0.9 + 0.5 * Math.random()))
      }
    } else if (f.bendEl === 'water') {
      if (mv.grounded) {
        const mx = -tx
        const mz = -tz
        const len = back ? MOVE.dashBackDistance : MOVE.dashDistance
        this.water.wetLine(f.x + mx * len * 0.5, f.z + mz * len * 0.5, len, Math.atan2(mx, mz))
      }
      for (let i = 0; i < this.water.count(8); i++) this.smokeFx.mist(px, feet + 0.8, pz, tx * 3 + (Math.random() - 0.5), 0.4, tz * 3 + (Math.random() - 0.5), 1, 18)
    } else if (f.bendEl === 'earth') {
      if (mv.grounded) {
        // a slab of rock bursts up out of the ground on the push side and kicks you off it
        const off = 0.95
        this.sig.spike(f.x + tx * off, f.z + tz * off, DASH_FX.earth.slab * 0.5)
        this.earth.crack(f.x + tx * off, f.z + tz * off, DASH_FX.earth.crack, f.yaw)
        this.earth.dustBurst(f.x + tx * off, f.z + tz * off, this.earth.count(10), 1.6)
        this.earth.chunksAt(f.x + tx * off, g + 0.3, f.z + tz * off, this.earth.count(DASH_FX.earth.chunks), 0.3, 4, 3, tx, tz)
        this.feel.addTrauma(0.12)
      } else {
        // in the air: a chunk of rock is kicked away to push off
        this.earth.chunksAt(px, feet + 0.6, pz, this.earth.count(3), 0.45, 9, 0.5, tx, tz)
      }
    } else {
      this.air.ripple(px, feet + 1, pz, 'gust', DASH_FX.air.ripple)
      this.world.pressGrass(px, pz, DASH_FX.air.press)
      this.air.wave(px, pz, 0.8)
      for (let i = 0; i < this.air.count(4); i++) this.air.leaf(px, feet + 0.6, pz, tx * 6 + (Math.random() - 0.5) * 2, 1 + Math.random(), tz * 6 + (Math.random() - 0.5) * 2)
    }
  }

  // While the dash pushes: the element keeps pouring out on the push side, from the hands (the
  // forward dash throws the arms back, the backward one shoves both palms out) and the heels.
  private dashPush(f: Fighter, dt: number): void {
    const mv = f.mv
    const k = pushLevel(mv.dashT, MOVE.dashTime) * FIST.tierShare[this.fxTier()]
    if (k <= 0) return
    const back = mv.dashBack
    const fx = Math.sin(f.yaw)
    const fz = Math.cos(f.yaw)
    const [tx, tz] = thrustDir(back, fx, fz)
    const [px, pz] = thrustPoint(back, f.x, f.z, fx, fz)
    const g = heightAt(f.x, f.z)
    const feet = g + mv.y
    const a = f.figure.anim?.animator
    const hands = !!a && a.fist('l', this.fistL, this.elbowL) && a.fist('r', this.fistR, this.elbowR)
    // the emitters: both hands, then the heels (or the push point at chest height without hands)
    const src = (i: number, out: THREE.Vector3): THREE.Vector3 => {
      if (hands && i % 3 === 0) return out.copy(this.fistL)
      if (hands && i % 3 === 1) return out.copy(this.fistR)
      return out.set(px + (Math.random() - 0.5) * 0.3, feet + (f.bendEl === 'earth' ? 0.1 : hands ? 0.25 : 1), pz + (Math.random() - 0.5) * 0.3)
    }
    const at = this.tipPrev
    if (f.bendEl === 'fire') {
      const c = DASH_FX.fire
      const n = Math.round(c.perSec * dt * k + Math.random())
      for (let i = 0; i < n; i++) {
        src(i, at)
        const sp = c.speed * (0.7 + 0.5 * Math.random())
        this.fx.jet(at.x, at.y, at.z, tx * sp + (Math.random() - 0.5) * 1.5, (Math.random() - 0.3) * 1.2, tz * sp + (Math.random() - 0.5) * 1.5, c.life * (0.7 + 0.6 * Math.random()), c.size[0] + Math.random() * (c.size[1] - c.size[0]))
      }
      if (Math.random() < 0.4 * k) this.smokeFx.smoke(px, feet + 0.8, pz, tx * 2, 0.6, tz * 2, 1, 16, 0.35)
    } else if (f.bendEl === 'water') {
      const c = DASH_FX.water
      const n = Math.round(c.perSec * dt * k + Math.random())
      for (let i = 0; i < n; i++) {
        src(i, at)
        const sp = c.speed * (0.7 + 0.5 * Math.random())
        if (i % 4 === 3) this.fx.droplet(at.x, at.y, at.z, tx * sp * 0.6, 1 + Math.random(), tz * sp * 0.6, g)
        else this.fx.spray(at.x, at.y, at.z, tx * sp + (Math.random() - 0.5) * 1.2, (Math.random() - 0.2) * 1.2, tz * sp + (Math.random() - 0.5) * 1.2, c.life, c.size[0] + Math.random() * (c.size[1] - c.size[0]))
      }
    } else if (f.bendEl === 'earth') {
      // boots skid: dust and grit kicked up from the ground the whole way (on the ground)
      if (mv.grounded) {
        const n = Math.round(DASH_FX.earth.dustPerSec * dt * k + Math.random())
        for (let i = 0; i < n; i++) {
          const side = (Math.random() - 0.5) * 0.5
          const sx = f.x + fz * side
          const sz = f.z - fx * side
          if (i % 2 === 0) this.earth.puff(sx, g + 0.1, sz, tx * 2 + (Math.random() - 0.5), 0.5 + Math.random() * 0.5, tz * 2 + (Math.random() - 0.5), 0.6)
          else this.fx.grit(sx, g + 0.1, sz, tx * 3 + (Math.random() - 0.5) * 2, 1 + Math.random() * 1.5, tz * 3 + (Math.random() - 0.5) * 2, g)
        }
      }
    } else {
      const c = DASH_FX.air
      const n = Math.round(c.perSec * dt * k + Math.random())
      for (let i = 0; i < n; i++) {
        src(i, at)
        const sp = c.speed * (0.7 + 0.5 * Math.random())
        this.smokeFx.mist(at.x, at.y, at.z, tx * sp + (Math.random() - 0.5) * 2, (Math.random() - 0.4) * 1.5, tz * sp + (Math.random() - 0.5) * 2, c.life, c.size[0] + Math.random() * (c.size[1] - c.size[0]))
      }
      if (mv.grounded && Math.random() < 0.6 * k) this.air.dust(f.x + tx * 0.6, f.z + tz * 0.6, tx * 5, tz * 5, 0.9)
      if (Math.random() < 0.3 * k) this.world.pressGrass(f.x, f.z, 0.8)
    }
  }

  // A Fire combo cut connecting: sparks off the edge (cut 2), the finisher's flame ring (cut 4).
  private fireConnect(f: Fighter, step: number): void {
    const kind = bladeFx(step)
    const g = heightAt(f.x, f.z)
    if (kind === 'ring') {
      this.fire.ring(f.x, f.z, g + f.mv.y, 'spin', 0)
      this.fire.flash(f.x, g + 1.2, f.z)
    }
  }

  // A fireball, fan bolt or meteor in flight: flame, a smoke trail, falling embers, heat shimmer, light.
  private fireTrail(b: BendShot, dt: number): void {
    const s = b.shot
    // too far to see the trail: skip its particles and light (MASTER_PLAN budgets)
    if (this.fireFar(s.x, s.z)) return
    const r = b.move.radius
    const big = r / 0.45
    const g = heightAt(s.x, s.z)
    const t = b.trail
    const f = perFrame(this.fire.count(FIRE.trail.flames * big), dt, t.flames)
    t.flames = f.carry
    for (let i = 0; i < f.n; i++) {
      this.fx.flame(s.x + (Math.random() - 0.5) * r, s.y + (Math.random() - 0.5) * r, s.z + (Math.random() - 0.5) * r,
        -s.vx * 0.12, 0.6 - s.vy * 0.1, -s.vz * 0.12, 0.22 + Math.random() * 0.12, 9 * big + Math.random() * 6)
    }
    const sm = perFrame(this.fire.count(FIRE.trail.smoke * Math.min(1.5, big)), dt, t.smoke)
    t.smoke = sm.carry
    for (let i = 0; i < sm.n; i++) {
      this.smokeFx.smoke(s.x - s.vx * 0.03, s.y + 0.1, s.z - s.vz * 0.03, -s.vx * 0.05, 0.5, -s.vz * 0.05, 1.2 + Math.random() * 0.6, 18 * big + Math.random() * 10, 0.3)
    }
    const em = perFrame(this.fire.count(FIRE.trail.embers * big), dt, t.embers)
    t.embers = em.carry
    for (let i = 0; i < em.n; i++) this.fx.emberFall(s.x, s.y, s.z, -s.vx * 0.08 + (Math.random() - 0.5) * 2, Math.random(), -s.vz * 0.08 + (Math.random() - 0.5) * 2, g)
    // one light per cast (the middle bolt of a fan), and the shimmer column round it
    if (t.light !== -2) this.fire.carry(t, s.x, s.y, s.z)
    this.fire.heat(s.x, s.y - r, s.z, r * 1.8, r * 3.5)
  }

  // Where a fire shot lands: a flash of light, a burst of flame, sparks, embers, smoke and a scorch
  // mark; the meteor leaves a glowing crater and throws a ring of embers along the ground.
  private fireImpact(b: BendShot, x: number, y: number, z: number): void {
    const m = b.move
    const g = heightAt(x, z)
    const blast = Math.max(1, m.blast, m.radius * 2)
    const meteor = b.dir === 'air'
    const wet = this.world.wetAt(x, z)
    this.fire.flash(x, y + 0.4, z, FIRE.light.flash * Math.min(1.6, 0.5 + blast * 0.35), FIRE.light.reach * Math.min(1.5, 0.6 + blast * 0.3))
    const burst = FIRE.burst
    if (this.fireFar(x, z)) {
      // out of sight: only the lasting marks
      if (meteor) this.fire.crater(x, z, blast * 0.85)
      else if (y - g < 1.6) this.fire.scorchAt(x, z, m.blast > 0 ? blast * 0.75 : 0.7)
      return
    }
    if (wet) {
      // in the lagoon it hisses out in steam
      for (let i = 0; i < this.fire.count(burst.smoke * blast * 1.5); i++) {
        this.smokeFx.smoke(x + (Math.random() - 0.5) * blast, g + 0.2, z + (Math.random() - 0.5) * blast, (Math.random() - 0.5) * 2, 1.2 + Math.random(), (Math.random() - 0.5) * 2, 1.4, 22 + Math.random() * 14, 1)
      }
      return
    }
    for (let i = 0; i < this.fire.count(burst.flames * blast); i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 1.5 + Math.random() * 3.5 * blast
      this.fx.flame(x, y, z, Math.cos(a) * sp, 0.5 + Math.random() * 2.5, Math.sin(a) * sp, 0.3 + Math.random() * 0.25, 12 + Math.random() * 10 * blast)
    }
    for (let i = 0; i < this.fire.count(burst.sparks * blast); i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 3 + Math.random() * 5
      this.fx.spark(x, y, z, Math.cos(a) * sp, 2 + Math.random() * 4, Math.sin(a) * sp, g)
    }
    for (let i = 0; i < this.fire.count(burst.embers * blast); i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 1 + Math.random() * 3
      this.fx.emberFall(x, y, z, Math.cos(a) * sp, 2 + Math.random() * 3, Math.sin(a) * sp, g)
    }
    for (let i = 0; i < this.fire.count(burst.smoke * blast); i++) {
      const a = Math.random() * Math.PI * 2
      this.smokeFx.smoke(x + Math.cos(a) * 0.4, y, z + Math.sin(a) * 0.4, Math.cos(a) * 1.2, 0.8 + Math.random() * 0.8, Math.sin(a) * 1.2, 1.3 + Math.random() * 0.8, 20 + Math.random() * 14 * blast, 0.25)
    }
    const low = y - g < 1.6
    if (meteor) {
      this.fire.crater(x, z, blast * 0.85)
      // a shockwave of embers along the ground
      for (let i = 0; i < this.fire.count(FIRE.meteor.embers); i++) {
        const a = Math.random() * Math.PI * 2
        const sp = 5 + Math.random() * 5
        this.fx.emberFall(x + Math.cos(a) * 0.5, g + 0.2, z + Math.sin(a) * 0.5, Math.cos(a) * sp, 0.6 + Math.random(), Math.sin(a) * sp, g)
      }
      this.fire.ring(x, z, g, 'ground', blast * 1.2)
      const p = this.player()
      if (p) this.feel.addTrauma(0.35 * Math.max(0, 1 - Math.hypot(p.x - x, p.z - z) / 28))
    } else if (low) this.fire.scorchAt(x, z, m.blast > 0 ? blast * 0.75 : 0.7)
  }

  /** Further from the camera than fire particles are worth drawing. */
  private fireFar(x: number, z: number): boolean {
    const c = this.camera.position
    return (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) > FIRE.far * FIRE.far
  }

  // A fire shot that flew its full range: it burns out in a puff of flame and smoke (no scorch).
  private fireFizzle(b: BendShot): void {
    const s = b.shot
    if (this.fireFar(s.x, s.z)) return
    const r = b.move.radius
    for (let i = 0; i < this.fire.count(10); i++) {
      this.fx.flame(s.x, s.y, s.z, s.vx * 0.08 + (Math.random() - 0.5) * 2, 0.6 + Math.random(), s.vz * 0.08 + (Math.random() - 0.5) * 2, 0.25, 8 + r * 14)
    }
    for (let i = 0; i < this.fire.count(5); i++) this.smokeFx.smoke(s.x, s.y, s.z, s.vx * 0.05, 0.6, s.vz * 0.05, 1.2, 14 + r * 20, 0.3)
  }

  // A fire hit on a fighter: sparks and a lick of flame off the armour.
  private fireHitBurst(v: Fighter, dx: number, dz: number): void {
    if (this.fireFar(v.x, v.z)) return
    const g = heightAt(v.x, v.z) + v.mv.y
    for (let i = 0; i < this.fire.count(8); i++) {
      this.fx.spark(v.x - dx * 0.3, g + 1.1 + Math.random() * 0.4, v.z - dz * 0.3, dx * 3 + (Math.random() - 0.5) * 4, 1 + Math.random() * 3, dz * 3 + (Math.random() - 0.5) * 4, g)
    }
    for (let i = 0; i < this.fire.count(5); i++) this.fx.flame(v.x + (Math.random() - 0.5) * 0.5, g + 0.9 + Math.random() * 0.8, v.z + (Math.random() - 0.5) * 0.5, dx, 1, dz, 0.25, 9 + Math.random() * 6)
  }

  // A burning fighter gives off licks of flame and wisps of smoke (only near the camera).
  private burnWisps(f: Fighter, dt: number): void {
    if (this.fireFar(f.x, f.z)) return
    const g = heightAt(f.x, f.z) + f.mv.y
    const k = FIRE.tierShare[this.fire.quality]
    if (Math.random() < FIRE.burning.flames * dt * k) {
      this.fx.flame(f.x + (Math.random() - 0.5) * 0.6, g + 0.4 + Math.random() * 1.2, f.z + (Math.random() - 0.5) * 0.6, 0, 1.2, 0, 0.3, 7 + Math.random() * 6)
    }
    if (Math.random() < FIRE.burning.smoke * dt * k) {
      this.smokeFx.smoke(f.x, g + 1.5, f.z, 0, 0.8, 0, 1.2, 12 + Math.random() * 8, 0.3)
    }
  }

  // ---------------- Water effects (MASTER_PLAN 6.2) ----------------

  // The Water combo's blade: a thin ribbon of water following the blade (cut 1), curling over on the
  // backhand (2), drops flung off the high crescent (3), the ribbon low along the sweep (4). Player only.
  private updateWaterBlade(p: Fighter | undefined, dt: number): void {
    const active = !!p && p.alive && p.bendEl === 'water' && comboActive(p.combo)
    if (!active || !p || !this.strikeTip(p, isKick('water', p.combo.step))) {
      this.wHas = false
      return
    }
    const step = p.combo.step
    const h = COMBOS.water[step]
    const kind = waterBladeFx(step)
    const show = waterShowing(p.combo.t, h.hitAt)
    const g = heightAt(this.tipNow.x, this.tipNow.z)
    const moved = this.wHas ? this.tipNow.distanceTo(this.wPrev) : 0
    const inv = dt > 0 ? 1 / dt : 0
    const vx = this.wHas ? (this.tipNow.x - this.wPrev.x) * inv : 0
    const vy = this.wHas ? (this.tipNow.y - this.wPrev.y) * inv : 0
    const vz = this.wHas ? (this.tipNow.z - this.wPrev.z) * inv : 0
    if (show && kind !== 'fling') this.water.ribbonPoint(this.tipBase, this.tipNow, kind === 'curl')
    if (show && moved > 0) {
      if (kind === 'fling') {
        // drops thrown off the blade along its swing, falling and splashing
        const n = Math.min(30, this.water.count(moved * WATER.fling.dropsPerMetre))
        for (let i = 0; i < n; i++) {
          const u = Math.random()
          const b = 0.5 + Math.random() * 0.5
          const x = this.tipBase.x + (this.tipNow.x - this.tipBase.x) * b
          const y = this.tipBase.y + (this.tipNow.y - this.tipBase.y) * b
          const z = this.tipBase.z + (this.tipNow.z - this.tipBase.z) * b
          this.fx.droplet(x + (this.wPrev.x - this.tipNow.x) * u, y + (this.wPrev.y - this.tipNow.y) * u, z + (this.wPrev.z - this.tipNow.z) * u,
            vx * 0.45 + (Math.random() - 0.5) * 1.5, vy * 0.45 + 1 + Math.random() * 1.5, vz * 0.45 + (Math.random() - 0.5) * 1.5, g)
        }
      } else {
        // a little spray shed by the ribbon
        const n = Math.min(8, this.water.count(moved * WATER.ribbon.sprayPerMetre))
        for (let i = 0; i < n; i++) {
          this.fx.spray(this.tipNow.x, this.tipNow.y, this.tipNow.z, vx * 0.15 + (Math.random() - 0.5), vy * 0.15 + Math.random(), vz * 0.15 + (Math.random() - 0.5), 0.35, 7 + Math.random() * 5)
        }
      }
    }
    this.wPrev.copy(this.tipNow)
    this.wHas = true
  }

  // A Water combo cut connecting: a splash off the edge, drops flung off the crescent, the sweep's wave.
  private waterConnect(f: Fighter, step: number): void {
    const kind = waterBladeFx(step)
    const g = heightAt(f.x, f.z)
    if (kind === 'wave') {
      this.water.wave(f.x, f.z, f.yaw, 'sweep', 0)
      for (let i = 0; i < this.water.count(10); i++) {
        const a = f.yaw + (Math.random() - 0.5) * WATER.sweep.arc
        this.fx.spray(f.x + Math.sin(a) * 0.9, g + 0.2, f.z + Math.cos(a) * 0.9, Math.sin(a) * 4, 1 + Math.random() * 2, Math.cos(a) * 4, 0.45, 12 + Math.random() * 8)
      }
    }
  }

  // ---------------- Earth (MASTER_PLAN 6.3) ----------------

  // ---------------- Air effects (MASTER_PLAN 6.4) ----------------

  /** Further from the camera than air effects are worth making. */
  private airFar(x: number, z: number): boolean {
    const c = this.camera.position
    return (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) > AIR.far * AIR.far
  }

  // The Air combo's blade: a faint white streak while a cut shows, clearer on the fast cuts (the dash
  // and the rising cut). Player only.
  private updateAirBlade(p: Fighter | undefined): void {
    if (!p || !p.alive || p.bendEl !== 'air' || !comboActive(p.combo)) return
    const step = p.combo.step
    const h = COMBOS.air[step]
    if (!bladeShowing(p.combo.t, h.hitAt) || !this.strikeTip(p, isKick('air', step))) return
    this.air.streakPoint(this.tipBase, this.tipNow, streakStrength(airBladeFx(step)))
  }

  // An Air combo cut connecting: a puff of grass and dust (cut 2), a wind trail behind the dash (3),
  // a spiral of leaves round the rising cut (4).
  private airConnect(f: Fighter, step: number): void {
    if (this.airFar(f.x, f.z)) return
    const kind = airBladeFx(step)
    const fx = Math.sin(f.yaw)
    const fz = Math.cos(f.yaw)
    if (kind === 'streak') {
      const x = f.x + fx * 1.2
      const z = f.z + fz * 1.2
      for (let i = 0; i < this.air.count(2, 'dust'); i++) this.air.dust(x, z, fx * 3, fz * 3, 0.7)
    } else if (kind === 'puff') {
      const x = f.x + fx * AIR.puff.ahead
      const z = f.z + fz * AIR.puff.ahead
      const g = heightAt(x, z)
      for (let i = 0; i < this.air.count(AIR.puff.bits, 'bits'); i++) {
        this.air.bit(x + (Math.random() - 0.5) * 0.8, g + 0.1, z + (Math.random() - 0.5) * 0.8, fx * 4 + (Math.random() - 0.5) * 3, 2 + Math.random() * 2.5, fz * 4 + (Math.random() - 0.5) * 3)
      }
      for (let i = 0; i < this.air.count(AIR.puff.dust, 'dust'); i++) this.air.dust(x, z, fx * 3.5 + (Math.random() - 0.5) * 2, fz * 3.5 + (Math.random() - 0.5) * 2, 0.9)
      this.world.pressGrass(x, z, 1)
    } else if (kind === 'trail') {
      // the dash's wake: dust and grass pressed flat along the path behind
      for (let i = 0; i < 4; i++) {
        const x = f.x - fx * i * 0.9
        const z = f.z - fz * i * 0.9
        this.world.pressGrass(x, z, 1 - i * 0.2)
        for (let j = 0; j < this.air.count(2, 'dust'); j++) this.air.dust(x, z, fx * 2 + (Math.random() - 0.5) * 2, fz * 2 + (Math.random() - 0.5) * 2, 0.9)
      }
      this.air.ripple(f.x, heightAt(f.x, f.z) + 1, f.z, 'gust', 0.6)
    } else {
      this.air.spiral(f.x, f.z)
      this.air.ripple(f.x, heightAt(f.x, f.z) + 1, f.z, 'gust', 0.8)
      this.air.wave(f.x, f.z, 0.6)
    }
  }

  // A shot in flight: a moving pocket of bent air, and near the ground it presses the grass and sweeps
  // up dust and leaves (the wind blade cuts grass bits).
  private airTrail(b: BendShot, dt: number): void {
    const s = b.shot
    if (this.airFar(s.x, s.z)) return
    const blade = b.move.pierce
    this.air.pocket(s.x, s.y, s.z, b.move.radius * (blade ? 1.6 : 1.4), blade ? 0.45 : 0.8)
    const g = heightAt(s.x, s.z)
    if (s.y - g > AIR.swept.low) return
    const metres = Math.hypot(s.vx, s.vz) * dt
    const t = b.trail
    const p = pressesAlong(metres, t.wet ?? 0)
    t.wet = p.carry
    for (let i = 0; i < p.n; i++) this.world.pressGrass(s.x, s.z, 1)
    const sp = Math.max(0.1, Math.hypot(s.vx, s.vz))
    const dx = s.vx / sp
    const dz = s.vz / sp
    const d = alongPath(metres, this.air.count(AIR.swept.dustPerMetre, 'dust'), t.smoke)
    t.smoke = d.carry
    for (let i = 0; i < d.n; i++) this.air.dust(s.x, s.z, dx * 5 + (Math.random() - 0.5) * 2, dz * 5 + (Math.random() - 0.5) * 2, 0.9)
    const l = alongPath(metres, this.air.count(AIR.swept.leavesPerMetre), t.flames)
    t.flames = l.carry
    for (let i = 0; i < l.n; i++) this.air.leaf(s.x, g + 0.4, s.z, dx * 6 + (Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, dz * 6 + (Math.random() - 0.5) * 2)
    if (blade) {
      const c = alongPath(metres, this.air.count(AIR.swept.bitsPerMetre, 'bits'), t.embers)
      t.embers = c.carry
      for (let i = 0; i < c.n; i++) this.air.bit(s.x, g + 0.15, s.z, -dz * (Math.random() - 0.5) * 6, 1.5 + Math.random() * 2, dx * (Math.random() - 0.5) * 6)
    }
  }

  // A shot bursting (or running out of range, `soft`): a ripple of bent air, a grass wave if it is near
  // the ground, dust, leaves and grass bits blown out.
  private airImpact(b: BendShot, x: number, y: number, z: number, soft: boolean): void {
    b.done = true
    if (this.airFar(x, z)) return
    const k = soft ? 0.5 : 1
    this.air.ripple(x, y, z, b.dir === 'neutral' ? 'blast' : 'gust', k)
    if (y - heightAt(x, z) < 2.5) {
      this.air.wave(x, z, 0.7 * k)
      this.air.burst(x, z, 4, Math.round(6 * k), Math.round(4 * k), Math.round(6 * k))
    }
  }

  // The escape gust and the air slam landing: a ring of bent air and a grass wave from your feet.
  private airBurst(x: number, z: number, kind: 'gust' | 'slam', k: number): void {
    if (this.airFar(x, z)) return
    this.air.ripple(x, heightAt(x, z) + 0.8, z, kind, k)
    this.air.wave(x, z, k)
    this.air.burst(x, z, kind === 'slam' ? 7 : 5, kind === 'slam' ? 12 : 8, kind === 'slam' ? 8 : 5, kind === 'slam' ? 14 : 8)
  }

  /** Further from the camera than earth particles are worth making. */
  private earthFar(x: number, z: number): boolean {
    const c = this.camera.position
    return (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) > EARTH.far * EARTH.far
  }

  /** Camera shake from an earth event at (x, z): full close to the player, fading with distance. */
  private earthShake(x: number, z: number, strength: number): void {
    // look plan Step 77.1: the birds overhead scatter from a big blow
    this.world.startle(x, z, Math.min(1, strength))
    const p = this.player()
    if (!p || !p.alive) return
    const k = shakeAt(strength, Math.hypot(p.x - x, p.z - z))
    if (k > 0) this.feel.addTrauma(k)
  }

  // An Earth combo cut connecting: the chop cracks the ground, the wide swing kicks up dust, the rising
  // cut flicks pebbles up, the slam bursts a ring of rock spikes round you with a big dust cloud.
  private earthConnect(f: Fighter, step: number): void {
    const kind = earthBladeFx(step)
    const fx = Math.sin(f.yaw)
    const fz = Math.cos(f.yaw)
    if (kind === 'crack') {
      const x = f.x + fx * EARTH.crack.ahead
      const z = f.z + fz * EARTH.crack.ahead
      const g = heightAt(x, z)
      this.earth.crack(x, z, EARTH.crack.size, f.yaw)
      this.earth.grit(x, g + 0.1, z, 8, 2, 3.5)
      this.earth.chunksAt(x, g + 0.1, z, 2, 0.12, 1.2, 3)
      this.earth.dustBurst(x, z, EARTH.dust.small, 0.7, 0.7)
      this.earthShake(x, z, 0.12)
    } else if (kind === 'dust') {
      const { puffs, arc, radius } = EARTH.sweepDust
      for (let i = 0; i < this.earth.count(puffs); i++) {
        const a = f.yaw + (i / Math.max(1, puffs - 1) - 0.5) * arc
        const x = f.x + Math.sin(a) * radius
        const z = f.z + Math.cos(a) * radius
        // kicked along the swing: sideways round the arc and outward
        const tx = Math.cos(a)
        const tz = -Math.sin(a)
        this.earth.puff(x, heightAt(x, z) + 0.2, z, Math.sin(a) * 1.5 - tx * 2.2, 0.5 + Math.random() * 0.6, Math.cos(a) * 1.5 - tz * 2.2, 0.9)
      }
    } else if (kind === 'pebbles') {
      const x = f.x + fx * EARTH.pebbles.ahead
      const z = f.z + fz * EARTH.pebbles.ahead
      const g = heightAt(x, z)
      // flicked up and forward with the blade
      this.earth.chunksAt(x, g + 0.15, z, Math.round(EARTH.pebbles.count / 3), 0.09, 1.2, 6, fx * 1.5, fz * 1.5)
      for (let i = 0; i < this.earth.count(EARTH.pebbles.count); i++) {
        this.smokeFx.grit(x + (Math.random() - 0.5) * 0.6, g + 0.15, z + (Math.random() - 0.5) * 0.6,
          fx * 2 + (Math.random() - 0.5) * 2, 5 + Math.random() * 3, fz * 2 + (Math.random() - 0.5) * 2, g)
      }
      this.earth.puff(x, g + 0.3, z, fx, 1.2, fz, 0.8)
    } else {
      const g = heightAt(f.x, f.z)
      this.earth.spikes(f.x, f.z)
      this.earth.crater(f.x, f.z, 2.4)
      this.earth.dustBurst(f.x, f.z, EARTH.dust.big, 1.6, 1.2)
      this.earth.chunksAt(f.x, g + 0.3, f.z, 6, 0.2, 3, 4)
      this.earth.grit(f.x, g + 0.2, f.z, 16, 4, 4)
    }
  }

  // A rock in flight: a thrown rock sheds a little grit; the rolling boulder throws dust and chips off
  // the ground behind it and presses the grass flat as it rolls.
  private earthTrail(b: BendShot, dt: number): void {
    const s = b.shot
    if (this.earthFar(s.x, s.z)) return
    const t = b.trail
    const metres = Math.hypot(s.vx, s.vz) * dt
    if (b.move.ground) {
      const g = heightAt(s.x, s.z)
      const d = alongPath(metres, this.earth.count(EARTH.boulder.dustPerMetre), t.smoke)
      t.smoke = d.carry
      const sp = Math.hypot(s.vx, s.vz) || 1
      for (let i = 0; i < d.n; i++) {
        this.earth.puff(s.x - (s.vx / sp) * b.move.radius, g + 0.15, s.z - (s.vz / sp) * b.move.radius,
          -s.vx * 0.1 + (Math.random() - 0.5) * 1.5, 0.4 + Math.random() * 0.5, -s.vz * 0.1 + (Math.random() - 0.5) * 1.5, 0.9)
      }
      const c = alongPath(metres, this.earth.count(EARTH.boulder.chipsPerMetre), t.embers)
      t.embers = c.carry
      for (let i = 0; i < c.n; i++) {
        this.smokeFx.grit(s.x, g + 0.1, s.z, (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 3, g)
      }
      t.wet = (t.wet ?? 0) + metres
      if (t.wet > 0.8) {
        t.wet = 0
        this.world.pressGrass(s.x, s.z, 1)
      }
    } else {
      const d = alongPath(metres, 0.6, t.smoke)
      t.smoke = d.carry
      for (let i = 0; i < d.n; i++) this.smokeFx.grit(s.x, s.y - b.move.radius * 0.5, s.z, s.vx * 0.2, -0.5, s.vz * 0.2, heightAt(s.x, s.z))
    }
  }

  // Where a rock lands: it breaks into chunks with dust; the rock drop leaves a crater and shakes the
  // ground; the boulder crumbles at the end of its roll.
  private earthImpact(b: BendShot, x: number, y: number, z: number): void {
    b.done = true
    const m = b.move
    const g = heightAt(x, z)
    const low = y - g < 1.2
    const big = b.dir === 'air'
    if (!this.earthFar(x, z)) {
      this.earth.chunksAt(x, y, z, big ? 12 : 8, m.radius * (big ? 0.42 : 0.4), big ? 4 : 3, big ? 5 : 3.5)
      this.earth.dustBurst(x, z, big ? EARTH.dust.big : EARTH.dust.medium, big ? 1.4 : 0.9, big ? 1.2 : 0.9)
      this.earth.grit(x, y, z, big ? 18 : 10, 3.5, 4)
      if (low) {
        if (big) this.earth.crater(x, z, 2.4 + m.blast * 0.8)
        else if (!m.ground) this.earth.crater(x, z, 0.9 + m.radius)
      }
    }
    this.earthShake(x, z, big ? 0.38 : 0.16)
  }

  private updateRisingWalls(dt: number): void {
    for (let i = this.risingWalls.length - 1; i >= 0; i--) {
      const w = this.risingWalls[i]
      w.t += dt
      let done = true
      for (const c of w.mesh.children) {
        const seg = c.userData.seg as number | undefined
        if (seg === undefined) continue
        const u = wallRise(w.t, seg)
        if (u < 1) done = false
        const top = c.userData.top as number
        c.position.y = top - (1 - u) * (top * 2 + 0.2)
      }
      if (done) this.risingWalls.splice(i, 1)
    }
  }

  /** Further from the camera than water particles are worth drawing. */
  private waterFar(x: number, z: number): boolean {
    const c = this.camera.position
    return (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) > WATER.far * WATER.far
  }

  // A water shot in flight: spray and falling drops off the blast, mist and a wet streak under the jet,
  // frost glints and cold mist off the ice spear.
  private waterTrail(b: BendShot, dt: number): void {
    const s = b.shot
    const t = b.trail
    const sp = Math.hypot(s.vx, s.vz) || 1
    if (b.dir === 'forward') {
      // the jet cuts a wet line along the ground under it (also out of sight: it lasts)
      t.wet = (t.wet ?? 0) + sp * dt
      if (t.wet >= WATER.trail.jetWet) {
        t.wet -= WATER.trail.jetWet
        const back = WATER.trail.jetWet * 0.5
        this.water.wetLine(s.x - (s.vx / sp) * back, s.z - (s.vz / sp) * back, WATER.trail.jetWet * 1.35, Math.atan2(s.vx, s.vz))
      }
    }
    if (this.waterFar(s.x, s.z)) return
    const r = b.move.radius
    const g = heightAt(s.x, s.z)
    if (b.dir === 'air') {
      const f = perFrame(this.water.count(WATER.trail.frost), dt, t.flames)
      t.flames = f.carry
      for (let i = 0; i < f.n; i++) {
        this.fx.glint(s.x + (Math.random() - 0.5) * r, s.y + (Math.random() - 0.5) * r, s.z + (Math.random() - 0.5) * r, -s.vx * 0.05, -0.3, -s.vz * 0.05, 0.3 + Math.random() * 0.2, 4 + Math.random() * 4)
      }
      const m = perFrame(this.water.count(5), dt, t.smoke)
      t.smoke = m.carry
      for (let i = 0; i < m.n; i++) this.smokeFx.mist(s.x, s.y, s.z, -s.vx * 0.03, -0.2, -s.vz * 0.03, 0.9, 10 + r * 20)
      return
    }
    const jet = b.dir === 'forward'
    const f = perFrame(this.water.count(WATER.trail.spray * (jet ? 0.6 : 1)), dt, t.flames)
    t.flames = f.carry
    for (let i = 0; i < f.n; i++) {
      this.fx.spray(s.x + (Math.random() - 0.5) * r, s.y + (Math.random() - 0.5) * r, s.z + (Math.random() - 0.5) * r,
        -s.vx * 0.1 + (Math.random() - 0.5) * 1.5, (Math.random() - 0.3) * 1.5, -s.vz * 0.1 + (Math.random() - 0.5) * 1.5, 0.3 + Math.random() * 0.2, (jet ? 7 : 9) + Math.random() * 7)
    }
    const m = perFrame(this.water.count(jet ? WATER.trail.mist : WATER.trail.mist * 0.4), dt, t.smoke)
    t.smoke = m.carry
    for (let i = 0; i < m.n; i++) this.smokeFx.mist(s.x - s.vx * 0.04, s.y, s.z - s.vz * 0.04, -s.vx * 0.03, 0.1, -s.vz * 0.03, 1 + Math.random() * 0.5, 14 + Math.random() * 10)
    if (!jet) {
      const d = perFrame(this.water.count(WATER.trail.drops), dt, t.embers)
      t.embers = d.carry
      for (let i = 0; i < d.n; i++) this.fx.droplet(s.x, s.y - r * 0.5, s.z, s.vx * 0.3 + (Math.random() - 0.5), -0.5, s.vz * 0.3 + (Math.random() - 0.5), g)
    }
  }

  // Where a water shot lands: a hard splash with spray, mist and a wet patch; the ice spear shatters.
  private waterImpact(b: BendShot, x: number, y: number, z: number): void {
    const m = b.move
    const g = heightAt(x, z)
    const low = y - g < 1.6
    const size = Math.max(0.8, m.radius / BENDS.water[b.dir].radius)
    if (this.waterFar(x, z)) {
      if (low) this.water.wetAt(x, z, 1.6 + size * 1.4)
      return
    }
    if (b.dir === 'air') {
      this.water.shatter(x, y, z, size, g)
      if (low) this.water.wetAt(x, z, 1.4)
    } else this.water.splash(x, y, z, b.dir === 'forward' ? size * 0.6 : size * 1.3, g, low)
  }

  // A water shot that flew its full range: it breaks up in spray and falling drops.
  private waterFizzle(b: BendShot): void {
    const s = b.shot
    if (this.waterFar(s.x, s.z)) return
    const g = heightAt(s.x, s.z)
    for (let i = 0; i < this.water.count(10); i++) {
      this.fx.spray(s.x, s.y, s.z, s.vx * 0.1 + (Math.random() - 0.5) * 2, Math.random() * 1.5, s.vz * 0.1 + (Math.random() - 0.5) * 2, 0.4, 10 + Math.random() * 8)
      this.fx.droplet(s.x, s.y, s.z, s.vx * 0.15 + (Math.random() - 0.5) * 2, Math.random() * 2, s.vz * 0.15 + (Math.random() - 0.5) * 2, g)
    }
    for (let i = 0; i < this.water.count(4); i++) this.smokeFx.mist(s.x, s.y, s.z, s.vx * 0.04, 0.2, s.vz * 0.04, 1.2, 18)
  }

  // A water hit on a fighter: water bursting off the armour.
  private waterHitBurst(v: Fighter, dx: number, dz: number): void {
    if (this.waterFar(v.x, v.z)) return
    const g = heightAt(v.x, v.z) + v.mv.y
    for (let i = 0; i < this.water.count(10); i++) {
      this.fx.spray(v.x - dx * 0.3, g + 1 + Math.random() * 0.5, v.z - dz * 0.3, dx * 2.5 + (Math.random() - 0.5) * 3, 0.5 + Math.random() * 2, dz * 2.5 + (Math.random() - 0.5) * 3, 0.4, 10 + Math.random() * 8)
    }
    for (let i = 0; i < this.water.count(8); i++) {
      this.fx.droplet(v.x, g + 1.1 + Math.random() * 0.4, v.z, dx * 2 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2, dz * 2 + (Math.random() - 0.5) * 3, g)
    }
  }

  // A soaked fighter: cloth darker and glossier while wet, drips falling off them (near the camera).
  // The colour change is a ratio on whatever colour the material has (rain may have darkened it too).
  private soakLook(f: Fighter, dt: number): void {
    const soak = f.alive ? soakLevel(f.soakT) : 0
    const mat = f.figure.bodyMat
    const was = (mat.userData.soakK as number | undefined) ?? 1
    const k = 1 - WATER.soak.darken * soak
    if (k !== was) {
      mat.color.multiplyScalar(k / was)
      const wasR = (mat.userData.soakR as number | undefined) ?? 1
      const r = 1 - WATER.soak.gloss * soak
      mat.roughness = (mat.roughness / wasR) * r
      mat.userData.soakK = k
      mat.userData.soakR = r
    }
    if (soak <= 0 || dt <= 0 || this.waterFar(f.x, f.z)) return
    const rate = dripRate(soak) * WATER.tierShare[this.water.quality]
    if (Math.random() < rate * dt) {
      const g = heightAt(f.x, f.z) + f.mv.y
      const a = Math.random() * Math.PI * 2
      const rr = 0.2 + Math.random() * 0.2
      this.fx.droplet(f.x + Math.cos(a) * rr, g + 0.5 + Math.random() * 0.9, f.z + Math.sin(a) * rr, 0, -0.5, 0, g, 3.5 + Math.random() * 2)
    }
  }

  // ---------------- Bending ----------------

  private bendMat(key: string, make: () => THREE.Material): THREE.Material {
    let m = this.bendMats.get(key)
    if (!m) {
      m = make()
      this.bendMats.set(key, m)
    }
    return m
  }

  // What a shot looks like, per element and move. Sizes follow the (charged) hit radius.
  private bendLook(f: Fighter, m: BendMove): THREE.Object3D {
    const r = m.radius
    const add = (color: number, opacity: number) =>
      this.bendMat(`b${color}-${opacity}`, () =>
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
      )
    const g = new THREE.Group()
    if (f.bendEl === 'fire') {
      // a boiling ball of flame (element look pass) in a ragged, dimmer shell of fire
      g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), this.bendMat('fireball', () => fireballMaterial(1, false))))
      g.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.45, 16, 12), this.bendMat('fireball-shell', () => fireballMaterial(0.55, true))))
    } else if (f.bendEl === 'water') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), add(0x48b4ff, 0.75))
      const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 10, 8), add(0xe8f8ff, 0.9))
      const stretch = m.pierce ? 5 : 2.2
      body.scale.set(1, 1, stretch)
      core.scale.set(1, 1, stretch)
      g.add(body, core)
    } else if (f.bendEl === 'earth') {
      // real rock (MASTER_PLAN 6.3): the scanned rock texture on a lumpy shape
      const rock = new THREE.Mesh(rockGeometry(r * 1.05, 1 + Math.floor(Math.random() * 50)), rockMaterial())
      rock.castShadow = true
      rock.scale.set(1, 0.9, 1.1)
      rock.userData.construct = 'bend-rock'
      g.add(rock)
    } else {
      // air (MASTER_PLAN 6.4): nearly invisible; the ripple, dust and grass show where it is
      g.add(airShotLook(m.pierce, r))
    }
    return g
  }

  private castBend(f: Fighter, dir: BendDir, power: number): void {
    if (f.role === 'player' && !this.pairBend) noteAction(this.tac, 'cast')
    const base = BENDS[f.bendEl][dir]
    const m = charged(base, power)
    // a one-on-one (construct-look.ts): a thrown rock is bigger, and the ONE radius is both what is drawn and
    // what hits, for the player and the foe alike
    let out = 0
    if (f.bendEl === 'earth' && m.kind === 'projectile') {
      const r = rockRadius(m.radius)
      out = r - m.radius
      m.radius = r
    }
    const hero = f.role === 'player'
    f.bendCd = m.cooldown * (hero ? 1 : 2.5)
    f.cast = KATA[f.bendEl][dir]
    f.castFaceT = 0.45
    f.castLead = m.kind === 'projectile' ? m.windup : 0.05
    if (hero || Math.random() < 0.4) {
      // element sounds (MASTER_PLAN 4.4): the cast; the flight and landing follow in fireBend / bendImpact
      this.audio.elementCues(ELEMENT_SFX[f.bendEl][dir].cast, shotSize(m.radius, m.blast, base), hero ? undefined : this.soundAt(f))
    }
    const yaw = hero ? this.camYaw : f.yaw
    if (hero) f.yaw = yaw
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    if (m.kind === 'projectile') {
      let rock: THREE.Mesh | null = null
      if (f.bendEl === 'earth' && m.windup > 0.2 && !m.ground) {
        // Earth bending: a rock tears up out of the ground in front of you, then you throw it.
        rock = new THREE.Mesh(rockGeometry(m.radius * 1.05, 1 + Math.floor(Math.random() * 50)), rockMaterial())
        rock.castShadow = true
        rock.userData.construct = 'bend-rock'
        const rx = f.x + fx * (1.2 + out)
        const rz = f.z + fz * (1.2 + out)
        rock.position.set(rx, heightAt(rx, rz) - m.radius, rz)
        this.scene.add(rock)
        // a stomp tears it out of the ground (MASTER_PLAN 6.3): a crater, chips and dust where it was
        if (!this.earthFar(rx, rz)) {
          this.earth.crater(rx, rz, 1.1 + m.radius * 1.2)
          this.earth.grit(rx, heightAt(rx, rz) + 0.1, rz, 10, 2.5, 4)
          this.earth.chunksAt(rx, heightAt(rx, rz) + 0.15, rz, 3, 0.14, 1.5, 3)
          this.earth.dustBurst(rx, rz, EARTH.dust.small, 0.8, 0.8)
        }
      }
      if (f.bendEl === 'water' && dir === 'neutral' && !this.waterFar(f.x, f.z)) {
        // water drawn up out of the ground and the air into the hands before the throw
        this.water.gather(f.x + fx * 0.8, heightAt(f.x, f.z) + f.mv.y + 1.35, f.z + fz * 0.8, m.windup)
      }
      this.pendingBends.push({ f, move: m, dir, t: m.windup, yaw, rock, out })
    } else if (m.kind === 'ring') {
      this.areaBend(f, f.x, f.z, m)
      if (f.bendEl === 'fire') {
        // a stomp, both fists down: a ring of flame rolls out along the ground (MASTER_PLAN 6.1)
        const g = heightAt(f.x, f.z)
        this.fire.ring(f.x, f.z, g, 'ground', m.area)
        this.fire.flash(f.x, g + 0.8, f.z, FIRE.light.flash * 0.8)
        for (let i = 0; i < this.fire.count(10); i++) this.smokeFx.smoke(f.x + (Math.random() - 0.5), g + 0.2, f.z + (Math.random() - 0.5), (Math.random() - 0.5) * 3, 0.6, (Math.random() - 0.5) * 3, 1.1, 22, 0.55)
      } else if (f.bendEl === 'water') {
        // both arms lift a wave that rolls out all round, tallest in front (MASTER_PLAN 6.2)
        this.water.wave(f.x, f.z, yaw, 'tidal', m.area + 0.5)
        const g = heightAt(f.x, f.z)
        for (let i = 0; i < this.water.count(8); i++) this.smokeFx.mist(f.x + (Math.random() - 0.5) * 1.5, g + 0.4, f.z + (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2, 1.4, 26)
      } else {
        this.spawnPulse(f.x, f.z, f.bendEl, 2 + m.area * 1.5, 0.45)
        this.fx.cast(f.bendEl, f.x, f.z, yaw)
      }
      if (hero) this.feel.addTrauma(0.2)
    } else if (m.kind === 'wall') {
      this.castBulwark(f, fx, fz)
    } else if (m.kind === 'escape') {
      f.kx -= fx * m.launchBack
      f.kz -= fz * m.launchBack
      launchUp(f.mv, m.launchUp)
      this.areaBend(f, f.x, f.z, m)
      if (f.bendEl === 'air') this.airBurst(f.x, f.z, 'gust', 0.7)
      else this.spawnPulse(f.x, f.z, f.bendEl, 3, 0.35)
    } else if (m.kind === 'slam') {
      stopFlight(f.mv)
      f.mv.vy = -BEND_TUNING.slamSpeed
      f.slam = m
    }
  }

  private fireBend(p: PendingBend): void {
    const { f, move: m } = p
    if (!f.alive) {
      p.rock?.removeFromParent()
      return
    }
    const fx = Math.sin(p.yaw)
    const fz = Math.cos(p.yaw)
    const high = p.dir === 'air' && f.bendEl === 'earth' ? 2.5 : 0
    const base = BENDS[f.bendEl][p.dir]
    const size = shotSize(m.radius, m.blast, base)
    const fly = ELEMENT_SFX[f.bendEl][p.dir].fly
    if (fly && (f.role === 'player' || Math.random() < 0.4)) this.audio.elementCues(fly, size, f.role === 'player' ? undefined : this.soundAt(f))
    for (let i = 0; i < m.count; i++) {
      const fan = (i - (m.count - 1) / 2) * m.spread
      const sx = p.rock && i === 0 ? p.rock.position.x : f.x + fx * (0.8 + p.out)
      const sz = p.rock && i === 0 ? p.rock.position.z : f.z + fz * (0.8 + p.out)
      const sy = p.rock && i === 0 ? p.rock.position.y : heightAt(f.x, f.z) + f.mv.y + 1.35 + high
      const shot = launchShot(m, sx, sy, sz, p.yaw, fan)
      // Thrown rocks fly with a little lift so they arc.
      if (f.bendEl === 'earth' && m.gravity > 0 && p.dir !== 'air') shot.vy = 3
      const mesh: THREE.Object3D = p.rock && i === 0 ? p.rock : f.bendEl === 'water' ? this.water.shotLook(p.dir, m.radius) : this.bendLook(f, m)
      if (!(p.rock && i === 0)) this.scene.add(mesh)
      mesh.position.set(shot.x, shot.y, shot.z)
      mesh.rotation.y = Math.atan2(shot.vx, shot.vz)
      this.bendShots.push({ shot, move: m, owner: f, mesh, hit: new Set(), spin: 0, dir: p.dir, size, trail: { flames: 0, smoke: 0, embers: 0, light: i === (m.count - 1) / 2 || m.count === 1 ? -1 : -2, wet: 0 }, done: false })
    }
  }

  private updateBends(dt: number): void {
    for (let i = this.pendingBends.length - 1; i >= 0; i--) {
      const p = this.pendingBends[i]
      p.t -= dt
      if (p.rock) {
        // The rock rises to chest height during the wind-up.
        const u = 1 - Math.max(0, p.t) / Math.max(0.01, p.move.windup)
        p.rock.position.y = heightAt(p.rock.position.x, p.rock.position.z) - p.move.radius + (1.4 + p.move.radius) * u * (2 - u)
        p.rock.rotation.x += dt * 3
      }
      if (p.t <= 0) {
        this.pendingBends.splice(i, 1)
        this.fireBend(p)
      }
    }
    for (let i = this.bendShots.length - 1; i >= 0; i--) {
      const b = this.bendShots[i]
      const s = b.shot
      stepShot(s, dt, heightAt)
      b.spin += dt
      b.mesh.position.set(s.x, s.y, s.z)
      if (b.owner.bendEl === 'earth') {
        b.mesh.rotation.x += dt * (b.move.ground ? 9 : 5)
        if (s.alive) this.earthTrail(b, dt)
      }
      else if (b.owner.bendEl === 'air') {
        if (!b.move.pierce) b.mesh.rotation.z += dt * 14
        if (s.alive) this.airTrail(b, dt)
      }
      else if (b.owner.bendEl === 'fire') {
        b.mesh.scale.setScalar(1 + Math.sin(b.spin * 30) * 0.08)
        if (s.alive) this.fireTrail(b, dt)
      } else if (b.owner.bendEl === 'water') {
        if (b.dir === 'air') {
          // the ice spear points where it flies
          b.mesh.rotation.x = Math.atan2(-s.vy, Math.hypot(s.vx, s.vz))
        } else if (b.dir === 'neutral') {
          // the blast's water wobbles as it flies
          const w = Math.sin(b.spin * 22) * 0.07
          b.mesh.scale.set(1 + w, 1 - w, 1 + w * 0.5)
        }
        if (s.alive) this.waterTrail(b, dt)
      }
      if (s.alive) this.bendHits(b)
      if (s.landed) this.bendImpact(b, s.x, s.z, null)
      else if (!s.alive && b.owner.bendEl === 'fire' && b.hit.size === 0 && !b.done) this.fireFizzle(b)
      else if (!s.alive && b.owner.bendEl === 'water' && !b.done && (b.move.pierce || b.hit.size === 0)) this.waterFizzle(b)
      else if (!s.alive && b.owner.bendEl === 'earth' && !b.done) this.earthImpact(b, s.x, Math.max(s.y, heightAt(s.x, s.z) + 0.4), s.z)
      else if (!s.alive && b.owner.bendEl === 'air' && !b.done) this.airImpact(b, s.x, s.y, s.z, true)
      if (!s.alive) {
        // a glancing shot's look now belongs to the glance, which frees it
        if (!b.glanced) this.freeBendLook(b.mesh)
        this.bendShots.splice(i, 1)
      }
    }
  }

  private freeBendLook(mesh: THREE.Object3D): void {
    mesh.removeFromParent()
    mesh.traverse((o: THREE.Object3D) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.geometry.dispose()
    })
  }

  /**
   * Tim 13 Dec: if the blow just dealt through hurtFighter met a block or parry, the shot that carried it glances off
   * the guard (deflect.ts): its look is handed to `glances` and true is returned, so the caller skips its burst.
   */
  private glanceOff(obj: THREE.Object3D | null, el: ElementId, x: number, y: number, z: number, vx: number, vz: number,
    victim: { x: number; z: number }, done?: (o: THREE.Object3D) => void): boolean {
    const g = this.lastGuard
    this.lastGuard = 'none'
    if (g !== 'blocked' && g !== 'parried') return false
    const gi: GlanceIn = { obj, el, x, y, z, vx, vz, bx: victim.x, bz: victim.z, parried: g === 'parried', done }
    this.glances.add(gi)
    return true
  }

  private bendHits(b: BendShot): void {
    const s = b.shot
    const m = b.move
    const owner = b.owner
    // a wall the player raised stands in its way
    if (this.openBend && this.foe(owner.faction, this.element) && s.y - heightAt(s.x, s.z) < 2.6 && this.openBend.sheltered(s.x, s.z, s.x - s.vx * 0.03, s.z - s.vz * 0.03, m.damage)) {
      s.alive = false
      this.bendImpact(b, s.x, s.z, null)
      return
    }
    for (const other of this.fighters) {
      if (!other.alive || !this.foe(other.faction, owner.faction) || b.hit.has(other.id)) continue
      const d = Math.hypot(other.x - s.x, other.z - s.z)
      if (d > m.radius + other.radius || Math.abs(s.y - (heightAt(other.x, other.z) + other.mv.y + 1)) > 1.1 + m.radius) continue
      b.hit.add(other.id)
      this.iceHit = owner.bendEl === 'water' && b.dir === 'air'
      this.lastGuard = 'none'
      this.bendHurt(owner, other, m, s)
      this.iceHit = false
      // a guard turns it aside: it glances off instead of bursting
      if (other.role === 'player' && this.tacDeflect && (this.lastGuard as string) === 'parried') {
        // tactical: a Perfect Deflect sends the shot back at whoever threw it
        this.tacDeflect = false
        b.owner = other
        b.hit.clear()
        b.hit.add(other.id)
        s.vx = -s.vx
        s.vz = -s.vz
        s.vy = Math.max(0, s.vy)
        continue
      }
      this.tacDeflect = false
      if (this.glanceOff(b.mesh, owner.bendEl, s.x, s.y, s.z, s.vx, s.vz, other, (o) => this.freeBendLook(o))) {
        s.alive = false
        b.done = true
        b.glanced = true
        return
      }
      if (!m.pierce) {
        s.alive = false
        this.bendImpact(b, s.x, s.z, other)
        return
      }
    }
    // the horde (10.7): a shot stops in the first soldier it meets, unless it pierces
    const h = this.horde
    if (h && this.onBandSide(owner)) {
      let first = -1
      let firstD = Infinity
      eachNear(h, s.x, s.z, m.radius + 0.6, (i) => {
        if (b.hit.has(HORDE_ID + i)) return
        const d = Math.hypot(h.x[i] - s.x, h.z[i] - s.z)
        if (d > m.radius + 0.45 || Math.abs(s.y - (heightAt(h.x[i], h.z[i]) + 1)) > 1.1 + m.radius) return
        if (d < firstD) {
          firstD = d
          first = i
        }
      })
      if (first >= 0) {
        b.hit.add(HORDE_ID + first)
        if (hurtHorde(h, first, m.damage * this.mightFor(owner, null, true), s.x - s.vx * 0.05, s.z - s.vz * 0.05, 6)) this.hordeFell(owner, 1)
        if (!m.pierce) {
          s.alive = false
          this.bendImpact(b, s.x, s.z, null)
          return
        }
      }
    }
    for (const st of this.structures) {
      if (!st.alive || !this.foe(st.faction, owner.faction) || s.y - heightAt(st.x, st.z) > this.structTop(st)) continue
      const sp = this.structSpot(st, s.x, s.z)
      if (Math.hypot(sp.x - s.x, sp.z - s.z) > m.radius + st.radius) continue
      this.withDamage(owner, m.damage, () => this.hurtStructure(st, owner))
      s.alive = false
      this.bendImpact(b, s.x, s.z, null)
      return
    }
    for (const id of ORDER) {
      if (!this.foe(id, owner.faction) || !this.coreState[id].alive) continue
      const c = LAYOUTS[id]
      if (Math.hypot(c.x - s.x, c.z - s.z) > m.radius + 1.7) continue
      this.withDamage(owner, m.damage, () => this.hurtCore(id, owner))
      s.alive = false
      this.bendImpact(b, s.x, s.z, null)
      return
    }
  }

  // Explosions on impact (fireball, meteor, rock, ice spear), plus the hit flash.
  private bendImpact(b: BendShot, x: number, z: number, direct: Fighter | null): void {
    b.done = true
    const m = b.move
    const y = Math.max(heightAt(x, z) + 0.3, b.shot.y)
    this.audio.elementCues(landCues(b.owner.faction, b.dir, this.world.wetAt(x, z)), b.size, { x, y, z })
    if (b.owner.bendEl === 'fire') this.fireImpact(b, x, y, z)
    else if (b.owner.faction === 'water') this.waterImpact(b, x, y, z)
    else if (b.owner.faction === 'earth') this.earthImpact(b, x, y, z)
    else this.airImpact(b, x, y, z, false)
    this.world.ripple(x, z, RIPPLES.shot)
    blast(b.owner.bendEl, x, y, z, b.size * (m.blast > 0 ? 1.1 : 0.7)) // Tim 13 Dec: element blasts (impact-visuals.ts)
    if (b.owner.role === 'player' && (b.owner.bendEl === 'fire' || b.owner.bendEl === 'water' || b.owner.bendEl === 'earth' || b.owner.bendEl === 'air')) blastShakeFor(blastShake(b.owner.bendEl, b.size * (m.blast > 0 ? 1.1 : 0.7)))
    if (m.blast <= 0) return
    this.iceHit = b.owner.bendEl === 'water' && b.dir === 'air'
    for (const other of this.fighters) {
      if (!other.alive || other === direct || !this.foe(other.faction, b.owner.faction)) continue
      if (Math.hypot(other.x - x, other.z - z) > m.blast + other.radius) continue
      this.bendHurt(b.owner, other, { ...m, damage: m.damage * 0.6 }, { x, z })
    }
    this.hordeArea(b.owner, x, z, m.blast, m.damage * 0.6)
    this.iceHit = false
    if (b.owner.role === 'player') this.feel.addTrauma(0.15)
  }

  // Everyone of another side within the move's area around (x, z).
  private areaBend(f: Fighter, x: number, z: number, m: BendMove): void {
    for (const other of this.fighters) {
      if (!other.alive || !this.foe(other.faction, f.faction)) continue
      if (Math.hypot(other.x - x, other.z - z) > m.area + other.radius) continue
      this.bendHurt(f, other, m, { x, z })
    }
    this.hordeArea(f, x, z, m.area, m.damage)
  }

  private bendHurt(owner: Fighter, victim: Fighter, m: BendMove, from: { x: number; z: number }): void {
    const strike = strikeFor(owner.bendEl, owner.damage * m.damage, false)
    strike.knock = m.knock
    strike.burn = m.burn > 0 ? strike.burn * m.burn : 0
    strike.slow = m.slow > 0 ? Math.max(strike.slow, 2.3) * m.slow : 0
    if (m.damage <= 0) return
    this.mightOn++
    this.hurtFighter(victim, owner, resist(victim.faction, strike), from)
    this.mightOn--
    if (owner.role === 'player') this.commandAllies({ kind: 'unit', id: victim.id })
  }

  // Structures and cores read the attacker's damage; scale it for one bending hit.
  private withDamage(f: Fighter, mult: number, fn: () => void): void {
    const base = f.damage
    f.damage = base * mult
    fn()
    f.damage = base
  }

  private botBend(f: Fighter, dt: number): void {
    f.bendThinkT -= dt
    const pace = this.paceOf(f)
    if (pace?.tell === 0) f.bendThinkT = 0 // shown long enough: now it goes
    if (f.bendThinkT > 0 || f.bendCd > 0 || !f.mv.grounded || (pace && pace.tell !== 0 && !mayAttack(pace, 'element'))) return
    const sk = this.skillOf(f)
    f.bendThinkT = sk.bendThink * (0.8 + Math.random() * 0.4)
    let target: Fighter | null = null
    let best = sk.bendRange
    for (const other of this.fighters) {
      if (!other.alive || !this.foe(other.faction, f.faction)) continue
      const d = Math.hypot(other.x - f.x, other.z - f.z)
      if (d < best) {
        best = d
        target = other
      }
    }
    if (!target) {
      if (pace) pace.tell = -1
      return
    }
    if (pace && pace.tell < 0) {
      this.addTell(f, showElement(pace), 'heavy')
      return
    }
    // the Trial's foe throws an element move only while measuring, from range, and seldom (a wall to block is always fine)
    const beat = this.trialBeat && f === this.duelFoe ? this.trialBeat : null
    if (beat && !beatElement(beat, best)) {
      if (f.kitCd <= 0 && this.kit.live() < BOT_KIT.live && botKit(f.bendEl, best, f.hp / f.maxHp, Math.random()) === 'wall') this.botKit(f, target, 'wall')
      return
    }
    if (beat) {
      // counted (and the next one held back) only when a move really went off: every move sets bendCd
      const cd = f.bendCd
      this.botBendAt(f, target, best)
      if (f.bendCd > cd) {
        elementThrown(beat, Math.random)
        this.trialStats.elements++
      }
      return
    }
    if (pace) attackBegan(pace, 'element')
    this.botBendAt(f, target, best)
  }

  private botBendAt(f: Fighter, target: Fighter, best: number): void {
    // the warlord's War Slam when a foe is close (9.4 extra)
    if (f.legion === 'warlord' && this.startWarSlam(f, best)) return
    // a skill move (8.9): heal or armour up when hurt, a wall when pressed close, the control move in its band.
    // Of the Hollow Legion only the warlord has them (9.4): a horde with walls and Ice Prisons would bury the heroes.
    // its own wall has stood a while and they are in front of it: now and then it is sent off
    if (this.kit.wallUp(f.id) > 1.2 && best > 3 && best < 11 && Math.random() < 0.35 && this.botKit(f, target, 'wall')) return
    if (f.kitCd <= 0 && this.kit.live() < BOT_KIT.live && (!f.legion || f.legion === 'warlord')) {
      let move = botKit(f.bendEl, best, f.hp / f.maxHp, Math.random())
      // how readily it goes behind a wall is its element's own (fight-style.ts)
      if (move === 'wall' || (best < 6 && (move !== 'utility' || (f.bendEl === 'earth' && Math.random() < 0.5)))) {
        if (wantsWall(f.bendEl, f.hp / f.maxHp, Math.random())) move = 'wall'
        else if (move === 'wall') move = null
      }
      if (move && this.botKit(f, target, move)) return
    }
    // an element technique when one is ready and suits the distance (MASTER_PLAN 8.5)
    // the Harmonist ally (9.3) takes the element that suits the distance (9.5 pickBotStance)
    if (f.hero === 'harmonist') f.bendEl = harmonyMove(pickBotStance(best, Math.random())).el
    if (f.techCd <= 0 && this.tech.live() < BOT_TECH.live) {
      const id = botTechnique(f.bendEl, best, Math.random())
      if (id) {
        this.botTechnique(f, target, id)
        return
      }
    }
    const choice = botBendChoice(best, Math.random(), !!f.figure.anim)
    if (!choice) return
    // Earth soldiers do not raise walls; they throw instead.
    const dir = f.bendEl === 'earth' && choice.dir === 'back' ? 'neutral' : choice.dir
    f.yaw = Math.atan2(target.x - f.x, target.z - f.z)
    this.castBend(f, dir, choice.power)
  }

  /** A bot's skill move (8.9): faces its target and goes through the kit like the player's. False if it had no target. */
  private botKit(f: Fighter, target: Fighter, move: BotKitMove): boolean {
    // Duel: a wall hurts whoever touches it, so the opening grace holds for walls put up in defence too
    if (!graceOver(this.paceOf(f))) return false
    const el = f.bendEl
    f.yaw = Math.atan2(target.x - f.x, target.z - f.z)
    // (a wall it already has standing goes at them)
    if (move === 'wall' && this.kit.wallUp(f.id) >= 0) this.kit.launchWall(f, f.yaw)
    else if (move === 'wall') this.kit.wall(f, el, f.yaw)
    else if (move === 'control') {
      if (!this.kit.control(f, el, f.yaw, true)) {
        f.kitCd = 1
        return false
      }
    } else this.kit.utility(f, el, f.yaw)
    const clip = kitClip(move, el)
    if (clip) {
      f.cast = clip
      f.castLead = move === 'control' && el === 'fire' ? TECH.lead.cannon : 0.1
    }
    f.castFaceT = move === 'control' && el === 'fire' ? KIT.lightning.windup + 0.2 : 0.5
    f.bendCd = Math.max(f.bendCd, KIT.busy[move])
    const pace = this.skillOf(f).bendThink / SKILL.samurai.bendThink
    f.kitCd = botKitWait(!!f.figure.anim, pace, Math.random())
    this.botKits++
    return true
  }

  /** A bot's element technique: faces its target, plays the karate clip, and the runner times the move. */
  private botTechnique(f: Fighter, target: Fighter, id: TechId): void {
    f.yaw = Math.atan2(target.x - f.x, target.z - f.z)
    f.cast = TECH.clip[id]
    f.castLead = TECH.lead[id]
    f.castFaceT = TECH.busy[id] + 0.15
    f.bendCd = Math.max(f.bendCd, TECH.busy[id])
    // the enemy skill sets the pace: slower for Recruit, quicker for Shogun
    const pace = this.skillOf(f).bendThink / SKILL.samurai.bendThink
    f.techCd = botTechWait(!!f.figure.anim, pace, Math.random())
    this.botTechs++
    this.tech.start(f as TechUnit, id, f.yaw)
  }

  private updateChargeOrb(player: Fighter | undefined): void {
    const on = !!player && player.alive && player.strike.charging
    if (!on) {
      if (this.chargeOrb) this.chargeOrb.visible = false
      return
    }
    if (!this.chargeOrb) {
      this.chargeOrb = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }),
      )
      this.scene.add(this.chargeOrb)
    }
    const p = player!
    const u = Math.min(1, Math.max(0, (p.strike.heldT - BEND_TUNING.tapMax) / BEND_TUNING.chargeFull))
    const orb = this.chargeOrb
    orb.visible = true
    ;(orb.material as THREE.MeshBasicMaterial).color.setHex(ELEMENTS[p.faction].accent)
    orb.scale.setScalar(0.6 + 1.4 * u + Math.sin(performance.now() / 60) * 0.06 * (1 + u))
    orb.position.set(p.x + Math.sin(p.yaw) * 0.55, heightAt(p.x, p.z) + p.mv.y + 1.25, p.z + Math.cos(p.yaw) * 0.55)
  }

  private clearBends(): void {
    for (const b of this.bendShots) b.mesh.removeFromParent()
    for (const p of this.pendingBends) p.rock?.removeFromParent()
    this.bendShots = []
    this.pendingBends = []
    if (this.chargeOrb) this.chargeOrb.visible = false
    this.pillar.clear()
  }

  // ---------------- Bend-flight look ----------------

  private ensureFlyProps(f: Fighter): NonNullable<typeof this.flyProps> {
    if (this.flyProps && this.flyProps.owner === f) return this.flyProps
    if (this.flyProps) {
      for (const m of [...this.flyProps.flames, this.flyProps.spout]) m.removeFromParent()
    }
    const add = (color: number, opacity: number) =>
      this.bendMat(`b${color}-${opacity}`, () =>
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
      )
    // Fire: a cone of flame per hand and foot, tip pointing away along the thrust.
    const flameGeo = new THREE.ConeGeometry(0.11, 0.75, 10, 1, true)
    flameGeo.translate(0, 0.375, 0) // wide base at the hand / foot, tip along +y (then turned to the thrust)
    const flames: THREE.Mesh[] = []
    for (let i = 0; i < 4; i++) {
      const outer = new THREE.Mesh(flameGeo, add(0xff5a14, 0.75))
      const inner = new THREE.Mesh(flameGeo, add(0xfff0b0, 0.9))
      inner.scale.set(0.5, 0.6, 0.5)
      outer.add(inner)
      outer.visible = false
      this.scene.add(outer)
      flames.push(outer)
    }
    // Water: a column of water from the ground up to the feet (unit height, scaled each frame).
    const spoutGeo = new THREE.CylinderGeometry(0.42, 0.85, 1, 18, 6, true)
    spoutGeo.translate(0, 0.5, 0)
    const spout = new THREE.Mesh(
      spoutGeo,
      this.bendMat('spout', () =>
        new THREE.MeshStandardMaterial({
          color: 0x2f8fd8,
          emissive: 0x0a3a66,
          transparent: true,
          opacity: 0.72,
          roughness: 0.08,
          metalness: 0.1,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    )
    spout.visible = false
    this.scene.add(spout)
    // Earth: a slab of rock to ride, long along the direction of travel.
    const slab = this.pillar.slab
    const bones: THREE.Object3D[] = []
    const root = f.figure.anim?.root
    for (const n of ['hand_l', 'hand_r', 'foot_l', 'foot_r']) {
      const b = root?.getObjectByName(n)
      if (b) bones.push(b)
    }
    this.flyProps = { flames, spout, slab, bones, owner: f }
    return this.flyProps
  }

  private startFlightFx(f: Fighter): void {
    const kind = FLIGHT[f.faction].kind
    this.audio.elementCues(FLIGHT_SFX[kind].start)
    this.fx.cast(f.faction, f.x, f.z, f.yaw)
    this.feel.addTrauma(kind === 'surf' ? 0.25 : 0.12)
    if (kind === 'surf') {
      // Earth launch: a stone pillar punches up under your feet and throws you into the air.
      this.world.pressGrass(f.x, f.z, 1)
      this.pillar.launch(f.id, f.x, f.z, pillarHeight(f.mv.y, f.mv.vy, FLIGHT.earth.vyAccel), f.mv.vx, f.mv.vz)
      this.pillar.tear(f.x, f.z)
    }
  }

  /** Footprints while walking and drag marks while sliding, for fighters near the camera (MASTER_PLAN 3.4). */
  // One footstep / landing / roll sound for a fighter on the ground under them (MASTER_PLAN 4.2).
  private footstep(f: Fighter, pace: Pace, x = f.x, z = f.z): void {
    const mine = f.role === 'player'
    const surface = footSurface(x, z, (px, pz) => this.world.wetAt(px, pz))
    const fs = footSound(surface, pace, mine, this.weather === 'rain')
    this.audio.footstep(fs, mine ? undefined : { x, y: heightAt(x, z) + 0.1, z })
    if (pace === 'sprint' && stepPuff(surface, this.weather === 'rain') === 'splash') this.sprintPuff(f, x, z, surface, SPRINT_FX.steps)
    if (pace === 'run' || pace === 'sprint') this.footKick(pace, f, 0.6, x, z, -f.mv.vx, -f.mv.vz, surface)
    else if (pace === 'roll') this.footKick('roll', f, 0.6, x, z, f.mv.vx, f.mv.vz, surface)
  }

  /** A boot throws up what it stands on, along (dx, dz) (foot-kick.ts), where the camera is near enough to see it. */
  private footKick(kind: KickKind, f: Fighter, strength: number, x: number, z: number, dx: number, dz: number, surface?: Surface): void {
    const cam = this.camera.position
    if ((x - cam.x) ** 2 + (z - cam.z) ** 2 > KICK.near * KICK.near) return
    // from the lower boot of a captain; anyone else's from under them
    const anim = f.figure.anim
    if (kind !== 'land' && kind !== 'fall' && kind !== 'roll' && anim?.root.visible && !anim.animator.lite) {
      let low = Infinity
      for (const b of anim.animator.touching().boots) {
        const p = this.contactAt.setFromMatrixPosition(b.ball.matrixWorld)
        if (p.y < low && Math.hypot(p.x - f.x, p.z - f.z) < 1.4) {
          low = p.y
          x = p.x
          z = p.z
        }
      }
    }
    const on = groundOf(surface ?? footSurface(x, z, (a, b) => this.world.wetAt(a, b)), currentMap().court?.stone ?? null, pavedAt(x, z), this.weather === 'rain')
    if (on === 'none') return
    const l = Math.hypot(dx, dz)
    this.kicks.kick(kind, on, strength, x, surfaceAt(x, z), z, l > 0.01 ? dx / l : 0, l > 0.01 ? dz / l : 0, groundTintAt(x, z, this.kickTint))
  }

  /** Feet that dig in: a dead stop or a sharp turn, a landing, a body going down. `dt`: the match's time. */
  private stepStance(f: Fighter, vx: number, vz: number, skidding: boolean, dt: number): void {
    let s = this.stances.get(f)
    if (!s) this.stances.set(f, (s = makeStance()))
    if (dt <= 0) return
    const lying = f.alive ? f.downT >= REACT.down.fall * 0.85 && f.downT < REACT.down.fall + REACT.down.lie : f.deadT > 0.5
    if (lying && !s.down && f.mv.y < 0.3) this.footKick('fall', f, 0.7, f.x, f.z, 0, 0)
    s.down = lying
    if (!f.alive) return
    // (a jump of place, not a run)
    if (Math.hypot(vx, vz) > 25) vx = vz = s.vx = s.vz = 0
    const firm = f.mv.grounded && !f.mv.flying && !skidding && f.downT < 0 && !isDashing(f.mv)
    const dig = stepPivot(s, vx, vz, firm, dt)
    if (dig > 0) {
      this.footKick('pivot', f, dig, f.x, f.z, s.vx, s.vz)
      s.vx = vx
      s.vz = vz
    }
    const hard = stepLanding(s, f.mv.y, f.mv.grounded)
    if (hard > 0) this.footKick('land', f, hard, f.x, f.z, 0, 0)
  }

  /** Look plan Step 36: dust (or a splash) kicked up behind a sprinting foot, near the camera, not on Low. */
  // ---------------- Step 42: vaulting low obstacles ----------------
  private vault: { t: number; dur: number; fromX: number; fromZ: number; toX: number; toZ: number; top: number; lift: number } | null = null
  private vaults = 0
  private wallHits = 0
  private streakAcc = 0
  private bodyPts = new Float32Array(BODY_MAX * 2)
  private bodyN = 0
  private camAssist: CamAssist = 'off'
  private seeOff = false // test hook seeThrough(false)
  private seeForce = false // test hook seeThrough(true, true): keep the cut with a fixed camera (pictures)
  private aheadX = 0
  private aheadZ = 0
  private landings: Record<LandKind, number> = { soft: 0, hard: 0, roll: 0, runout: 0, heavy: 0 }

  /** Step 45: a fighter knocked back into a wall, rock or tree hits it: the knockback stops there, a short
   *  slam (stun and a flinch from behind), dust and grit, a crack at the foot of stone, a thud, a shake near. */
  private wallHit(f: Fighter, circles: readonly Circle[]): void {
    if (f.wallCd > 0 || !f.alive || Math.hypot(f.kx, f.kz) < IMPACT.minSpeed) return
    const k = slideVelocity(f.x, f.z, f.kx, f.kz, f.radius, circles)
    const hit = wallImpact(f.kx, f.kz, k.vx, k.vz)
    if (!hit) return
    ;[f.kx, f.kz] = stripInto(f.kx, f.kz, hit.nx, hit.nz)
    f.wallCd = IMPACT.cool
    const lv = impactLevel(hit.speed)
    f.stunT = Math.max(f.stunT, slamStun(lv))
    f.hitSideV = 'back'
    f.hitsN++
    f.hitT = 0
    this.wallHits++
    const wx = f.x - hit.nx * (f.radius + 0.15)
    const wz = f.z - hit.nz * (f.radius + 0.15)
    let stone = false
    let best = Infinity
    for (const c of circles) {
      const d = Math.hypot(c.x - wx, c.z - wz) - c.r
      if (d < best) {
        best = d
        stone = c.r >= IMPACT.stoneFrom
      }
    }
    if (stone) this.earth.crack(wx, wz, IMPACT.crack * (0.5 + 0.5 * lv), Math.atan2(hit.nx, hit.nz))
    this.earth.dustBurst(wx, wz, Math.round(IMPACT.dust * (0.4 + 0.6 * lv)), 1.2, 1)
    this.earth.grit(wx, 1 + heightAt(wx, wz), wz, Math.round(IMPACT.grit * (0.5 + 0.5 * lv)), 3)
    this.audio.hit(f.role === 'player' ? undefined : this.soundAt(f))
    const p = this.player()
    const shake = p ? shakeFor(lv, Math.hypot(p.x - f.x, p.z - f.z)) : 0
    if (shake > 0) this.feel.addTrauma(shake)
  }
  private slideFxT = 0
  private slides = 0

  /** Step 44: spray off the ground while the player slides (dust, grass bits, water on wet ground). */
  private slideSpray(f: Fighter, dt: number): void {
    const mv = f.mv
    if (mv.charging) return // Tim 14 Dec: a charge has its own look (element-charge-run.ts)
    if (mv.slid) {
      this.slides++
      this.audio.jump()
    }
    if (!isSliding(mv)) {
      this.slideFxT = 0
      return
    }
    this.slideFxT -= dt
    if (this.slideFxT > 0) return
    this.slideFxT = SLIDE_FX.every
    const surf = footSurface(f.x, f.z, (a, b) => this.world.wetAt(a, b))
    const ax = f.x + mv.slideDirX * 0.5
    const az = f.z + mv.slideDirZ * 0.5
    this.sprintPuff(f, ax, az, surf, SLIDE_FX.puff)
    if (surf === 'water') this.water.wetLine(f.x, f.z, SLIDE_FX.wetLen, Math.atan2(mv.slideDirX, mv.slideDirZ))
    if (f.bendEl === 'air') this.air.burst(ax, az, 2, 2, 1, 0)
  }
  private lowNear: LowObstacle[] = []

  /** Start a vault if the player runs into a low obstacle (ruins' low walls and heaps). */
  private tryVault(f: Fighter): void {
    const mv = f.mv
    if (!mv.grounded || isDodging(mv) || isDashing(mv) || mv.flying || this.vault || RUINS.length === 0) return
    const speed = Math.hypot(mv.vx, mv.vz)
    if (speed < VAULT.minSpeed) return
    const near = this.lowNear
    near.length = 0
    for (const site of RUINS) {
      if (Math.hypot(site.x - f.x, site.z - f.z) > site.r + 4) continue
      for (const o of site.low) if (Math.abs(o.x - f.x) < 3 && Math.abs(o.z - f.z) < 3) near.push(o)
    }
    if (near.length === 0) return
    const blocked = (x: number, z: number) => this.nearCircles(x, z).some((c) => Math.hypot(c.x - x, c.z - z) < c.r + f.radius)
    const plan = findVault(f.x, f.z, mv.vx, mv.vz, speed, f.radius, near, blocked)
    if (!plan) return
    const air = f.bendEl === 'air'
    const dur = Math.max(air ? VAULT.air.time : VAULT.time, plan.dist / Math.max(speed, 1) * 0.9)
    this.vault = { t: 0, dur, fromX: f.x, fromZ: f.z, toX: plan.toX, toZ: plan.toZ, top: plan.top, lift: air ? VAULT.air.lift : VAULT.lift }
    this.vaults++
    cancelCharge(f.strike)
    // element flavour: Earth kicks off the stone in a burst of dust, Air leaves a puff of wind
    const surf = footSurface(f.x, f.z, (a, b) => this.world.wetAt(a, b))
    this.sprintPuff(f, f.x + (plan.toX - f.x) * 0.3, f.z + (plan.toZ - f.z) * 0.3, f.bendEl === 'earth' ? 'dirt' : surf, f.bendEl === 'earth' ? SPRINT_FX.burst + 4 : air ? 3 : 2)
    if (air) this.air.burst(f.x, f.z, 3, 4, 2, 0)
    this.audio.jump()
  }

  /** One tick of a vault in progress; false when not vaulting. */
  private stepVault(f: Fighter, dt: number): boolean {
    const v = this.vault
    if (!v) return false
    if (!f.alive || f.stunT > 0) {
      this.vault = null
      return false
    }
    v.t += dt
    const s = Math.min(1, v.t / v.dur)
    const nx = v.fromX + (v.toX - v.fromX) * s
    const nz = v.fromZ + (v.toZ - v.fromZ) * s
    const mv = f.mv
    mv.vx = (nx - f.x) / Math.max(dt, 1e-4)
    mv.vz = (nz - f.z) / Math.max(dt, 1e-4)
    f.x = nx
    f.z = nz
    f.kx = f.kz = 0
    mv.y = vaultHeight(s, v.top, v.lift)
    mv.vy = 0
    mv.grounded = s >= 1
    if (s >= 1) {
      this.vault = null
      mv.y = 0
      mv.landed = true
      this.footstep(f, 'land')
      if (f.bendEl === 'earth') this.sprintPuff(f, f.x, f.z, 'dirt', 4)
    }
    return true
  }

  private sprintPuff(f: Fighter, x: number, z: number, surface: Surface, n: number): void {
    if (this.perf.tier === 'low') return
    const cam = this.camera.position
    if ((x - cam.x) ** 2 + (z - cam.z) ** 2 > SPRINT_FX.near * SPRINT_FX.near) return
    const kind = stepPuff(surface, this.weather === 'rain')
    if (kind === 'none') return
    const g = heightAt(x, z)
    if (kind === 'splash') {
      this.fx.splash(x, z, g)
      return
    }
    const hex = SPRINT_FX.dust[surface] ?? 0x8a7a66
    const bx = -f.mv.vx * 0.12
    const bz = -f.mv.vz * 0.12
    for (let i = 0; i < n; i++) {
      this.smokeFx.dust(x + (Math.random() - 0.5) * 0.3, g + 0.08, z + (Math.random() - 0.5) * 0.3, bx + (Math.random() - 0.5) * 0.6, 0.35 + Math.random() * 0.4, bz + (Math.random() - 0.5) * 0.6, 0.7 + Math.random() * 0.4, 0.5 + Math.random() * 0.35, hex, g)
    }
  }

  private updateTracks(time: number): void {
    const trackDt = time - this.trackTime
    this.trackTime = time
    this.marks.update(time)
    this.kicks.update(time)
    const cam = this.camera.position
    const near2 = TRACKS.near * TRACKS.near
    for (const f of this.fighters) {
      if (!f.alive) {
        this.stepStance(f, 0, 0, false, trackDt)
        continue
      }
      const dx = f.x - cam.x
      const dz = f.z - cam.z
      if (dx * dx + dz * dz > near2) {
        this.tracks.delete(f)
        this.stances.delete(f)
        continue
      }
      let s = this.tracks.get(f)
      if (!s) {
        s = makeTrackState()
        this.tracks.set(f, s)
      }
      const grounded = f.mv.y < 0.05 && !f.mv.flying
      // Step 26.2: a knocked-down body sliding to a stop drags too (the push has faded by the time it lands)
      const sliding = f.downT >= 0 && f.downT < REACT.down.fall + REACT.down.lie * 0.5 && Math.hypot(f.kx, f.kz) > 0.6
      const skidding = isDodging(f.mv) || isSliding(f.mv) || Math.hypot(f.kx, f.kz) > 2.5 || sliding
      const speed = trackDt > 0 && s.started ? Math.hypot(f.x - s.x, f.z - s.z) / trackDt : 0
      if (trackDt > 0) this.stepStance(f, s.started ? (f.x - s.x) / trackDt : 0, s.started ? (f.z - s.z) / trackDt : 0, skidding, trackDt)
      const before = this.newMarks.length
      stepTracks(s, f.x, f.z, grounded, skidding, this.newMarks)
      // every new footprint is a footstep you hear
      for (let i = before; i < this.newMarks.length; i++) {
        const m = this.newMarks[i]
        if (m.kind === 'foot') this.footstep(f, paceFor(speed, f.speed), m.x, m.z)
      }
      let w = this.wades.get(f)
      if (!w) {
        w = makeWade()
        this.wades.set(f, w)
      }
      const ring = stepWade(w, f.x, f.z, time, grounded && this.world.wetAt(f.x, f.z))
      if (ring > 0) this.world.ripple(f.x, f.z, ring)
    }
    for (const m of this.newMarks) this.marks.add(m, time)
    this.newMarks.length = 0
  }

  /** The air round a gliding body: a stream off each hand and currents turning under it (air-visuals.ts `glide`). */
  private glideStreams(p: Fighter | undefined): void {
    const body = p?.figure.anim?.animator
    const k = p?.alive && p.mv.flying ? (body?.gliding ?? 0) : 0
    if (!p || !body || k < 0.4 || !body.limbEnd(2, _wingL) || !body.limbEnd(3, _wingR)) {
      this.air.glideEnd()
      return
    }
    const sp = Math.hypot(p.mv.vx, p.mv.vz)
    const slow = sp < 0.5
    this.air.glide(_wingL, _wingR, _wingAt.set(p.x, heightAt(p.x, p.z) + p.mv.y + 0.95, p.z), slow ? Math.sin(p.yaw) : p.mv.vx / sp, slow ? Math.cos(p.yaw) : p.mv.vz / sp, sp, Math.min(1, k))
  }

  private updateFlightFx(p: Fighter | undefined, dt: number): void {
    // Launch pillars: shoot up fast, stand, then sink back into the ground.
    if (dt > 0) this.pillar.update(dt, (id) => {
      const f = this.fighters.find((q) => q.id === id)
      return f && f.alive && !f.mv.grounded ? f.mv.y : null
    })
    this.glideStreams(p)
    if (!p || !p.figure.anim) return
    const props = this.ensureFlyProps(p)
    const flying = p.alive && p.mv.flying
    if (flying) this.flyLast = FLIGHT[p.faction].kind
    // the flight's own looping sound (MASTER_PLAN 4.4), only while actually in the air
    this.audio.flightLoop(this.phase !== 'play' ? null : flying ? FLIGHT[p.faction].kind : this.storm.active ? 'glide' : null, Math.hypot(p.mv.vx, p.mv.vz))
    // take-off eases the props in fast; the drop-out lets them go a little slower
    if (dt > 0) this.flyK += ((flying ? 1 : 0) - this.flyK) * (1 - Math.exp(-(flying ? 9 : 2.5) * dt))
    const k = this.flyK > 0.02 ? this.flyK : 0
    const kind = k > 0 ? this.flyLast : ''
    const g = heightAt(p.x, p.z)
    const footY = g + p.mv.y
    const t = performance.now() / 1000
    for (const fl of props.flames) fl.visible = kind === 'jet'
    props.spout.visible = kind === 'spout'
    this.updateSlabFall(props.slab, dt)
    if (!this.slabFall) props.slab.visible = kind === 'surf' && flying
    if (!kind || dt <= 0) return
    // Step 47: a speed streak only near top speed, off both shoulders, in the element's colour
    const sp = Math.hypot(p.mv.vx, p.mv.vz)
    const streak = flying ? trailLevel(sp, FLIGHT[p.faction].speed) : 0
    if (streak > 0) {
      this.streakAcc += dt * FLIGHT_FEEL.trailRate * streak
      const side = 0.35
      const sx = (-p.mv.vz / Math.max(sp, 1e-3)) * side
      const sz = (p.mv.vx / Math.max(sp, 1e-3)) * side
      for (; this.streakAcc >= 1; this.streakAcc--) {
        const r = Math.random() < 0.5 ? 1 : -1
        this.fx.trail(p.faction, p.x + sx * r, footY + 1.2, p.z + sz * r, -p.mv.vx * 0.5, 0, -p.mv.vz * 0.5)
      }
    }
    // Step 47.3: Air's glide skims spray off water below it
    if (kind === 'glide' && flying && p.mv.y < FLIGHT_FEEL.skim && inMoat(p.x, p.z, 0.5) && Math.random() < FLIGHT_FEEL.skimRate * dt * k) {
      const lowK = 1 - p.mv.y / FLIGHT_FEEL.skim
      this.fx.spray(p.x - p.mv.vx * 0.05, g + 0.05, p.z - p.mv.vz * 0.05, -p.mv.vx * 0.25 + (Math.random() - 0.5) * 2, 1.5 + 2.5 * lowK, -p.mv.vz * 0.25 + (Math.random() - 0.5) * 2, 0.6, 0.5 + 0.5 * lowK)
    }
    this.trailAcc += dt * TRAIL_RATE * k
    const n = Math.floor(this.trailAcc)
    this.trailAcc -= n
    const vx = p.mv.vx
    const vz = p.mv.vz
    const tmp = new THREE.Vector3()
    const chance = (perSec: number) => Math.random() < perSec * dt * k
    if (kind === 'jet') {
      // Thrust goes down and back: flames point that way from each hand and foot.
      const dir = new THREE.Vector3(-vx * 0.06, -1, -vz * 0.06).normalize()
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
      props.bones.forEach((b, i) => {
        const fl = props.flames[i]
        b.getWorldPosition(tmp)
        fl.position.copy(tmp)
        fl.quaternion.copy(q)
        const flick = 0.8 + 0.35 * Math.sin(t * 40 + i * 1.7) + Math.random() * 0.15
        fl.scale.set(k, k * flick * (i >= 2 ? 1.25 : 0.95), k)
        for (let j = 0; j < n; j++) if (Math.random() < 0.45) this.fx.trail('fire', tmp.x, tmp.y, tmp.z, dir.x * 7 + vx * 0.3, dir.y * 7, dir.z * 7 + vz * 0.3)
        // embers dropping away below, and a heat shimmer behind the feet
        if (chance(i >= 2 ? 14 : 6)) this.fx.ember(tmp.x + dir.x * 0.6, tmp.y + dir.y * 0.6, tmp.z + dir.z * 0.6, g, vx * 0.25, vz * 0.25)
        if (i >= 2 && chance(9)) this.fx.haze(tmp.x + dir.x * 0.9, tmp.y + dir.y * 0.9, tmp.z + dir.z * 0.9, dir.x * 1.5, dir.y * 1.5 + 0.6, dir.z * 1.5)
      })
    } else if (kind === 'glide') {
      // Wind pours off the hands like wingtips (the clean streams are glideStreams).
      props.bones.slice(0, 2).forEach((b) => {
        b.getWorldPosition(tmp)
        for (let j = 0; j < n; j++) if (Math.random() < 0.12) this.fx.trail('air', tmp.x, tmp.y, tmp.z, -vx * 0.4, 0, -vz * 0.4)
      })
      // (the air it lies on is thrown down and back under it)
      if (Math.random() < 0.15 * k) this.fx.trail('air', p.x, footY + 0.5, p.z, -vx * 0.2, -0.8, -vz * 0.2)
      // Low over the ground the grass parts in a wave under you and leaves are carried in the wake.
      const low = clamp(1 - p.mv.y / 5, 0, 1) * k * clamp(Math.hypot(vx, vz) / 6, 0.3, 1)
      this.grassT -= dt
      if (low > 0.05 && this.grassT <= 0) {
        this.grassT = 0.1
        this.world.pressGrass(p.x, p.z, low)
      }
      if (low > 0.05 && chance(26 * low)) {
        const a = Math.random() * Math.PI * 2
        const r = 0.6 + Math.random() * 1.4
        this.fx.leaf(p.x + Math.cos(a) * r - vx * 0.08, g + 0.15, p.z + Math.sin(a) * r - vz * 0.08, vx * 0.45, 1.6 + Math.random() * 2, vz * 0.45)
      }
    } else if (kind === 'spout') {
      // The column grows up from the ground at take-off and falls back into it at the drop-out.
      if (flying) this.spoutTop = Math.max(0.05, p.mv.y + 0.1)
      const h = Math.max(0.05, this.spoutTop * k)
      const sp = props.spout
      sp.position.set(p.x, g - 0.1, p.z)
      const pulse = 1 + 0.08 * Math.sin(t * 9)
      sp.scale.set(pulse * (0.6 + 0.4 * k), h, pulse * (0.6 + 0.4 * k))
      sp.rotation.y = t * 4
      const topY = g - 0.1 + h
      for (let j = 0; j < n; j++) {
        const a = Math.random() * Math.PI * 2
        // Spray off the top, and a churning splash at the base.
        if (flying) this.fx.trail('water', p.x + Math.cos(a) * 0.45, footY, p.z + Math.sin(a) * 0.45, Math.cos(a) * 2.2, 2.5, Math.sin(a) * 2.2)
        if (Math.random() < 0.5) this.fx.trail('water', p.x + Math.cos(a) * 0.9, g + 0.1, p.z + Math.sin(a) * 0.9, Math.cos(a) * 3, 3.5, Math.sin(a) * 3)
      }
      // Drops fall from the top of the column and off the rider, and patter on the ground around it.
      if (chance(30)) {
        const a = Math.random() * Math.PI * 2
        this.fx.drop(p.x + Math.cos(a) * 0.5, topY, p.z + Math.sin(a) * 0.5, g, Math.cos(a) * 1.6 + vx * 0.3, Math.sin(a) * 1.6 + vz * 0.3)
      }
      if (flying && chance(10)) this.fx.drop(p.x + (Math.random() - 0.5) * 0.5, footY + 0.6 + Math.random() * 0.8, p.z + (Math.random() - 0.5) * 0.5, g, vx * 0.6, vz * 0.6)
      if (chance(flying ? 18 : 40)) {
        const a = Math.random() * Math.PI * 2
        const r = 0.8 + Math.random() * 1.8
        this.fx.splash(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, heightAt(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r))
      }
    } else if (kind === 'surf') {
      const sl = props.slab
      if (flying) {
        // the slab rises into place under the feet at take-off
        sl.position.set(p.x, footY - 0.04 - 0.5 * (1 - k), p.z)
        sl.rotation.set(Math.sin(t * 5) * 0.04, p.yaw, bankRock(p.bank))
        sl.scale.setScalar(0.4 + 0.6 * k)
        for (let j = 0; j < n; j++) if (Math.random() < 0.5) this.fx.trail('earth', p.x - Math.sin(p.yaw) * 0.9, footY - 0.3, p.z - Math.cos(p.yaw) * 0.9, -vx * 0.2, 0.3, -vz * 0.2)
        // pebbles crumble off its underside
        if (chance(16)) this.fx.pebble(p.x + (Math.random() - 0.5) * 0.9, footY - 0.35, p.z + (Math.random() - 0.5) * 0.9, g, vx * 0.5, vz * 0.5)
      } else if (!this.slabFall && sl.visible) {
        // drop-out: the slab falls away under you and breaks up when it hits the ground
        this.slabFall = { x: sl.position.x, y: sl.position.y, z: sl.position.z, vy: Math.min(0, p.mv.vy), yaw: sl.rotation.y, roll: sl.rotation.z }
      }
    }
  }

  // The earth slab after a rock ride ends: falls, tumbles a little, then crumbles on the ground.
  private updateSlabFall(sl: THREE.Mesh, dt: number): void {
    const f = this.slabFall
    if (!f || dt <= 0) return
    f.vy -= 20 * dt
    f.y += f.vy * dt
    f.roll += dt * 1.2
    sl.visible = true
    sl.position.set(f.x, f.y, f.z)
    sl.rotation.set(f.roll * 0.4, f.yaw, f.roll)
    const g = heightAt(f.x, f.z)
    if (f.y <= g + 0.1) {
      this.fx.crumble(f.x, g + 0.2, f.z, g)
      this.world.pressGrass(f.x, f.z, 0.5)
      sl.visible = false
      this.slabFall = null
    }
  }

  // Feed a motion-captured captain the game's own state; captain.ts picks the animation.
  // ---------------- Armies: the crowd and the lent captains (MASTER_PLAN 8.3) ----------------

  /** Picks the soldiers nearest the camera and lends each a full captain; the rest go to the crowd. */
  private lendCaptains(): void {
    const list = this.crowdList, dist = this.crowdDist, was = this.crowdWas
    list.length = dist.length = was.length = 0
    const cx = this.camera.position.x, cz = this.camera.position.z
    for (const f of this.fighters) {
      if (!f.figure.crowd) continue
      const has = !!f.figure.anim
      list.push(f)
      was.push(has)
      // a falling soldier keeps its captain to the end; one that died far stays in the crowd
      dist.push(f.alive ? Math.hypot(f.x - cx, f.z - cz) : has ? -1 : Infinity)
    }
    const tier = this.perf.tier === 'high' ? 2 : this.perf.tier === 'medium' ? 1 : 0
    const pick = pickFull(dist, was, this.fullForce ?? CROWD_ARMY.full[tier], this.fullForce !== null ? Infinity : CROWD_ARMY.fullRange, CROWD_ARMY.keep)
    const want = new Set<number>(pick)
    // Step 27.1: a captain no longer wanted fades back into its crowd soldier, then goes back to the pool
    const leaving = this.capLeavingN
    leaving.clear()
    for (let i = 0; i < list.length; i++) {
      const f = list[i]
      if (!was[i]) continue
      f.capLeaving = !want.has(i)
      if (f.capLeaving) leaving.set(f.skin, (leaving.get(f.skin) ?? 0) + 1)
    }
    // smoothness pass: each lend builds the captain a fresh animator; a wave arriving used to lend ten in
    // one frame (a stutter as enemies spawn in). A few a frame, nearest first; the crowd draws the rest meanwhile.
    let lends = LENDS_PER_FRAME
    for (const i of pick) {
      const f = list[i]
      if (f.figure.anim) continue
      const free = this.capFree.get(f.skin)
      if (free && free.length > 0) {
        if (lends <= 0) continue
        lends--
        this.lendCaptain(f, free.pop()!)
      } else if (!leaving.get(f.skin)) this.makeCaptain(f.skin)
    }
  }

  private lendCaptain(f: Fighter, cap: Captain): void {
    restartCaptain(cap)
    cap.material.emissiveIntensity = 0
    f.figure.twist.add(cap.root)
    crowdFigureLive(f.figure, true)
    f.figure.anim = cap
    f.figure.bodyMat = cap.material
    // Step 27.1: dithers in over LOD_FADE.time while the crowd soldier dithers out
    f.capFade = 0
    f.capLeaving = false
    const fu = cap.root.userData.fadeU as { value: number } | undefined
    if (fu) fu.value = 0
    this.capFresh.add(f)
    this.animAcc.delete(f)
  }

  /** Lets the pooled captains go with what each has on the graphics card (its bones' texture; the rest is shared). */
  private dropPool(): void {
    for (const list of this.capFree.values()) for (const c of list) c.root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose() })
    this.capFree.clear()
  }

  /** Takes a lent captain back into the pool (before a soldier is removed or goes back to the crowd). */
  private returnCaptain(f: Fighter): void {
    const fig = f.figure
    const cap = fig.anim
    if (!cap || !fig.crowd) return
    cap.root.removeFromParent()
    crowdFigureLive(fig, false)
    const fu = cap.root.userData.fadeU as { value: number } | undefined
    if (fu) fu.value = 1
    f.capFade = 1
    f.capLeaving = false
    fig.anim = null
    fig.bodyMat = fig.owned[0] as THREE.MeshStandardMaterial
    const free = this.capFree.get(cap.id) ?? []
    free.push(cap)
    this.capFree.set(cap.id, free)
  }

  /**
   * Smoothness pass: the pool of captains lent to soldiers near the camera is filled while nothing is
   * happening (the intro, the countdown, a Last Stand break), one build per element at a time, so a wave
   * arriving does not build them in the middle of the fight.
   */
  private prefillCaptains(): void {
    if (!this.warmed || this.phase === 'menu' || this.phase === 'ended') return
    if (isDuelMode(this.mode.id)) return // you against one: no soldiers to lend captains to
    const quiet = this.phase === 'intro' || (this.countT >= 0 && !countdownDone(this.countT)) || this.stand?.phase === 'break'
    if (!quiet) return
    const tier = this.perf.tier === 'high' ? 2 : this.perf.tier === 'medium' ? 1 : 0
    const want = POOL_READY[tier]
    const lent = new Map<ElementId, number>()
    for (const f of this.fighters) if (f.figure.crowd && f.figure.anim) lent.set(f.skin, (lent.get(f.skin) ?? 0) + 1)
    for (const id of ORDER) {
      const have = (this.capFree.get(id)?.length ?? 0) + (lent.get(id) ?? 0)
      if (have < want) this.makeCaptain(id)
    }
  }

  /** One more pooled captain of an element (loading takes a moment; the soldier stays in the crowd meanwhile). */
  private makeCaptain(id: ElementId): void {
    const making = this.capMaking.get(id) ?? 0
    if (making > 0) return
    this.capMaking.set(id, making + 1)
    const look = trialLook()
    void loadCaptain(id)
      .then((cap) => {
        // a captain built for the other look (Trial's people) never joins the pool
        if (!cap || look !== trialLook()) return
        const free = this.capFree.get(id) ?? []
        free.push(cap)
        this.capFree.set(id, free)
      })
      .finally(() => this.capMaking.set(id, (this.capMaking.get(id) ?? 1) - 1))
  }

  /** A crowd soldier this frame: its baked clip and frame, its armour glow. */
  /** Look plan Step 37: the fight stance and its lock-on target, once a tick for the player. */
  private stepLock(p: Fighter, dt: number): void {
    const attacking = this.input.attack || p.swing >= 0 || p.strike.charging
    this.fightAgo = attacking || p.hitT < 0.05 ? 0 : this.fightAgo + dt
    if (p.hitT < LOCK.fightFor) this.fightAgo = Math.min(this.fightAgo, p.hitT)
    const foes = this.lockFoes
    foes.length = 0
    let nearest = Infinity
    for (const o of this.fightersNear(p.x, p.z, LOCK.drop)) {
      if (o === p || !o.alive || !this.foe(p.faction, o.faction)) continue
      const d = Math.hypot(o.x - p.x, o.z - p.z)
      if (d > LOCK.drop) continue
      nearest = Math.min(nearest, d)
      // line of sight is not checked yet (walls): `hidden` stays false
      foes.push({ id: o.id, x: o.x, z: o.z, alive: true, hidden: false })
    }
    stepStance(this.stance, this.stanceMode, nearest, this.fightAgo < LOCK.fightFor, this.lockHeld, dt)
    if (!this.stance.on) {
      this.lockId = -1
      this.lockHidden = 0
      return
    }
    const cur = foes.find((o) => o.id === this.lockId)
    this.lockHidden = cur?.hidden ? this.lockHidden + dt : 0
    if (this.lockId < 0 || shouldDrop(cur, p.x, p.z, this.lockHidden)) {
      this.lockId = pickTarget(foes, p.x, p.z, this.camYaw)
      this.lockHidden = 0
      if (this.lockId < 0 && this.lockHeld) this.lockHeld = false
    }
  }

  /** Step 40: lock on to the foe nearest the centre of the view, or let go. */
  private toggleLock(): void {
    const p = this.player()
    if (!p?.alive) return
    if (this.stanceMode === 'off') {
      this.hint('Fight stance is off (Settings, Controls)')
      this.hintT = 1.6
      return
    }
    if (this.lockId >= 0 && this.stance.on) {
      this.letGoLock()
      return
    }
    const id = pickTarget(this.lockFoes, p.x, p.z, this.camYaw)
    if (id < 0) {
      this.audio.deny()
      return
    }
    this.lockHeld = true
    this.lockId = id
    this.stance.on = true
  }

  /** Let go of the lock; in Auto the stance stays off until the next fight starts it again. */
  private letGoLock(): void {
    this.lockHeld = false
    this.lockId = -1
    this.stance.on = false
    this.stance.away = Infinity
    this.fightAgo = Infinity
  }

  /** Step 40: the next foe left (-1) or right (1) of the target on screen. */
  private switchLock(dir: -1 | 1): void {
    const p = this.player()
    if (!p || this.lockId < 0 || !this.stance.on) return
    this.lockId = switchTarget(this.lockFoes, this.lockId, dir, p.x, p.z, this.camYaw)
  }

  /** Step 40.1: a tap on the look area locks on to the foe drawn under it (within 48 px), or lets go. */
  private tapLock(sx: number, sy: number): void {
    const p = this.player()
    if (!p?.alive || this.stanceMode === 'off') return
    const rect = this.renderer.domElement.getBoundingClientRect()
    const v = this.tapV
    let best: Fighter | null = null
    let bestD = 48
    for (const o of this.fighters) {
      if (!o.alive || !this.foe(p.faction, o.faction)) continue
      if (Math.hypot(o.x - p.x, o.z - p.z) > LOCK.range) continue
      // the middle of the body
      v.set(o.x, heightAt(o.x, o.z) + o.mv.y + 1.0 * (o.figure.root.scale.y || 1), o.z).project(this.camera)
      if (v.z < -1 || v.z > 1) continue
      const d = Math.hypot(rect.left + (v.x * 0.5 + 0.5) * rect.width - sx, rect.top + (-v.y * 0.5 + 0.5) * rect.height - sy)
      if (d < bestD) {
        bestD = d
        best = o
      }
    }
    if (best) {
      this.lockHeld = true
      this.lockId = best.id
      this.stance.on = true
    } else if (this.lockId >= 0) this.letGoLock()
  }
  private tapV = new THREE.Vector3()
  // test hook only: foes held by `stillFoes(s, true)` are drawn standing, not stunned
  private uprightStill = false
  /** test hook only: `stillFoes` holds every foe until then */
  private stillUntil = -1

  /** The player's lock-on target, if any. */
  private lockTarget(): Fighter | null {
    if (this.lockId < 0) return null
    return this.fighters.find((o) => o.id === this.lockId && o.alive) ?? null
  }

  /** Look plan Step 35.2: slower up a slope, faster down it (on the ground; the rule is move-feel.ts `slopeSpeedK`). */
  private slopeSpeed(f: Fighter, it: MoveIntent): void {
    if (!f.mv.grounded) return
    const w = Math.hypot(it.wantX, it.wantZ)
    if (w < 0.5) return
    const ux = it.wantX / w
    const uz = it.wantZ / w
    const rise = (heightAt(f.x + ux * 0.8, f.z + uz * 0.8) - heightAt(f.x, f.z)) / 0.8
    const k = slopeSpeedK(rise)
    it.wantX *= k
    it.wantZ *= k
  }

  /** Look plan Step 30.2: officers and squad leaders carry a tall banner in their side's colour. */
  private drawBanners(time: number): void {
    const b = this.banners
    b.begin()
    const cam = this.camera.position
    const far2 = SQUAD_BANNER.far * SQUAD_BANNER.far
    for (const f of this.fighters) {
      if (!f.alive || f.role === 'player' || f.downT > 0) continue
      const kind = bannerKind(f.cls, f.bannerUntil, this.matchTime)
      if (!kind) continue
      const dx = f.x - cam.x
      const dz = f.z - cam.z
      if (dx * dx + dz * dz > far2) continue
      const speed = Math.hypot(f.mv.vx, f.mv.vz)
      b.add(f.x, heightAt(f.x, f.z) + f.mv.y, f.z, f.drawYaw, f.figure.root.scale.x, poleFor(kind), this.teamColor(this.view.teams[f.faction]), streamBack(speed))
    }
    b.end(time)
  }

  private drawCrowd(f: Fighter, time: number, dt: number, fade = 0): void {
    const dur = this.crowd.clipLengths(f.skin)
    if (!dur) return
    const s = this.crowdLook
    const speed = Math.hypot(f.mv.vx, f.mv.vz)
    if (dt > 0 && speed > 0.6) f.gait += gaitCycles(speed, dt, dur)
    s.alive = f.alive
    s.deadT = f.deadT
    s.downT = f.downT
    s.sinceStagger = f.sinceStagger
    s.staggerLen = f.staggerLen
    s.hitT = f.hitT
    s.swing = f.swing >= 0 ? Math.min(1, f.swing / SWING) : -1
    s.speed = speed
    s.stride = f.gait
    s.idle = time + f.id * 0.37
    const pose = crowdPose(s, dur)
    // the same armour glows as a full captain's (heat, burning, frost, a hit's pale flash)
    const g = this.crowdGlow
    let k = 0
    const heat = f.heatT >= 0 ? heatGlow(f.heatT) : 0
    if (f.alive && (heat > 0.05 || (f.burnT > 0 && f.hurt <= 0))) {
      g.setHex(0xff4a10)
      k = Math.max(heat * FIRE.heat.glow, f.burnT > 0 ? 0.32 + 0.18 * Math.sin(time * 19 + f.id * 1.7) : 0)
    } else if (f.alive && f.frostT > 0) {
      g.setHex(0xa8dcff)
      k = frostLevel(f.frostT) * WATER.frost.glow
    } else if (f.alive && f.hurt > 0) {
      g.setHex(0xffb080)
      k = 0.28
    } else if (f.legion) {
      // the Hollow Legion's sickly violet (9.4)
      const v = LEGION.glow[f.legion]
      g.setRGB(v[0], v[1], v[2])
      k = 1
    }
    const root = f.figure.root
    this.crowd.add(f.skin, root.position.x, root.position.y, root.position.z, f.drawYaw, root.scale.x, pose.clip, pose.t, g.r * k, g.g * k, g.b * k, f.legion ? LEGION.tint[f.legion] : 0, (f.id * 0.6180339) % 1, fade)
    if (f.alive && f.burnT > 0 && dt > 0) this.burnWisps(f, dt)
    this.soakLook(f, dt)
  }

  /** Big-army savings on (crowd level and culling); the test hook bigArmy(false) turns them off to compare. */
  private crowdOn = true
  /** Test hook lodScale: pick detail levels as if the screen had this many times the pixels (a phone at 2x). */
  private lodScale = 1
  // The view's planes for culling captains, worked out once per frame (viewFrame).
  private viewFrustum = new THREE.Frustum()
  private viewPlanes: [number, number, number, number][] = []
  private viewFrame = -1
  private viewMat = new THREE.Matrix4()

  /** Is this fighter's body, or the far end of its shadow, inside the camera's view? */
  private inView(f: Fighter): boolean {
    if (this.viewFrame !== this.visFrame) {
      this.viewFrame = this.visFrame
      this.camera.updateMatrixWorld()
      this.viewMat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
      this.viewFrustum.setFromProjectionMatrix(this.viewMat)
      this.viewPlanes = this.viewFrustum.planes.map((p) => [p.normal.x, p.normal.y, p.normal.z, p.constant])
    }
    const y = heightAt(f.x, f.z) + f.mv.y + 0.9
    if (sphereSeen(this.viewPlanes, f.x, y, f.z, 1.6)) return true
    // the shadow falls away from the sun; a low sun throws it far (kept to 14 m)
    const h = Math.hypot(this.sunDir.x, this.sunDir.z)
    if (h < 1e-3) return false
    const len = Math.min(14, (1.8 * h) / Math.max(0.05, this.sunDir.y))
    return sphereSeen(this.viewPlanes, f.x - (this.sunDir.x / h) * len, y - 0.9, f.z - (this.sunDir.z / h) * len, 1.6)
  }

  /** Realism pass: contact shadows under each boot of a full captain, and under the body of one who is down. */
  private contactFor(f: Fighter): void {
    const fade = this.contact.near(f.x, f.z)
    if (fade <= 0) return
    const fig = f.figure
    const sink = f.alive ? 0 : bodySink(f.deadT)
    if (sink > 0.25) return
    const size = fig.root.scale.y
    // the body's own shadow is blob-shadows.ts (main's look plan 7.3 / 16.2); this adds the boots
    const anim = fig.anim
    if (!anim || !anim.root.visible || !fig.root.visible || anim.animator.lite) return
    const here = surfaceAt(f.x, f.z)
    this.contact.slope((surfaceAt(f.x + 0.3, f.z) - surfaceAt(f.x - 0.3, f.z)) / 0.6, (surfaceAt(f.x, f.z + 0.3) - surfaceAt(f.x, f.z - 0.3)) / 0.6)
    const { boots, parts } = anim.animator.touching()
    const a = this.contactAt
    const b = this.contactTo
    let low = Infinity
    for (const { foot, ball } of boots) {
      foot.updateWorldMatrix(true, false)
      ball.updateWorldMatrix(false, false)
      a.setFromMatrixPosition(foot.matrixWorld)
      b.setFromMatrixPosition(ball.matrixWorld)
      low = Math.min(low, a.y - here)
      this.contact.boot(a, b, surfaceAt(a.x, a.z), surfaceAt(b.x, b.z), fade, size)
    }
    // on the ground with more than their feet (knocked down, fallen, rolling): the body darkens it too
    if (parts.length === 0) return
    parts[0].bone.updateWorldMatrix(true, false)
    a.setFromMatrixPosition(parts[0].bone.matrixWorld)
    if (a.y - here > 0.62 * size) return
    for (const { bone, r } of parts) {
      bone.updateWorldMatrix(true, false)
      a.setFromMatrixPosition(bone.matrixWorld)
      this.contact.part(a.x, a.y, a.z, surfaceAt(a.x, a.z), r * size, fade)
    }
  }

  private animateCaptain(f: Fighter, dt: number): void {
    const anim = f.figure.anim
    if (!anim) return
    this.motion.drive(anim) // (from its first picture on, the motion library moves this body)
    // the Harmonist's all-element look (9.5); the medallion and the punches follow the element in use
    if (((f.role === 'player' && this.harmonist) || f.hero === 'harmonist') && anim.root.userData.harmEl !== f.bendEl) harmonizeCaptain(anim, f.bendEl)
    // the Hollow Legion's look on a lent or worn captain (9.4); off again when the captain goes back to the pool
    legionCaptain(anim, f.legion ? LEGION.tint[f.legion] : 0)
    // element marks (look plan Step 22): this captain shows the fighter it is drawing now (lent captains too)
    const marksU = anim.root.userData.marksU as { value: THREE.Vector4 } | undefined
    if (marksU) marksU.value.set(f.marks.scorch, f.marks.damp, f.marks.dust, frostLevel(f.frostT))
    const groundU = anim.root.userData.groundU as { value: number } | undefined
    if (groundU) groundU.value = surfaceAt(f.x, f.z)
    // look plan Step 24: foes wear a thin rim in their team colour (phones; hook teamRim for desktop), the player a warm one
    // (in a duel there is one foe to tell apart: only the arena's own light on them)
    const rimU = anim.root.userData.rimU as { value: THREE.Vector4 } | undefined
    if (rimU) {
      const me = this.player()
      if (f.role === 'player') rimU.value.set(RIM.player[0], RIM.player[1], RIM.player[2], RIM.playerK)
      else if (me && this.foe(f.faction, me.faction) && (this.teamRimOn ?? (!this.duel && (this.coarseRim ??= this.coarse())))) {
        this.rimCol.setHex(this.teamColor(this.view.teams[f.faction]))
        rimU.value.set(this.rimCol.r, this.rimCol.g, this.rimCol.b, RIM.team)
      } else rimU.value.w = 0
      if (f.role === 'player') progression.rim(rimU.value)
      // look plan Step 26.1: a clean, weighty hit flashes a short white rim (never the whole body)
      const flash = f.hitT < RIM.flashTime ? (1 - f.hitT / RIM.flashTime) * Math.min(1, f.lastWeight * 2) * RIM.flash : 0
      if (flash > rimU.value.w) rimU.value.set(1, 1, 1, flash)
    }
    // Mesh detail by distance: coarser versions once their error is under ~1.5 px. (The Harmonist never takes
    // the merged crowd level: it is painted from the element textures and would lose the black outfit.)
    this.renderer.getDrawingBufferSize(this.lodBuf)
    if (this.lodForce !== null) anim.lod.set(this.lodForce)
    else anim.lod.update(this.camera.position, (this.lodScale * this.lodBuf.y) / (2 * Math.tan((this.camera.fov * Math.PI) / 360)), anim.root, this.lodMin, this.crowdOn && f.role !== 'player' && f.hero !== 'harmonist')
    // Level of detail: fighters far from the camera update their animation less often.
    const hero = f.role === 'player'
    // Big armies: a captain out of view (body and shadow) is not drawn at all (the meshes skip
    // three.js's own culling because skinned bounds do not follow the animation).
    const seen = hero || !this.crowdOn || this.inView(f)
    anim.root.visible = seen
    anim.animator.lite = !hero && this.crowdOn && (anim.lod.level === CROWD_LEVEL || !seen)
    if (!hero) {
      const d = Math.hypot(f.x - this.camera.position.x, f.z - this.camera.position.z)
      const every = animInterval(d, seen)
      const acc = (this.animAcc.get(f) ?? 0) + dt
      if (acc < every) {
        this.animAcc.set(f, acc)
        return
      }
      this.animAcc.set(f, 0)
      dt = acc
    }
    const s = this.capState
    const mv = f.mv
    s.alive = f.alive
    s.sliding = isSliding(mv) && !mv.charging // Tim 14 Dec: a charge is upright, shown as the dash
    s.speed = s.sliding ? 0 : Math.hypot(mv.vx, mv.vz)
    s.grounded = mv.grounded
    s.vy = mv.vy
    s.dodging = isDodging(mv)
    s.dodgeAir = mv.dodgeAir
    s.dodgeDur = dodgeDuration(mv)
    s.dodgeRoll = mv.dodgeRoll
    s.dodgeRolled = mv.dodgeRolled
    s.dodgeX = mv.dodgeDirX
    s.dodgeZ = mv.dodgeDirZ
    s.blocking = f.grd.holding
    // (the test hook `stillFoes(s, true)` keeps the held foes standing: pictures only)
    // Duel (Tim 15 Dec: "the characters keep falling to the ground"): before Hajime and between rounds both are
    // held still with a tiny stun, which used to play the knockdown fall; they stand in their stance instead
    const duelHeld = !!this.duel && this.duel.phase !== 'fight' && f.alive
    s.stunned = f.stunT > 0 && !duelHeld && !(this.uprightStill && f.role !== 'player')
    s.guardHits = f.guardHits
    s.parries = f.parries
    s.hurt = f.hurt > 0.1
    if (hero) {
      s.comboStep = f.combo.step
      s.comboT = f.combo.t
      s.comboDur = f.combo.step >= 0 ? COMBOS[f.bendEl][f.combo.step].dur : 0.5
    } else {
      // Bots strike one blow at a time, each the next of their element's chain.
      s.comboStep = f.swing >= 0 ? f.swingStep : -1
      s.comboT = Math.max(0, f.swing)
      s.comboDur = this.swingDur(f)
    }
    s.jumped = mv.jumped
    s.doubleJumped = mv.doubleJumped
    s.flipped = mv.flipped
    s.flipDir = mv.flipDir
    s.pounding = hero && this.pounding
    s.landed = mv.landed
    s.heavyLanding = mv.landImpact >= 1
    s.crouching = mv.crouchT >= 0
    s.landImpact = mv.landImpact
    s.landKind = mv.landKind
    s.landFall = mv.landFall
    s.dodged = mv.dodged
    // the flamethrower holds the low power stance while it burns (MASTER_PLAN 7.1)
    s.charging = f.strike.charging || (hero && (this.flameOn || (this.shotHold !== null && this.shotHold.t > KIT.charge.tap)))
    s.awakened = this.awaken.size > 0 && this.awaken.has(f.id) // combat-depth 26
    s.cast = f.cast
    s.castLead = f.castLead
    s.flying = mv.flying ? FLIGHT[f.faction].kind : this.storm.active && f === this.stormOwner ? 'spout' : ''
    // Step 47: flight time (take-off pose), turning rate (bank; + = right, yaw falls turning right), tumble
    s.flightT = mv.flying ? f.flyT : -1
    s.height = mv.y
    s.turnRate = dt > 0 ? -wrapAngle(f.drawYaw - f.animYaw) / dt : 0
    f.animYaw = f.drawYaw
    s.tumble = f.tumbleT
    // The player's head follows the camera; feet settle onto the slope (player only, for cost).
    s.groundAt = hero || ownLegs(anim) ? footGround : null
    s.baseY = heightAt(f.x, f.z) - (f.alive ? 0 : bodySink(f.deadT))
    // an enemy within 15 m keeps the idle guard up (MASTER_PLAN 2.3)
    const near = this.nearestFighterNear(f.faction, f.x, f.z, 15)
    s.foeDist = near ? Math.hypot(near.x - f.x, near.z - f.z) : Infinity
    // Step 37.4: the player looks at the lock-on target when there is one
    const foe = (hero && this.lockTarget()) || near
    // look plan Step 25.2: head and eyes turn to the nearest foe (Step 37 makes it the lock-on target);
    // with none near, the player's follow the camera and a bot's look ahead
    const lookTo = foe ? Math.atan2(foe.x - f.x, foe.z - f.z) : hero ? this.camYaw : f.drawYaw
    // Step 38: the upper body turns back from the strafing legs; the head looks on from the chest
    s.twist = Math.max(-1.3, Math.min(1.3, -f.hipYaw * 0.8))
    s.backpedal = f.strafeBack
    const chest = f.drawYaw + f.hipYaw + s.twist
    s.lookYaw = Math.atan2(Math.sin(lookTo - chest), Math.cos(lookTo - chest))
    // an air hit's gust whips the hair and hanging armour (MASTER_PLAN 6.4)
    const gk = f.gustT > 0 ? f.gustT / AIR.hit.gust : 0
    s.gustX = f.gustX * gk
    s.gustZ = f.gustZ * gk
    s.hits = f.hitsN
    s.hitSide = f.hitSideV
    s.hitWeight = f.lastWeight
    s.downT = f.downT
    s.staggers = f.staggersN
    s.staggerLen = f.staggerLen
    s.staggered = f.sinceStagger < f.staggerLen
    s.recoils = f.recoilsN
    s.dashT = mv.charging && mv.slideT >= 0 ? mv.slideT : mv.dashT
    s.dashBack = mv.charging ? false : mv.dashBack
    // a pooled captain just lent to this soldier takes its hit counters as seen (no flinch on arrival)
    if (this.capFresh.has(f)) {
      this.capFresh.delete(f)
      anim.animator.sync(s)
    }
    // Trial 2: the clip and frame of the bending move under way
    const bent = this.bending?.state(f.id) ?? null
    const show = bent && bendPose(bent, anim)
    if (show) {
      show.legs = this.bending!.legs(f.id)
      show.lean = this.bending!.lean(f.id)
    }
    s.bend = show && f.alive && this.bending!.shows(f.id) ? show : null
    // (held fast in ice, the body stays as it was)
    if (!bent || !f.alive || !this.bending!.iced(f.id)) {
      animateWithReactions(anim.animator, anim.root, dt, s, f, () => this.fighters.find((a) => a.id === this.lastHit.get(f.id)?.by)?.bendEl, { glow: this.fx, haze: this.smokeFx })
      if (f.alive) this.motion.tick(anim, dt, f.drawYaw)
      this.flair.body(anim, f.bendEl, dt, s, f.drawYaw)
    }
    f.cast = ''
  }

  // Air / landing shapes and roll angle for one fighter's figure this frame.
  private motionFor(f: Fighter): FigureRoll | null {
    const mv = f.mv
    const m = f.motion
    m.tuck = 0
    m.land = 0
    m.dash = 0
    m.guard = f.grd.holding ? 1 : 0
    m.strike = null
    if (!f.alive) return null
    if (comboActive(f.combo)) {
      const h = COMBOS[f.bendEl][f.combo.step]
      m.strike = h.kind
      m.strike01 = f.combo.t / h.dur
      m.strikeImpact = h.hitAt / h.dur
    }
    // Staggered by a parry: knees buckle.
    if (f.stunT > 0) m.land = Math.max(m.land, 0.6 * Math.min(1, f.stunT / 0.3))
    if (!mv.grounded && !isDodging(mv)) {
      m.tuck = Math.min(1, Math.max(0.2, 0.3 + 0.7 * (mv.vy / MOVE.jumpSpeed)))
    }
    if (mv.landT > 0) {
      const total = mv.landImpact >= 1 ? MOVE.heavyLandTime : MOVE.landTime * mv.landImpact
      if (total > 0) m.land = mv.landImpact * Math.min(1, mv.landT / total)
    }
    const roll = this.figRoll
    if (isDodging(mv)) {
      if (mv.dodgeAir) {
        m.dash = Math.sin(Math.PI * Math.min(1, mv.dodgeT / MOVE.airDashTime))
        return null
      }
      // A sidestep: a quick low crouch, no somersault.
      if (!mv.dodgeRoll) {
        m.land = 0.5 * Math.sin(Math.PI * Math.min(1, mv.dodgeT / MOVE.stepTime))
        return null
      }
      // Ground roll: one full somersault the way you are rolling, body tucked.
      const u = Math.min(1, mv.dodgeT / MOVE.dodgeTime)
      m.tuck = 1
      const c = Math.cos(f.yaw)
      const s = Math.sin(f.yaw)
      roll.dirX = mv.dodgeDirX * c - mv.dodgeDirZ * s
      roll.dirZ = mv.dodgeDirX * s + mv.dodgeDirZ * c
      roll.angle = Math.PI * 2 * (u * (2 - u))
      return roll
    }
    if (f.flipT >= 0) {
      const u = Math.min(1, f.flipT / FLIP_TIME)
      m.tuck = 1
      roll.dirX = mv.flipDir === 'left' ? 1 : mv.flipDir === 'right' ? -1 : 0
      roll.dirZ = mv.flipDir === 'front' ? 1 : mv.flipDir === 'back' ? -1 : 0
      roll.angle = Math.PI * 2 * (u * u * (3 - 2 * u))
      return roll
    }
    return null
  }

  private maybeRespawn(f: Fighter): void {
    if (!canRespawn(this.mode, this.matchView(), f.faction, f.deadT)) return
    const lay = LAYOUTS[f.faction]
    // Conquest: back at the held post nearest where you fell
    const post = this.posts ? spawnPost(this.posts.views, this.view.teams[f.faction], f.x, f.z) : null
    // Fortress Siege: at the spawn the player picked while down (spawn-picker.ts), else the war band's furthest open one
    const base = this.siege?.spawn
    const fwd = this.assault ? (f.role === 'player' ? playerSpawn(this.assault, this.fort, this.spawnChoice, f) : bandSpawn(this.assault, this.fort, f)) : null
    const spot = resolveCircle(base ? base.x : fwd ? fwd.x : post ? post.x + 1.5 : lay.spawn.x, base ? base.z : fwd ? fwd.z : post ? post.z + 1.5 : lay.spawn.z, f.radius, this.world.colliders)
    f.x = spot.x
    f.z = spot.z
    f.yaw = base ? base.yaw : lay.yaw
    f.hp = f.maxHp * 0.65
    f.alive = true
    f.deadT = 0
    f.guard = 1.8
    if (f.role === 'player') {
      this.audio.drawSword()
      this.openBend?.reset(false)
    }
    f.burnT = 0
    f.slowT = 0
    f.soakT = 0
    f.frostT = 0
    clearMarks(f.marks)
    f.kx = 0
    f.kz = 0
    f.swing = -1
    resetMove(f.mv)
    f.flipT = -1
    resetGuard(f.grd)
    f.stunT = 0
    resetCombo(f.combo)
    f.strike = makeStrikeButton()
    f.bendCd = 0
    f.slam = null
    this.camYaw = f.yaw
    this.hint(base ? 'Back in the fight.' : fwd ? (fwd.id === 'camp' ? 'You are back at the camp.' : `You are back at ${zoneName(ASSAULT.spawnAfter[fwd.id] ?? fwd.id)}.`) : post ? `You are back at ${post.name}.` : 'You are back at the core.')
    this.hintT = 2.5
  }

// ---- NEW helper ----
  private mindOf(f: Fighter): BotMind {
    let mind = this.minds.get(f)
    if (!mind) {
      mind = {
        focus: null,
        target: null,
        lastThink: -1,
        nextThink: 0,
        retreatUntil: 0,
        retreatCoolUntil: 0,
        retreatX: 0,
        retreatZ: 0,
        pushUntil: 0,
        waitT: 0,
        slot: null,
        slotBase: 0,
        closing: false,
        dest: { x: 0, z: 0 },
        goal: null,
        goalX: 0,
        goalZ: 0,
      }
      this.minds.set(f, mind)
    }
    return mind
  }

  // ---- NEW helper: target id -> attackers, rebuilt ~10x/s ----
  private refreshAttackers(now: number): void {
    if (now >= this.attackersAt - 0.1 && now < this.attackersAt) return
    this.attackersAt = now + 0.1
    const map = new Map<number, Attacker[]>()
    for (const o of this.fighters) {
      if (!o.alive || o.role === 'player') continue
      const mind = this.minds.get(o)
      const tgt = mind?.target
      if (!mind || !tgt || !tgt.alive) continue
      const entry = { id: o.id, base: mind.slotBase }
      const list = map.get(tgt.id)
      if (list) list.push(entry)
      else map.set(tgt.id, [entry])
    }
    this.attackers = map
  }

  // ---- REPLACES pickFocus(f: Fighter): Focus ----
  private pickFocus(f: Fighter): Focus {
    if (f.command && f.commandT > 0) {
      const held = this.minds.get(f)
      if (held) held.target = null
      return f.command
    }
    const mind = this.mindOf(f)
    const now = this.matchTime
    if (
      mind.focus &&
      now >= mind.lastThink &&
      now < mind.nextThink &&
      (!mind.target || mind.target.alive)
    ) {
      return mind.focus
    }
    const dt = clamp(now - mind.lastThink, 0, 0.5)
    mind.lastThink = now
    // far from the camera in a big battle, a bot picks its goal less often (8.3)
    const every = thinkInterval(Math.hypot(f.x - this.camera.position.x, f.z - this.camera.position.z), this.fighters.length, BRAIN.thinkEvery)
    mind.nextThink = now + every * (0.8 + 0.4 * hash01(f.id, Math.floor(now * 10)))
    mind.focus = this.breach(f, this.think(f, mind, now, dt))
    return mind.focus
  }

  // ---- NEW helper: the decision itself ----
  private think(f: Fighter, mind: BotMind, now: number, dt: number): Focus {
    const home = LAYOUTS[f.faction]
    const woundedCore = this.coreState[f.faction].hp < this.coreMax * 0.55
    mind.slot = null
    mind.goal = null
    this.refreshAttackers(now)
    const seen = assess(f, this.fightersNear(f.x, f.z, BRAIN.leashRange + 3), {
      currentId: mind.target && mind.target.alive ? mind.target.id : -1,
      attackers: this.attackers,
      seed: Math.floor(now),
      friendly: this.friendlyFn,
    })

    // Tim 14 Dec: an ally who heard the player's call ("Charge!" / "Help me!") goes
    if (this.order && f.orderN === this.order.n && now < this.order.until) {
      const go = this.orderFocus(f, mind)
      if (go) return go
    }

    // Fortress Siege (10.6): the garrison holds its posts; the war band follows, holds or pushes
    if (this.assault) return this.assaultThink(f, mind, seen.target)

    // 1. Retreat
    if (now >= mind.retreatUntil) {
      const defending =
        f.role === 'defend' || (woundedCore && Math.hypot(f.x - home.x, f.z - home.z) < CITY.wallR)
      const verdict = retreatDecision({
        hpFrac: f.hp / f.maxHp,
        defending,
        nearestEnemy: seen.nearestDist,
        cooling: now < mind.retreatCoolUntil,
        seed: f.id * 7 + Math.floor(now),
      }, this.retreatTuning)
      if (verdict.retreat) {
        const towers = this.structures.filter(
          (s) => s.alive && s.faction === f.faction && s.kind === 'tower',
        )
        const spot = retreatPoint(f, home.spawn, towers)
        mind.retreatUntil = now + verdict.duration
        mind.retreatCoolUntil = mind.retreatUntil + BRAIN.retreatCooldown
        mind.retreatX = spot.x
        mind.retreatZ = spot.z
      }
    }
    if (now < mind.retreatUntil) {
      mind.target = null
      return { kind: 'point', x: mind.retreatX, z: mind.retreatZ }
    }

    // Last Stand (9.4): brutes walk past heroes to the gates and the Heartstone; slingers keep their distance
    if (this.stand && f.legion === 'brute' && seen.target) {
      const t = seen.target
      if (!bruteIgnores(Math.hypot(t.x - f.x, t.z - f.z))) {
        mind.target = t
        return { kind: 'unit', id: t.id }
      }
      // otherwise on with the march: a shut gate in the way becomes the target (breach)
      seen.target = null
    }
    if (this.stand && f.legion === 'slinger' && seen.target) {
      const t = seen.target
      mind.target = t
      const spot = slingSpot(f.x, f.z, t.x, t.z)
      if (spot) return { kind: 'point', x: spot.x, z: spot.z }
      f.yaw = Math.atan2(t.x - f.x, t.z - f.z)
      return { kind: 'point', x: f.x, z: f.z }
    }
    // Last Stand (9.3): an ally hero answers a downed teammate, then the plaza, then holds its post
    if (this.stand && f.hero) {
      const w = this.heroWorldNow()
      const call = heroCall(f, w)
      if (call?.kind === 'revive') {
        mind.target = null
        return { kind: 'point', x: call.at.x, z: call.at.z }
      }
      const post = call ? call.at : heroPost(f.hero, f, w)
      // fight what comes near the post; otherwise go back to it
      const t = seen.target
      if (t && Math.hypot(t.x - post.x, t.z - post.z) < HERO.leash) {
        if (mind.target !== t) {
          mind.slotBase = slotBase(f, t)
          mind.closing = false
        }
        mind.target = t
        mind.slot = slotOffset(f.id, mind.slotBase, this.attackers.get(t.id) ?? [])
        return { kind: 'unit', id: t.id }
      }
      mind.target = null
      const a = f.id * 2.399
      return { kind: 'point', x: post.x + Math.cos(a) * 1.5, z: post.z + Math.sin(a) * 1.5 }
    }
    // Last Stand (9.2): a downed teammate close by comes first, unless this hero is badly hurt
    if (this.stand && !this.foe(f.faction, this.element) && f.hp > f.maxHp * 0.3) {
      const down = this.downedNear(f, 25)
      if (down) {
        mind.target = null
        return { kind: 'point', x: down.x, z: down.z }
      }
    }

    // 2. Scored target with a slot on a ring around it
    if (seen.target) {
      const t = seen.target
      if (mind.target !== t) {
        mind.slotBase = slotBase(f, t)
        mind.closing = false
      }
      mind.target = t
      mind.slot = slotOffset(f.id, mind.slotBase, this.attackers.get(t.id) ?? [])
      return { kind: 'unit', id: t.id }
    }
    mind.target = null

    // 3. Same fallbacks as before
    if (f.stuckT > 0.55) {
      const wall = this.nearestStruct(f, 3.2)
      if (wall) return { kind: 'struct', id: wall.id }
    }
    // a foe inside the city walls (MASTER_PLAN 8.2) calls the defenders
    const intruder = this.nearestFighterNear(f.faction, home.x, home.z, CITY.wallR - 2)
    if (intruder && (f.role === 'defend' || woundedCore)) return { kind: 'unit', id: intruder.id }
    if (this.posts) {
      // Conquest: take and hold posts (defenders hold their own doorstep); with every post held, hunt.
      const team = this.view.teams[f.faction]
      // the first two of a side standing on a post it holds stay and hold it (MASTER_PLAN 5.3)
      if (f.role !== 'defend') {
        const held = this.holdingPost(f, team)
        if (held) {
          const a = f.id * 2.399
          return { kind: 'point', x: held.x + Math.cos(a) * 2.5, z: held.z + Math.sin(a) * 2.5 }
        }
      }
      const post = pickPost(this.posts.views, team, f.x, f.z, f.role === 'defend', `door-${f.faction}`, this.raiding(f.faction))
      if (post) {
        const a = f.id * 2.399
        const r = Math.min(post.radius - 2, 1.5 + (f.id % 3) * 1.4)
        this.setGoal(mind, post.id, post.x, post.z)
        return { kind: 'point', x: post.x + Math.cos(a) * r, z: post.z + Math.sin(a) * r }
      }
      // every post held: hunt the nearest foe (cores cannot be broken in Conquest)
      let prey: Fighter | null = null
      let pd = Infinity
      for (const o of this.fighters) {
        if (!o.alive || !this.foe(o.faction, f.faction)) continue
        const d = Math.hypot(o.x - f.x, o.z - f.z)
        if (d < pd) {
          pd = d
          prey = o
        }
      }
      if (prey) return { kind: 'unit', id: prey.id }
      return { kind: 'point', x: f.homeX, z: f.homeZ }
    }
    if (f.role === 'defend') return { kind: 'point', x: f.homeX, z: f.homeZ }
    if (f.role === 'skirmish' && Math.hypot(f.x, f.z) > 16) {
      this.setGoal(mind, 'centre', 0, 0)
      return { kind: 'point', x: 0, z: 0 }
    }
    const rival = this.rivalFor(f)
    if (!rival) return { kind: 'point', x: f.homeX, z: f.homeZ }

    // Last Stand: the horde never waits to gather, it keeps coming at the Heartstone
    if (this.stand) {
      this.setGoal(mind, `core:${rival}`, LAYOUTS[rival].x, LAYOUTS[rival].z)
      return { kind: 'core', faction: rival }
    }
    // 4. Gather 2-3 allies at the staging point before pushing a rival bastion
    const gather = gatherDecision(
      f,
      this.fighters,
      LAYOUTS[rival],
      home,
      { committed: now < mind.pushUntil, waited: mind.waitT, seed: f.id },
    )
    if (gather.push) {
      if (gather.commit) mind.pushUntil = now + BRAIN.pushHold
      mind.waitT = 0
      this.setGoal(mind, `core:${rival}`, LAYOUTS[rival].x, LAYOUTS[rival].z)
      return { kind: 'core', faction: rival }
    }
    mind.waitT += dt
    f.stuckT = 0
    this.setGoal(mind, `stage:${rival}`, gather.x, gather.z)
    return { kind: 'point', x: gather.x, z: gather.z }
  }

  /** Conquest: a side raids enemy gates as a whole, in waves (about a third of the time, 40 s at a time). */
  private raiding(faction: ElementId): boolean {
    return hash01(ORDER.indexOf(faction) + 11, Math.floor(this.matchTime / RAID_WAVE)) < RAID_SHARE
  }

  /** A dodge just started: its cool-down follows the class (Shinobi quicker, Vanguard slower). */
  private classDodge(f: Fighter): void {
    if (f.mv.dodgeCd > f.dodgeSeen + 0.01) f.mv.dodgeCd *= CLASSES[f.cls].dodgeCd
    f.dodgeSeen = f.mv.dodgeCd
  }

  // Officer auras (MASTER_PLAN 5.4), twice a second: allies near a Taishō hit harder and, out of a fight, heal.
  private refreshAuras(): void {
    if (this.matchTime < this.aurasAt) return
    const step = 0.5
    this.aurasAt = this.matchTime + step
    const aura = CLASSES.taisho.aura!
    const officers = this.fighters.filter((o) => o.alive && o.cls === 'taisho')
    const dists: number[] = []
    let inAura = 0
    for (const f of this.fighters) {
      if (!f.alive) continue
      dists.length = 0
      for (const o of officers) if (o !== f && !this.foe(o.faction, f.faction)) dists.push(Math.hypot(o.x - f.x, o.z - f.z))
      f.auraK = auraDamage(dists)
      if (f.auraK === 1) continue
      inAura++
      if (f.hp < f.maxHp && this.calmAround(f, 9)) f.hp = Math.min(f.maxHp, f.hp + aura.regen * step)
    }
    this.classStats.inAura = inAura
  }

  private setGoal(mind: BotMind, goal: string, x: number, z: number): void {
    mind.goal = goal
    mind.goalX = x
    mind.goalZ = z
  }

  /** The post `f` stays on to hold, if it is one of the first of its side standing on a post its side holds. */
  private holdingPost(f: Fighter, team: number): PostView | null {
    if (!this.posts) return null
    for (const [i, p] of this.posts.views.entries()) {
      if (p.owner !== team || p.progress < 0.999) continue
      // a side's own gates are its defenders' job; this is for posts it has taken
      const home = CONQUEST_POSTS[i].home
      if (home && this.view.teams[home] === team) continue
      if (Math.hypot(f.x - p.x, f.z - p.z) > p.radius) continue
      const ids: number[] = []
      for (const o of this.fighters) {
        if (!o.alive || o.role === 'player' || o.role === 'defend' || this.view.teams[o.faction] !== team) continue
        if (Math.hypot(o.x - p.x, o.z - p.z) <= p.radius) ids.push(o.id)
      }
      return holdsPost(f.id, ids) ? p : null
    }
    return null
  }

  // Squads (MASTER_PLAN 5.3): bots marching to the same place walk in a wedge behind a leader; some
  // squads arc round to a flank. Rebuilt twice a second.
  private refreshSquads(): void {
    if (this.matchTime < this.squadsAt) return
    this.squadsAt = this.matchTime + 0.5
    const marchers: Marcher[] = []
    this.squadBy.clear()
    for (const f of this.fighters) {
      if (!f.alive || f.role === 'player' || f.role === 'defend' || (f.command && f.commandT > 0)) continue
      const mind = this.minds.get(f)
      if (!mind || !mind.goal || mind.target || this.matchTime < mind.retreatUntil) continue
      if (mind.focus?.kind !== 'point' && mind.focus?.kind !== 'core') continue
      if (Math.hypot(f.x - mind.goalX, f.z - mind.goalZ) <= SQUAD.formUntil) continue
      marchers.push({ id: f.id, x: f.x, z: f.z, goal: `${f.faction}:${mind.goal}`, gx: mind.goalX, gz: mind.goalZ })
      this.squadBy.set(f.id, f)
    }
    this.squads = formSquads(marchers)
    // look plan Step 30.2: a squad's leader takes up the tall banner (and keeps it a while)
    for (const [id, slot] of this.squads) {
      const f = this.squadBy.get(id)
      if (f) f.bannerUntil = holdBanner(slot.rank, slot.size, f.bannerUntil, this.matchTime)
      // sound plan Step 4: a squad's leader calls the push when it sets off for a new goal
      if (f && slot.rank === 0 && slot.size >= 3) {
        const goal = this.minds.get(f)?.goal ?? ''
        if (this.pushGoal.get(f.id) !== goal) {
          this.pushGoal.set(f.id, goal)
          this.shout('push', f)
        }
      }
    }
    this.squadLag.clear()
    for (const [id, slot] of this.squads) {
      if (slot.rank === 0) continue
      const f = this.squadBy.get(id)
      const lead = this.squadBy.get(slot.leaderId)
      if (!f || !lead) continue
      const head = this.squadHeading(lead)
      const p = slotPoint(lead.x, lead.z, head.x, head.z, slot.rank, this.squadSpread(lead))
      const lag = Math.hypot(p.x - f.x, p.z - f.z)
      this.squadLag.set(slot.leaderId, Math.max(this.squadLag.get(slot.leaderId) ?? 0, lag))
    }
    this.squadStats.squads = 0
    this.squadStats.flanking = 0
    this.squadStats.inFormation = 0
    for (const slot of this.squads.values()) {
      if (slot.size < 2) continue
      this.squadStats.inFormation++
      if (slot.rank !== 0) continue
      this.squadStats.squads++
      if (slot.flank) this.squadStats.flanking++
    }
  }

  private squadHeading(lead: Fighter): { x: number; z: number } {
    const mind = this.minds.get(lead)
    const slot = this.squads.get(lead.id)
    if (!mind || !slot) return { x: Math.sin(lead.yaw), z: Math.cos(lead.yaw) }
    const w = leaderWaypoint(lead.x, lead.z, mind.goalX, mind.goalZ, slot.flank)
    return { x: w.x - lead.x, z: w.z - lead.z }
  }

  /** Where a marching bot in a squad walks (and the share of its speed), or null if it is not in formation. */
  /** Step 54.2: how far a squad's wedge has spread into a line (by its leader's distance to the goal). */
  private squadSpread(lead: Fighter): number {
    const lm = this.minds.get(lead)
    return lm && lm.goal ? lineSpread(Math.hypot(lead.x - lm.goalX, lead.z - lm.goalZ)) : 0
  }

  private squadMove(f: Fighter): { x: number; z: number; pace: number } | null {
    const slot = this.squads.get(f.id)
    if (!slot || slot.size < 2) return null
    const mind = this.minds.get(f)
    if (!mind || !mind.goal || mind.target) return null
    const lead = this.squadBy.get(slot.leaderId)
    const lm = lead ? this.minds.get(lead) : null
    if (!lead || !lead.alive || !lm || lm.target || !lm.goal) return null
    if (Math.hypot(lead.x - lm.goalX, lead.z - lm.goalZ) <= SQUAD.formUntil) return null
    if (slot.rank === 0) {
      const w = leaderWaypoint(f.x, f.z, mind.goalX, mind.goalZ, slot.flank)
      return { x: w.x, z: w.z, pace: leaderPace(this.squadLag.get(f.id) ?? 0) }
    }
    const head = this.squadHeading(lead)
    const p = slotPoint(lead.x, lead.z, head.x, head.z, slot.rank, this.squadSpread(lead))
    // aim a little ahead of the slot so the follower keeps walking with the squad instead of stopping on it
    const hl = Math.hypot(head.x, head.z) || 1
    return { x: p.x + (head.x / hl) * 1.5, z: p.z + (head.z / hl) * 1.5, pace: 1 }
  }

  // ---- NEW helper: walk to slot, then straight in ----
  private approachPoint(
    f: Fighter,
    focus: Focus,
    point: { x: number; z: number },
  ): { x: number; z: number } {
    if (focus.kind !== 'unit') return point
    const mind = this.minds.get(f)
    if (!mind || !mind.slot || !mind.target || mind.target.id !== focus.id) return point
    const sx = point.x + mind.slot.x
    const sz = point.z + mind.slot.z
    mind.closing = closeIn(
      mind.closing,
      Math.hypot(sx - f.x, sz - f.z),
      Math.hypot(point.x - f.x, point.z - f.z),
    )
    if (mind.closing) return point
    mind.dest.x = sx
    mind.dest.z = sz
    return mind.dest
  }

  private focusPoint(focus: Focus): { x: number; z: number } | null {
    if (focus.kind === 'point') return { x: focus.x, z: focus.z }
    if (focus.kind === 'core') {
      if (!this.coreState[focus.faction].alive) return null
      return { x: LAYOUTS[focus.faction].x, z: LAYOUTS[focus.faction].z }
    }
    if (focus.kind === 'unit') {
      const t = this.fighters.find((u) => u.id === focus.id && u.alive)
      return t ? { x: t.x, z: t.z } : null
    }
    const s = this.structures.find((st) => st.id === focus.id && st.alive)
    // a fortress gate or weak section is struck from in front of its outer face (10.9)
    return s ? (s.kind === 'breach' ? { x: s.aimX, z: s.aimZ } : { x: s.x, z: s.z }) : null
  }

  /**
   * Living fighters that may be within `range` of (x, z), from the fighter grid (speed pass): a bot picking
   * its target only scores fighters within BRAIN.leashRange, and the retreat check only asks whether a foe
   * is within BRAIN.retreatThreat, so the rest of a 400-fighter field need not be scored. A shared list,
   * valid until the next call; all fighters when the grid is empty or the range is large.
   */
  private nearFighters: Fighter[] = []
  private fightersNear(x: number, z: number, range: number): readonly Fighter[] {
    if (range > 60 || this.fgrid.size === 0) return this.fighters
    const out = this.nearFighters
    out.length = 0
    for (const k of cellsAround(x, z, range, CROWD_ARMY.cell, this.fcells)) {
      const list = this.fgrid.get(k)
      if (list) for (const o of list) out.push(o)
    }
    return out
  }

  private nearestFighterNear(faction: ElementId, x: number, z: number, range: number): Fighter | null {
    let best: Fighter | null = null
    let bestD = range
    // near: only the grid cells the range touches (8.3: hundreds of fighters made this the sim's top cost)
    if (range <= 60 && this.fgrid.size > 0) {
      for (const k of cellsAround(x, z, range, CROWD_ARMY.cell, this.fcells)) {
        const list = this.fgrid.get(k)
        if (!list) continue
        for (const other of list) {
          if (!other.alive || !this.foe(other.faction, faction)) continue
          const d = Math.hypot(other.x - x, other.z - z)
          if (d < bestD) {
            bestD = d
            best = other
          }
        }
      }
      return best
    }
    for (const other of this.fighters) {
      if (!other.alive || !this.foe(other.faction, faction)) continue
      const d = Math.hypot(other.x - x, other.z - z)
      if (d < bestD) {
        bestD = d
        best = other
      }
    }
    return best
  }

  /** A bot whose goal is behind a shut enemy door, and that is near it, goes for the door (MASTER_PLAN 8.2). */
  private breach(f: Fighter, focus: Focus): Focus {
    if (focus.kind === 'struct') return focus
    const point = this.focusPoint(focus)
    if (!point) return focus
    const i = doorBetween(f.x, f.z, point.x, point.z, this.citySpots)
    if (i < 0) return focus
    const gate = this.structures.find((s) => s.kind === 'gate' && s.faction === ORDER[i])
    if (!gate || !gate.alive || gate.open > 0.5 || !this.foe(gate.faction, f.faction)) return focus
    if (Math.hypot(gate.x - f.x, gate.z - f.z) > 18) return focus
    return { kind: 'struct', id: gate.id }
  }

  /** City doors (MASTER_PLAN 8.2): swing open while one of their own side is near and no foe is close. */
  private updateGates(dt: number): void {
    for (const s of this.structures) {
      if (s.kind !== 'gate') continue
      s.flash = Math.max(0, s.flash - dt)
      let ally = Infinity
      let foe = Infinity
      if (s.alive) {
        for (const f of this.fighters) {
          if (!f.alive) continue
          const d = Math.hypot(f.x - s.x, f.z - s.z)
          if (this.foe(f.faction, s.faction)) foe = Math.min(foe, d)
          else ally = Math.min(ally, d)
        }
      }
      const want = !s.alive || doorOpen(ally, foe) ? 1 : 0
      // heavy doors: about a second and a half to swing
      s.open = clamp(s.open + Math.sign(want - s.open) * dt * 0.7, 0, 1)
      const swing = smoothstep(s.open) * 1.45
      const l = s.mesh.getObjectByName('leafL')
      const r = s.mesh.getObjectByName('leafR')
      if (l) l.rotation.y = swing
      if (r) r.rotation.y = -swing
    }
  }

  private readonly spanPt = { x: 0, z: 0 }

  /** Where a structure is nearest to (x, z): its middle, or the nearest point of a long wall's line. */
  private structSpot(s: Structure, x: number, z: number): { x: number; z: number } {
    return nearOnSpan(s.x, s.z, s.yaw, s.span ?? 0, x, z, this.spanPt)
  }

  /** A shot flying higher than this above a structure's foot passes over it (m): the tall wall stops more. */
  private structTop(s: Structure): number {
    return s.span ? 2.8 + 1.72 * (tall('bulwark') - 1) : 2.8
  }

  private nearestStruct(from: Fighter, range: number): Structure | null {
    let best: Structure | null = null
    let bestD = range
    for (const s of this.structures) {
      if (!s.alive || !this.foe(s.faction, from.faction)) continue
      const d = Math.hypot(s.x - from.x, s.z - from.z)
      if (d < bestD) {
        bestD = d
        best = s
      }
    }
    return best
  }

  // Where a fighter's sound comes from (chest height), for the mixer's distance and pan.
  private soundAt(f: Fighter): SoundSpot {
    return { x: f.x, y: heightAt(f.x, f.z) + f.mv.y + 1.1, z: f.z }
  }

  // ---------------- Battle voices (sound plan Step 4) ----------------

  private speakerOf(f: Fighter): Speaker {
    return { kind: voiceKind({ hero: !!f.hero || f.role === 'player', legion: f.legion ?? null, playerSide: !this.foe(f.faction, this.element) }), seed: f.id }
  }

  /** Where the ear is: the player, or the camera when there is none. */
  private earAt(): { x: number; z: number } {
    const p = this.player()
    return p ? p : { x: this.camera.position.x, z: this.camera.position.z }
  }

  /** `f` may shout about `ev` (barks.ts decides; a line with no recording yet tries the wordless fallback). */
  private shout(ev: BarkEvent, f: Fighter, sure = false): boolean {
    if (this.phase !== 'play') return false
    const ear = this.earAt()
    const side = this.foe(f.faction, this.element) ? 'foe' : 'ally'
    const pick = pickBark(this.barkSt, {
      event: ev, side, seed: f.id, now: this.matchTime, dist: Math.hypot(f.x - ear.x, f.z - ear.z),
      chatter: getSettings().battleChatter, roll: sure ? 0 : Math.random(), pick: Math.random(),
    })
    if (!pick) return false
    const who = this.speakerOf(f)
    const at = f.role === 'player' ? undefined : this.soundAt(f)
    const said = this.audio.bark(pick.line, who, at) ? pick.line : pick.fallback && this.audio.bark(pick.fallback, who, at) ? pick.fallback : null
    if (!said) {
      cancelBark(this.barkSt, f.id, pick.line)
      this.voiceMade.quiet++
      return false
    }
    if (said !== pick.line) this.voiceMade.fallbacks++
    this.voiceMade.shouts++
    this.voiceMade.lines[`${ev}:${said}`] = (this.voiceMade.lines[`${ev}:${said}`] ?? 0) + 1
    return true
  }

  /** A wordless body sound from `f` (pain, a death cry, the effort of a strike), only near the ear. */
  private grunt(kind: 'effort' | 'pain' | 'cry' | 'breath', weight: number, f: Fighter): void {
    if (this.phase !== 'play') return
    const ear = this.earAt()
    if (f.role !== 'player' && Math.hypot(f.x - ear.x, f.z - ear.z) > 32) return
    if (this.audio.grunt(kind, weight, this.speakerOf(f), f.role === 'player' ? undefined : this.soundAt(f))) this.voiceMade.grunts++
  }

  /** A one-off the whole field hears (horn, drums, cheer, groan, bell, conch). */
  private battleEvent(kind: 'horn' | 'drums' | 'cheer' | 'groan' | 'volley' | 'bell' | 'conch', x?: number, z?: number): void {
    if (this.phase !== 'play' && this.phase !== 'intro') return
    this.audio.event(kind, x === undefined || z === undefined ? undefined : { x, y: heightAt(x, z) + 2, z })
    this.voiceMade.events++
  }

  /** The nearest living fighter on `side`'s side (not the player) within `r` of a point. */
  private nearestOfSide(side: ElementId, x: number, z: number, r: number, not?: Fighter): Fighter | null {
    let best: Fighter | null = null
    let bd = r
    for (const f of this.fightersNear(x, z, r)) {
      if (!f.alive || f === not || f.role === 'player' || this.foe(f.faction, side)) continue
      const d = Math.hypot(f.x - x, f.z - z)
      if (d < bd) {
        bd = d
        best = f
      }
    }
    return best
  }

  /** Voices of a blow (from hurtFighter): pain, the attacker's kiai on a heavy, a cry for help as health runs low. */
  private hitVoices(victim: Fighter, attacker: Fighter | null, damage: number, blocked: boolean, heavy: boolean): void {
    if (damage <= 0) return
    if (attacker && attacker !== victim && attacker.alive) {
      if (heavy) this.shout('strike', attacker)
      else if (Math.random() < 0.2) this.grunt('effort', 0.4, attacker)
    }
    if (blocked || victim.hp <= 0) return
    if (Math.random() < 0.45) this.grunt('pain', Math.min(1, (damage / victim.maxHp) * 3), victim)
    const was = victim.hp + damage
    const low = victim.maxHp * 0.3
    if (was > low && victim.hp <= low) {
      if (victim.role === 'player') this.callOrder('help')
      else this.shout('hurt', victim)
    }
  }

  /** Voices of a fall (from fell): the death cry, a friend's "Man down!", the killer's cheer. */
  private fallVoices(victim: Fighter, attacker: Fighter | null): void {
    this.grunt('cry', 1, victim)
    const friend = this.nearestOfSide(victim.faction, victim.x, victim.z, 15, victim)
    if (friend) this.shout('allyDown', friend)
    if (attacker && attacker.alive && attacker.role !== 'player') this.shout('kill', attacker)
  }

  /**
   * The player's call (Tim 14 Dec: "help me", "charge"): the player shouts it and allies within 30 m answer
   * ("Yes, lord!") and go: on a charge for the foe nearest where the player is going, on a call for help for
   * whoever is on the player, else to the player. A short line on screen says it too.
   */
  private callOrder(kind: 'charge' | 'help'): void {
    const p = this.player()
    if (!p?.alive || this.matchTime < this.orderCd) return
    this.orderCd = this.matchTime + 6
    const n = ++this.orderNo
    const ahead = kind === 'charge' ? 7 : 0
    this.order = { kind, n, until: this.matchTime + (kind === 'charge' ? 7 : 6), x: p.x + Math.sin(p.yaw) * ahead, z: p.z + Math.cos(p.yaw) * ahead }
    const me = this.speakerOf(p)
    if (getSettings().battleChatter !== 'off') {
      if (this.audio.bark(kind === 'charge' ? 'charge' : 'helpMe', me) || (kind === 'charge' && this.audio.bark('warCry', me))) this.voiceMade.shouts++
    }
    let heard = 0
    let answered = 0
    for (const f of this.fightersNear(p.x, p.z, 30)) {
      if (!f.alive || f === p || f.role === 'player' || this.foe(f.faction, this.element)) continue
      if (Math.hypot(f.x - p.x, f.z - p.z) > 30) continue
      f.orderN = n
      heard++
      const m = this.minds.get(f)
      if (m) m.nextThink = 0
      if (answered < 2 && this.shout('order', f, true)) answered++
    }
    this.voiceMade.orders++
    this.voiceMade.answered += heard
    if (heard > 0) {
      this.hint(kind === 'charge' ? '"Charge!" Your soldiers charge with you.' : '"Help me!" Your soldiers come to you.')
      this.hintT = 1.8
    }
  }

  /** Where an ally who heard the player's call goes, or null to think as usual. */
  private orderFocus(f: Fighter, mind: BotMind): Focus | null {
    const o = this.order
    const p = this.player()
    if (!o || !p?.alive) return null
    let best: Fighter | null = null
    let bd = o.kind === 'charge' ? 16 : 8
    for (const e of this.fightersNear(o.x, o.z, bd)) {
      if (!e.alive || !this.foe(e.faction, f.faction)) continue
      const d = Math.hypot(e.x - (o.kind === 'charge' ? o.x : p.x), e.z - (o.kind === 'charge' ? o.z : p.z))
      if (d < bd) {
        bd = d
        best = e
      }
    }
    if (best) {
      if (mind.target !== best) {
        mind.slotBase = slotBase(f, best)
        mind.closing = false
      }
      mind.target = best
      mind.slot = slotOffset(f.id, mind.slotBase, this.attackers.get(best.id) ?? [])
      return { kind: 'unit', id: best.id }
    }
    if (o.kind === 'help' || Math.hypot(p.x - f.x, p.z - f.z) > 7) {
      mind.target = null
      const a = f.id * 2.399
      return { kind: 'point', x: p.x + Math.cos(a) * 2.5, z: p.z + Math.sin(a) * 2.5 }
    }
    return null
  }

  /** What sounds for as long as it lasts: the moves' streams, walls and shots, the guard held up (src/audio/held-events.ts). */
  private stepHeldSounds(): void {
    if (this.phase !== 'play' || this.paused || this.overlayOpen()) return this.audio.hold(null)
    const p = this.player()
    this.audio.hold(() => heldIn({
      things: this.bending?.world.things,
      shots: this.bendShots.filter((b) => !b.done && !b.glanced).map((b) => ({ key: b.mesh.id, el: b.owner.bendEl, x: b.shot.x, y: b.shot.y - heightAt(b.shot.x, b.shot.z), z: b.shot.z })),
      walls: this.kit.standing(),
      twisters: this.sig.twisters,
      guard: p?.alive && p.grd.holding ? p.bendEl : null,
    }))
  }

  /** The battle bed (audio.battleBed) four times a second: fighters in a fight near the ear and further off. */
  private stepBattleBed(): void {
    this.stepHeldSounds()
    if (this.phase !== 'play' || this.paused) {
      if (this.bedAt >= 0) this.audio.battleBed({ near: 0, far: 0 })
      this.bedAt = -1
      return
    }
    if (this.bedAt >= 0 && this.matchTime < this.bedAt) return
    this.bedAt = this.matchTime + 0.25
    const ear = this.earAt()
    const busy: { d: number }[] = []
    for (const f of this.fighters) {
      if (!f.alive || (f.swing < 0 && f.hitT > 1.5)) continue
      busy.push({ d: Math.hypot(f.x - ear.x, f.z - ear.z) })
    }
    const bed = bedCount(busy)
    if (this.horde) {
      const near = countNear(this.horde, ear.x, ear.z, 20)
      bed.near += Math.round(near * 0.5)
      bed.far += Math.round((countNear(this.horde, ear.x, ear.z, 120) - near) * 0.25)
    }
    this.audio.battleBed(bed)
  }

  private coreSpot(id: ElementId): SoundSpot {
    const l = LAYOUTS[id]
    return { x: l.x, y: heightAt(l.x, l.z) + 2, z: l.z }
  }

  private trySwing(f: Fighter, forced: boolean): void {
    if (!f.alive || f.swing >= 0 || f.cooldown > 0) return
    // Duel: a chain goes on, a new attack waits for its turn (duel-pace.ts)
    const pace = forced ? null : this.paceOf(f)
    if (pace) {
      const act = this.botAct(f)
      if (act.comboLeft > 0 && !mayChain(pace)) act.comboLeft = 0
      if (act.comboLeft <= 0 && !mayAttack(pace, 'chain')) return
    }
    const big = !pace || pace.cool.heavy <= 0
    if (!forced && !this.aiWantsSwing(f)) return
    if (f.role !== 'player' && big && this.tryEnding(f)) { // combat-depth 28: bots end a Broken foe too
      f.cooldown = f.period * 2
      return
    }
    if (f.role !== 'player' && !forced && this.depth) {
      // combat-depth 34: no third parties: bots near a standoff hold back through it and 8 s after
      if ((this.sOff || this.holdBackUntil > this.matchTime) && this.sOff?.foe !== f) {
        const pl = this.player()
        if (pl && Math.hypot(pl.x - f.x, pl.z - f.z) < STANDOFF.holdBackRange) {
          f.cooldown = 0.5
          return
        }
      }
      if (this.sOff?.foe === f) return
      if (big && this.botPeril(f)) return // combat-depth 31
      // combat-depth 31: attack tokens: only so many start a swing on the player at once; the rest wait their turn
      const tg = this.minds.get(f)?.target
      if (tg && tg.role === 'player' && !takeToken(this.tokens, f.id, this.matchTime, this.skillName(f))) {
        f.cooldown = 0.25
        return
      }
    }
    // the open battles take turns at the player too: the rest of a crowd waits (peril.ts)
    if (f.role !== 'player' && !forced && !this.depth && TURN_MODES.includes(this.mode.id)) {
      const tg = this.minds.get(f)?.target
      if (tg && tg.role === 'player' && !takeToken(this.tokens, f.id, this.matchTime, this.skillName(f))) {
        f.cooldown = 0.2 + Math.random() * 0.15
        return
      }
    }
    // combat-depth 17: a bot captain may open with a charged heavy or end its chain with an ender
    if (f.role !== 'player' && this.depth && big && this.isBotCaptain(f)) {
      if (heavyBusy(this.heavyOf(f))) return
      const act = this.botAct(f)
      const lights = act.comboLeft > 0 ? act.comboLen - act.comboLeft : 0
      const tgt = this.minds.get(f)?.target ?? null
      // combat-depth 24-27: Surge first (same meter and rules as the player)
      const spend = tgt ? botSurge(this.skillName(f), segments(this.surgeOf(f)), this.breathReady(f), Math.hypot(tgt.x - f.x, tgt.z - f.z), Math.random()) : null
      if (spend === 'lastBreath' && this.startUlt(f, 'lastBreath')) {
        act.comboLeft = 0
        f.cooldown = f.period * 2
        return
      }
      if (spend === 'ultimate' && this.startUlt(f, 'ultimate')) {
        act.comboLeft = 0
        f.cooldown = f.period * 2
        return
      }
      if (spend === 'strike' && this.startSurgeStrike(f)) {
        act.comboLeft = 0
        f.cooldown = f.period * 1.5
        return
      }
      const plan = botHeavy(this.skillName(f), lights, act.comboLeft === 1, tgt ? { cls: tgt.cls, blocking: tgt.grd.holding } : null, Math.random(), Math.random())
      if (plan) {
        this.botStartHeavy(f, plan.kind, plan.hold, tgt)
        act.comboLeft = 0
        f.cooldown = f.period * 1.5
        return
      }
    }
    f.swing = 0
    f.cooldown = f.period
    this.paceBegan(f, 'chain')
    f.hits.length = 0
    if (f.role === 'player') this.audio.swing()
    else {
      if (Math.random() < 0.25) this.audio.swing(this.soundAt(f))
      // Bots chain hits (MASTER_PLAN 5.1): quick follow-ups, then a longer rest, so the average pace (and
      // damage) is the same as single swings at every difficulty.
      const act = this.botAct(f)
      if (act.comboLeft <= 0) {
        act.comboLen = comboLength(this.skillOf(f), Math.random())
        act.comboLeft = act.comboLen
        if (act.comboLen > 1) this.botStats.chains++
      }
      this.botStats.swings++
      if (this.trialBeat && f === this.duelFoe) this.trialStats.swings++
      act.comboLeft--
      if (act.comboLeft <= 0) act.apart = Math.random()
      if (this.labDummy?.id !== f.id) f.swingStep = chainStep(act.comboLen, act.comboLeft)
      const gap = f.period * BOT_CHAIN_GAP
      f.cooldown = act.comboLeft > 0 ? gap : f.period * act.comboLen - gap * (act.comboLen - 1)
      // combat-depth 9: press a broken foe
      const tgt = this.minds.get(f)?.target
      if (tgt && this.fight.isBroken(tgt.id)) f.cooldown *= this.botCombat(f).pressBroken
    }
    // Step 41.3: bots step in too, as far as their skill allows
    if (f.role !== 'player') {
      const t = this.stepInTarget(f, f.yaw)
      if (t) this.startStepIn(f, t, f.reach, this.swingHit(f), this.stepInShare(f))
    }
    if (pace) this.blowIn = blowLead(pace, this.swingHit(f), this.botAct(f).comboLeft === this.botAct(f).comboLen - 1)
    this.warnSwing(f, pace ? this.blowIn : this.swingHit(f))
  }

  private swingHit(f: Fighter): number {
    return f.swingStep > 0 ? COMBOS[f.bendEl][f.swingStep].hitAt : SWING_HIT
  }

  private swingDur(f: Fighter): number {
    return f.swingStep > 0 ? COMBOS[f.bendEl][f.swingStep].dur : SWING
  }

  /** A bot's blow under way: it lands, with its element behind it, and is over. */
  private stepSwing(f: Fighter, dt: number): void {
    if (f.swing < 0) return
    const at = this.swingHit(f)
    const was = f.swing
    // Duel: the foe draws its blows back long enough to be read
    f.swing += was < at && this.paceOf(f) && this.blowIn > at ? (dt * at) / this.blowIn : dt
    if (was < at && f.swing >= at) {
      this.connectSwing(f, this.pairBend ? COMBOS[f.bendEl][f.swingStep] : null)
      this.punchBurst(f, f.swingStep, isKick(f.bendEl, f.swingStep))
      if (f.swingStep === COMBO_LAST) this.audio.comboFinish(f.bendEl, this.soundAt(f))
    }
    if (f.swing >= this.swingDur(f)) f.swing = -1
  }

  /** Step 41: the foe a strike steps in to: the lock-on target, else the nearest foe within reach of a step in front. */
  private stepInTarget(f: Fighter, facing: number): Fighter | null {
    if (!f.mv.grounded || f.stunT > 0) return null
    if (f.role === 'player') {
      const lock = this.stance.on ? this.lockTarget() : null
      if (lock) return lock
    }
    let best: Fighter | null = null
    let bestD = STEP_IN.to
    for (const o of this.fightersNear(f.x, f.z, STEP_IN.to)) {
      if (o === f || !o.alive || !this.foe(f.faction, o.faction)) continue
      const d = Math.hypot(o.x - f.x, o.z - f.z)
      if (d > bestD) continue
      const off = Math.atan2(Math.sin(Math.atan2(o.x - f.x, o.z - f.z) - facing), Math.cos(Math.atan2(o.x - f.x, o.z - f.z) - facing))
      if (Math.abs(off) > STEP_IN.cone) continue
      bestD = d
      best = o
    }
    return best
  }

  private startStepIn(f: Fighter, t: Fighter, reach: number, hitAt: number, share: number): void {
    const d = Math.hypot(t.x - f.x, t.z - f.z)
    const go = stepInDistance(d, reach, share)
    if (go <= 0.02) return
    const time = stepInTime(hitAt)
    f.stepVx = ((t.x - f.x) / d) * (go / time)
    f.stepVz = ((t.z - f.z) / d) * (go / time)
    f.stepT = time
    if (f.role === 'player') this.stepIns++
  }

  /** The step-in's velocity this tick (zero when none). */
  private stepInVel(f: Fighter, dt: number): [number, number] {
    if (f.stepT <= 0) return [0, 0]
    // share of this tick still inside the slide, so the distance comes out right at any frame rate
    const k = Math.min(1, f.stepT / Math.max(dt, 1e-6))
    f.stepT -= dt
    return [f.stepVx * k, f.stepVz * k]
  }
  private stepIns = 0
  private stepInShare(f: Fighter): number {
    return STEP_IN.bot[this.levelOf(f)]
  }

  // Conquest set-up for a new match (nothing in other modes).
  private setupPosts(): void {
    this.posts = null
    this.postVis?.clear()
    for (const m of this.postMarks) m.remove()
    this.postMarks = []
    const row = document.getElementById('ebk-posts')
    if (row) row.hidden = !this.mode.systems.posts
    if (!this.mode.systems.posts) return
    const teams = this.view.teams
    this.posts = new Posts(CONQUEST_POSTS, startOwners(teams), startTickets(teams).map((t) => Math.round(t * this.armyK)))
    this.view.tickets = this.posts.tickets
    if (!this.postVis) this.postVis = new PostVisuals(this.scene)
    this.postVis.build(this.posts.views, (t) => this.teamColor(t))
    if (row) {
      for (const p of this.posts.views) {
        const m = document.createElement('i')
        m.className = 'ebk-post'
        m.title = p.name
        row.append(m)
        this.postMarks.push(m)
      }
    }
  }

  // A team's colour: the player's own element for the player's team, else the first bastion on it.
  private teamColor(team: number): number {
    if (team === this.view.teams[this.element]) return teamHex(this.element, this.teamColors)
    const id = ORDER.find((o) => this.view.teams[o] === team)
    return id ? teamHex(id, this.teamColors) : 0xe8e2d2
  }

  // Conquest each tick: who stands on which post, captures, bleeding, teams running out.
  private tickPosts(dt: number): void {
    const posts = this.posts
    if (!posts) return
    const units = this.postUnits
    let n = 0
    for (const f of this.fighters) {
      if (!f.alive) continue
      // fighters high in flight do not hold a post
      if (f.mv.y > 3) continue
      let u = units[n]
      if (!u) units[n] = u = { team: 0, x: 0, z: 0, alive: true }
      u.team = this.view.teams[f.faction]
      u.x = f.x
      u.z = f.z
      u.alive = true
      n++
    }
    units.length = n
    const mine = this.view.teams[this.element]
    for (const e of posts.update(dt, units)) {
      if (e.type === 'captured') {
        const p = posts.views.find((v) => v.id === e.postId)!
        {
          const side = ORDER.find((o) => this.view.teams[o] === e.team)
          const taker = side ? this.nearestOfSide(side, p.x, p.z, 25) : null
          if (taker) this.shout('postTaken', taker, true)
          if (e.team === mine) this.battleEvent('conch', p.x, p.z)
        }
        if (e.team === mine) {
          this.stats.posts++
          this.hint(`${p.name} is ours.`)
          this.hintT = 2.5
          this.audio.summon()
        }
      } else if (e.type === 'neutralized' && e.from === mine) {
        const p = posts.views.find((v) => v.id === e.postId)!
        const loser = this.nearestOfSide(this.element, p.x, p.z, 40)
        if (loser) this.shout('postLost', loser, true)
        this.battleEvent('bell', p.x, p.z)
        this.hint(`${p.name} is lost.`)
        this.hintT = 2.5
        this.minimap?.ping(p.x, p.z, '#ff5a36')
        this.audio.deny()
      } else if (e.type === 'out' && e.team !== mine) {
        const names = ORDER.filter((o) => this.view.teams[o] === e.team).map((o) => ELEMENTS[o].bastion).join(' and ')
        this.hint(`${names} ${names.includes(' and ') ? 'are' : 'is'} out of tickets.`)
        this.hintT = 3
      }
    }
  }

  // The rival bastion a bot marches on: the nearest, or (Samurai and Shogun) a clearly weaker core.
  private rivalFor(f: Fighter): ElementId | null {
    // Last Stand: the horde goes for the Heartstone
    if (this.stand && this.foe(f.faction, this.element)) return this.coreState[this.element].alive ? this.element : null
    const view = this.matchView()
    const nearest = enemyBastion(f.faction, view)
    if (!nearest) return null
    const cores: { id: ElementId; hp: number }[] = []
    for (const id of ORDER) {
      if (id === f.faction || !this.foe(id, f.faction) || bastionOut(view, id)) continue
      cores.push({ id, hp: this.coreState[id].hp / this.coreMax })
    }
    return pickRivalCore(this.skill, nearest, cores, hash01(f.id, 51))
  }

  private botAct(f: Fighter): BotAct {
    let a = this.acts.get(f)
    if (!a) {
      a = { pressAt: -1, releaseAt: -1, comboLeft: 0, comboLen: 1, dodgeX: 0, dodgeZ: 0, dodgeAt: -1, scanT: Math.random() * 0.1, flyThinkT: 1 + Math.random(), flyUntil: -1, flyJumpT: -1, eyes: newEyes(), faceX: 0, faceZ: 1, faceUntil: -1, jumpAt: -1, flipAt: -1, wallAt: -1, punishUntil: -1, airAt: -1, apart: Math.random() }
      this.acts.set(f, a)
    }
    return a
  }

  // A sword is coming down in `hitIn` seconds: bots in front of it in reach may plan a guard.
  /** combat-depth 30: a glint on an enemy's attack (light / heavy by the time to contact; gold when unblockable) */
  private addTell(att: Fighter, hitIn: number, kind: TellKind = tellKind(hitIn)): void {
    const p = this.player()
    if (!this.depth || !p || att === p || !this.foe(att.faction, p.faction)) return
    if (!tellSeen(Math.hypot(att.x - p.x, att.z - p.z), this.fight.target === att.id)) return
    this.tellF.set(att.id, att)
    this.tellVis.add(att.id, kind, att.bendEl, hitIn, this.matchTime)
  }

  private warnSwing(att: Fighter, hitIn: number, range = att.reach + 2.5, minDot = 0.2): void {
    if (att.role !== 'player') this.addTell(att, hitIn) // combat-depth 30
    const fx = Math.sin(att.yaw)
    const fz = Math.cos(att.yaw)
    for (const v of this.fighters) {
      if (v === att || !v.alive || v.role === 'player' || !this.foe(v.faction, att.faction)) continue
      const dx = v.x - att.x
      const dz = v.z - att.z
      const d = Math.hypot(dx, dz)
      if (d > range || (d > 0.5 && (dx * fx + dz * fz) / d < minDot)) continue
      const act = this.botAct(v)
      if (this.matchTime < act.releaseAt) continue
      const plan = guardPlan(this.skillOf(v), hitIn, [Math.random(), Math.random(), Math.random()])
      if (!plan) continue
      // combat-depth 9: by skill, a perfect dodge instead, or a guard timed as a perfect / normal parry or a block
      const bc = this.botCombat(v)
      if (Math.random() < bc.perfectDodge && !isDodging(v.mv) && v.mv.dodgeCd <= 0 && hitIn > 0.08 && plan.pressIn < hitIn - 0.06) {
        const side = Math.random() < 0.5 ? 1 : -1
        act.dodgeAt = this.matchTime + hitIn - 0.06
        act.dodgeX = (-dz / (d || 1)) * side
        act.dodgeZ = (dx / (d || 1)) * side
        continue
      }
      this.botStats.guards++
      const press = guardPress(plan.pressIn, hitIn, guardKind(bc, Math.random()))
      act.pressAt = this.matchTime + press
      act.releaseAt = this.matchTime + Math.max(plan.releaseIn, Math.max(press, hitIn) + bc.keepBlock)
    }
  }

  // A flying bot: the launch burst and sound, then a light trail of its element (the full flight props,
  // jets, spout, slab and glider, are only built for the player).
  private botFlightFx(f: Fighter, dt: number): void {
    const kind = FLIGHT[f.faction].kind
    const g = heightAt(f.x, f.z)
    const y = g + f.mv.y
    if (f.mv.flightStarted) {
      this.audio.elementCues(FLIGHT_SFX[kind].start, 0.8, this.soundAt(f))
      this.fx.cast(f.faction, f.x, f.z, f.yaw)
      return
    }
    if (Math.random() > dt * 24) return
    const vx = f.mv.vx * 0.3
    const vz = f.mv.vz * 0.3
    const jx = (Math.random() - 0.5) * 0.5
    const jz = (Math.random() - 0.5) * 0.5
    if (kind === 'jet') this.fx.ember(f.x + jx, y + 0.1, f.z + jz, g, -vx, -vz)
    else if (kind === 'spout') this.fx.drop(f.x + jx, y + 0.2, f.z + jz, g, -vx, -vz)
    else if (kind === 'surf') this.fx.pebble(f.x + jx, y - 0.2, f.z + jz, g, -vx, -vz)
    else this.fx.leaf(f.x + jx, y + 0.4, f.z + jz, -vx, 0.8, -vz)
  }

  // No foe within r metres.
  private calmAround(f: Fighter, r: number): boolean {
    for (const o of this.fighters) {
      if (o.alive && this.foe(o.faction, f.faction) && Math.hypot(o.x - f.x, o.z - f.z) < r) return false
    }
    return true
  }

  // Dodging bending shots and flying to far targets (MASTER_PLAN 5.1). Writes into the move intent.
  private botMoves(f: Fighter, act: BotAct, it: MoveIntent, aim: { x: number; z: number }, dt: number): void {
    // a dodge seen earlier, once the reaction time has passed
    if (act.dodgeAt >= 0 && this.matchTime >= act.dodgeAt) {
      act.dodgeAt = -1
      this.botStats.dodges++
      it.dodge = true
      it.wantX = act.dodgeX * f.speed
      it.wantZ = act.dodgeZ * f.speed
    }
    act.scanT -= dt
    if (act.scanT <= 0 && act.dodgeAt < 0 && !isDodging(f.mv) && f.mv.dodgeCd <= 0) {
      act.scanT = 0.1
      for (const b of this.bendShots) {
        const sh = b.shot
        if (!sh.alive || !this.foe(b.owner.faction, f.faction)) continue
        const dy = sh.y - (heightAt(f.x, f.z) + f.mv.y + 1)
        if (Math.abs(dy) > 1.1 + b.move.radius + 1) continue
        const view = { rx: sh.x - f.x, rz: sh.z - f.z, vx: sh.vx, vz: sh.vz, reach: b.move.radius + f.radius + 0.4 }
        const dir = dodgeShot(this.skillOf(f), view, [Math.random(), Math.random()])
        if (dir) {
          // it reacts after its reaction time; the roll itself is what dodgeShot checked there is time for
          act.dodgeAt = this.matchTime + this.skillOf(f).react * 0.5
          act.dodgeX = dir.x
          act.dodgeZ = dir.z
          break
        }
      }
      // tower shots too (MASTER_PLAN 5.3): bolts along their path, lobs round where they will burst
      for (const sh of this.shots) {
        if (act.dodgeAt >= 0) break
        if (!sh.alive || !this.foe(sh.faction, f.faction)) continue
        const type = TOWERS[sh.faction]
        const view = { rx: sh.x - f.x, rz: sh.z - f.z, vx: sh.vx, vz: sh.vz, reach: type.splash + f.radius + 0.4 }
        const dir = dodgeShot(this.skillOf(f), view, [Math.random(), Math.random()])
        if (dir) {
          act.dodgeAt = this.matchTime + this.skillOf(f).react * 0.5
          act.dodgeX = dir.x
          act.dodgeZ = dir.z
        }
      }
    }
    // flight: captains only, toward something far away
    if (!it.flight) return
    const far = Math.hypot(aim.x - f.x, aim.z - f.z)
    act.flyThinkT -= dt
    if (act.flyThinkT <= 0 && act.flyUntil < this.matchTime) {
      act.flyThinkT = 3
      if (wantsFlight(this.skillOf(f), far, f.mv.grounded, Math.random())) {
        act.flyUntil = this.matchTime + it.flight.duration
        act.flyJumpT = 0
        this.botStats.flights++
        if (f === this.duelFoe && this.trialBeat) this.trialStats.flights++
      }
    }
    if (act.flyUntil > this.matchTime) {
      if (far < 10 && f.mv.flying) {
        act.flyUntil = -1
        return
      }
      if (act.flyJumpT === 0) it.jump = true
      act.flyJumpT += dt
      it.jumpHeld = true
    }
  }

  /** Between two chains, with the player or a captain in front of it: this bot stands off (a duel's own rhythm aside). */
  private keepsAway(f: Fighter, act: BotAct, d: number): boolean {
    if (act.comboLeft > 0 || (f.legion && f.legion !== 'warlord') || this.labDummy) return false
    const t = this.minds.get(f)?.target
    if (!t?.alive || (t.role !== 'player' && !this.isBotCaptain(f))) return false
    const keep = keepAway(STYLE[f.bendEl], f.reach, f.cooldown, act.apart)
    return keep > 0 && d < keep + 1.5
  }

  /** What a bot sees of the player's bending and does about it (bot-react.ts), and getting out of the air again. */
  private botReads(f: Fighter, act: BotAct, it: MoveIntent): void {
    const now = this.matchTime
    const st = STYLE[f.bendEl]
    // thrown up by a blow: catch itself, the light-footed with a flip on top
    if (f.mv.grounded || f.mv.flying || act.flyUntil > now) act.airAt = -1
    else if (act.airAt < 0 && act.jumpAt < 0 && act.flipAt < 0 && f.mv.y > READ.air) {
      act.airAt = now
      if (Math.random() < READ_SKILL[this.levelOf(f)].recover) {
        act.jumpAt = now + this.skillOf(f).react
        act.flipAt = st.hop > 1.5 ? act.jumpAt + 0.3 : -1
        act.dodgeX = Math.cos(f.yaw) * (f.strafeSide || 1)
        act.dodgeZ = -Math.sin(f.yaw) * (f.strafeSide || 1)
        this.botStats.catches++
      }
    }
    if (act.jumpAt >= 0 && now >= act.jumpAt) {
      act.jumpAt = -1
      act.airAt = now
      it.jump = true
      it.jumpHeld = false
    } else if (act.flipAt >= 0 && now >= act.flipAt) {
      act.flipAt = -1
      if (!f.mv.grounded) {
        it.jump = true
        it.flip = f.strafeSide < 0 ? 'left' : 'right'
        it.wantX = act.dodgeX * f.speed
        it.wantZ = act.dodgeZ * f.speed
      }
    }
    const p = this.player()
    const field = this.bendField
    if (!p?.alive || !this.foe(f.faction, p.faction)) return
    const d = Math.hypot(p.x - f.x, p.z - f.z)
    if (act.wallAt >= 0 && now >= act.wallAt) {
      act.wallAt = -1
      if (f.mv.grounded && f.swing < 0 && f.kitCd <= 0 && this.kit.wallUp(f.id) < 0 && this.botKit(f, p, 'wall')) this.botStats.walls++
    }
    // the player has spent a big move, a heavy or the end of a chain on nothing: in, before they are ready again
    if (d < f.reach + READ.punish.past && this.minds.get(f)?.target === p) {
      const hv = this.depth ? this.heavies.get(p.id) : undefined
      const bend = field ? spentFor(field.who.bend) : 0
      const [held, serial] = bend > 0 ? [bend, field!.who.bend.serial] : hv?.phase === 'recover' ? [0.4, -2 - this.heavyPressAt] : [this.missedAt + 0.6 - now, -1e6 - this.missedAt]
      if (wantsPunish(this.levelOf(f), act.eyes, serial, held, d, f.reach, Math.random())) {
        act.punishUntil = now + 0.7
        act.comboLeft = 0
        f.cooldown = Math.min(f.cooldown, this.skillOf(f).react * 0.6)
        if (this.trialBeat && f === this.duelFoe) this.trialWhiff = true
        this.botStats.punishes++
      }
    }
    if (!field || now < act.releaseAt || act.dodgeAt >= 0 || act.jumpAt >= 0 || act.wallAt >= 0 || isDodging(f.mv)) return
    const pace = this.paceOf(f)
    if (pace && pace.wary > 0) return
    const g = spot(field, { x: f.x, z: f.z, vx: f.mv.vx, vz: f.mv.vz }, f.id, act.eyes, now)
    if (!g) return
    this.botStats.seen++
    const can = {
      captain: this.isBotCaptain(f) || f === this.duelFoe,
      dodge: f.mv.dodgeCd <= 0,
      jump: f.mv.grounded,
      wall: f.mv.grounded && f.kitCd <= 0 && this.kit.live() < BOT_KIT.live && this.kit.wallUp(f.id) < 0 && (!f.legion || f.legion === 'warlord'),
    }
    const a = answerTo(g, can, this.skillOf(f), this.botCombat(f), st, Math.random)
    if (!a) return
    if (pace) answered(pace)
    if (a.kind === 'guard') {
      act.pressAt = now + a.at
      act.releaseAt = act.faceUntil = now + a.until
      act.faceX = a.x
      act.faceZ = a.z
      this.botStats.guards++
    } else if (a.kind === 'wall') act.wallAt = now + a.at
    else {
      act.dodgeX = a.x
      act.dodgeZ = a.z
      if (a.kind === 'dodge') act.dodgeAt = now + a.at
      else {
        act.jumpAt = now + a.at
        act.flipAt = a.flip ? act.jumpAt + 0.28 : -1
        this.botStats.jumps++
      }
    }
  }
  /** the player's bending this tick (null: none, or Trial 2's), and when the last blow of a chain of theirs hit nothing */
  private bendField: BendField | null = null
  private missedAt = -9

  private aiWantsSwing(f: Fighter): boolean {
    if (this.trialBeat && f === this.duelFoe && !beatSwings(this.trialBeat)) return false
    const mind = this.minds.get(f)
    if (mind && this.matchTime < mind.retreatUntil) return false
    if (this.fight.bal.size > 0 && backsOff(this.botCombat(f), this.fight.balanceShare(f.id))) return false // combat-depth 9
    const focus = this.pickFocus(f)
    if (focus.kind === 'point') return false
    const point = this.focusPoint(focus)
    if (!point) return false
    const extra = focus.kind === 'core' ? 1.7 : focus.kind === 'struct' ? 1.15 + this.breachPad(focus.id) : 0.5
    return Math.hypot(point.x - f.x, point.z - f.z) <= f.reach + extra
  }

  /** A fortress gate or weak section (10.9): struck from its approach spot; a little slack round it for the crowd. */
  private breachPad(id: number): number {
    const s = this.structures.find((q) => q.id === id)
    return s?.kind === 'breach' ? 0.6 : 0
  }

  /** A blow lands now; how many it hit. */
  private connectSwing(f: Fighter, combo: ComboHit | null = null): number {
    if (this.pairBend) return this.bending!.punch(f, combo ?? COMBOS[f.bendEl][0]) === 'miss' ? 0 : 1
    const minDot = combo ? combo.minDot : f.role === 'player' ? 0.32 : 0.0
    const reach = f.reach + (combo?.reach ?? 0)
    // Structures and cores read the attacker's damage, so scale it for this one hit.
    const baseDamage = f.damage
    if (combo) f.damage = baseDamage * combo.damage
    if (f.role === 'player') f.damage *= this.tacBlow(f)
    const finisher = !!combo && COMBOS[f.bendEl].indexOf(combo) === COMBO_LAST
    type Hit = { d: number; apply: () => void }
    const hits: Hit[] = []
    for (const other of this.fighters) {
      if (!other.alive || !this.foe(other.faction, f.faction)) continue
      const d = Math.hypot(other.x - f.x, other.z - f.z)
      // combat-depth 19: Firestorm: a Fire blow on a foe Air hit in the last second reaches further
      const storm = f.bendEl === 'fire' && this.airAt.size > 0 && firestorm('fire', this.matchTime - (this.airAt.get(other.id) ?? -99)) ? REACTION.firestorm.reach : 0
      if (!inMeleeArc(f.x, f.z, f.yaw, other.x, other.z, reach + storm + other.radius, minDot)) continue
      hits.push({
        d,
        apply: () => {
          const raw = strikeFor(f.bendEl, f.damage, false)
          if (combo) {
            raw.knock *= combo.knock
            raw.burn *= combo.burn
            raw.slow *= combo.slow
          }
          const strike = resist(other.faction, raw)
          this.blowFinisher = finisher
          this.hurtFighter(other, f, strike)
          this.blowFinisher = false
          if (f.role === 'player') this.commandAllies({ kind: 'unit', id: other.id })
        },
      })
    }
    for (const s of this.structures) {
      if (!s.alive) continue
      if (s.faction !== f.faction && !this.foe(s.faction, f.faction)) continue
      if (s.faction === f.faction && (f.role !== 'player' || s.kind === 'gate')) continue
      const sp = this.structSpot(s, f.x, f.z)
      const d = Math.hypot(sp.x - f.x, sp.z - f.z)
      if (!inMeleeArc(f.x, f.z, f.yaw, sp.x, sp.z, reach + s.radius, minDot)) continue
      hits.push({
        d,
        apply: () => this.hurtStructure(s, f),
      })
    }
    for (const id of ORDER) {
      if (!this.foe(id, f.faction) || !this.coreState[id].alive) continue
      const c = LAYOUTS[id]
      const d = Math.hypot(c.x - f.x, c.z - f.z)
      if (!inMeleeArc(f.x, f.z, f.yaw, c.x, c.z, reach + 1.7, minDot)) continue
      hits.push({
        d,
        apply: () => this.hurtCore(id, f),
      })
    }
    hits.sort((a, b) => a.d - b.d)
    // Wide finishers (slam, spin, sweep) can catch more people at once.
    const cleave = combo && combo.minDot < 0 ? STAT.cleave + 2 : STAT.cleave
    for (const hit of hits.slice(0, cleave)) hit.apply()
    let landed = Math.min(hits.length, cleave)
    if (this.trialBeat) {
      if (f.role === 'player' && hits.length === 0) this.trialWhiff = true
      else if (f === this.duelFoe && hits.length > 0 && (this.lastGuard === 'blocked' || this.lastGuard === 'parried')) this.trialBlocked = true
    }
    // the horde (10.7): a cut mows through the ashigaru in its arc, a few at a time
    if (this.horde && this.onBandSide(f)) {
      const raw = strikeFor(f.bendEl, f.damage, false)
      const knock = raw.knock * (combo?.knock ?? 1)
      const res = hitArc(this.horde, f.x, f.z, f.yaw, reach, minDot, raw.damage, Math.max(3, knock * 0.5), Math.max(1, cleave + (f.role === 'player' ? 1 : 0)))
      this.hordeFell(f, res.kills)
      if (f.role === 'player') countHit(this.count, raw.damage * res.hits, finisher, res.hits)
      landed += res.hits
    }
    if (this.siege && f.role === 'player') {
      const raw = strikeFor(f.bendEl, f.damage, false)
      const dmg = raw.damage * (stage2.edge?.dealt ?? 1)
      const n = this.siege.blow(f.x, f.z, f.yaw, reach, minDot, dmg, raw.knock * (combo?.knock ?? 1), cleave)
      if (n) countHit(this.count, dmg * n, finisher, n)
      this.stats.damage += dmg * n
      landed += n
    }
    f.damage = baseDamage
    if (f.role === 'player' && finisher && landed === 0) this.missedAt = this.matchTime
    return landed
  }

  /** Step 26.1: a puff from a big hit's point, of the attacker's element (dust when there is none). */
  private hitPuff(v: Fighter, nx: number, nz: number, el: ElementId | null): void {
    const x = v.x - nx * 0.35
    const z = v.z - nz * 0.35
    const y = heightAt(v.x, v.z) + v.mv.y + 1.15
    for (let i = 0; i < HIT_SQUASH.puff; i++) {
      const a = Math.random() * Math.PI * 2
      const vx = -nx * 1.2 + Math.cos(a) * 0.9
      const vz = -nz * 1.2 + Math.sin(a) * 0.9
      const vy = 0.3 + Math.random() * 0.8
      if (el === 'fire') this.fx.spark(x, y, z, vx * 2, vy * 2, vz * 2, heightAt(x, z))
      else if (el === 'water') this.fx.spray(x, y, z, vx, vy, vz, 0.5, 10)
      else if (el === 'air') this.smokeFx.mist(x, y, z, vx * 1.5, vy, vz * 1.5, 0.7, 16)
      else this.smokeFx.smoke(x, y, z, vx, vy, vz, 0.8, 14, HIT_SQUASH.shade)
    }
  }

  private hurtFighter(
    victim: Fighter,
    attacker: Fighter | null,
    strike: { damage: number; burn: number; burnDps: number; slow: number; knock: number },
    // Where the hit came from, if not the attacker's own spot (a tower shot).
    from: { x: number; z: number } | null = null,
    // Comes from below or all round (the fissure's spike, a tornado): a raised guard does not stop it.
    unblockable = false,
  ): void {
    if (attacker) this.tallyHit(attacker.faction, victim.faction)
    if (attacker) this.struckAt.set(attacker.id, this.matchTime) // combat-depth 34: a challenge needs a quiet foe
    if (!victim.alive || victim.guard > 0 || isInvulnerable(victim.mv) || gettingUpSafely(victim.downT)) return
    // tactical: a side / back flip's i-frames slip a heavy elemental breaker
    if (victim.flipT >= 0 && this.heavyCtx && this.heavyCtx.by === attacker && guardTriangle('heavy', 'flip') === 'evaded') {
      if (victim.role === 'player') this.tacWord(victim, 'EVADED', 0x9ff0ff)
      return
    }
    if (this.ult && this.ult.phase === 'cine' && this.ult.by === victim) return // combat-depth 25: the caster is untouchable in the cinematic
    if (this.ends.length && this.ends.some((e) => e.by === victim)) return // combat-depth 28: i-frames through an Ending Strike
    if (this.standSub && victim.role === 'player') return
    // the player's bending (bend-open.ts): a Dodge, a wall of theirs in the way, a stone move's armour
    const run = this.openBend
    if (run && attacker && this.foe(attacker.faction, this.element)) {
      const at = from ?? attacker
      if (victim.role === 'player' && run.untouched) return
      if (!unblockable && !this.foe(victim.faction, this.element) && run.sheltered(victim.x, victim.z, at.x, at.z, strike.damage)) return
    }
    if (run && victim.role === 'player' && run.firm) strike = { ...strike, knock: 0 }
    // combat-depth 13: a foe flipping out of a juggle cannot be hit for a moment
    const jgE = this.juggles.get(victim.id)
    if (jgE && !juggleHittable(jgE.s)) return
    // Duel: just out of a stun, or carried by the wind in a move, the player keeps their feet (duel-pace.ts)
    if (this.mercy && victim.role === 'player' && (this.mercy.firm > 0 || (run?.casting && DUEL_ELEMENT[victim.bendEl].carried))) {
      strike = { ...strike, knock: 0 }
      victim.sinceStagger = 0
    }
    // Harmony Storm (9.6): half damage, and he is never pushed, floored or staggered
    const stormArmour = victim === this.stormOwner && this.storm.active
    if (stormArmour) strike = { ...strike, damage: stormDamage(strike.damage, this.storm.warding), knock: 0 }
    const mk = this.mightFor(attacker, victim) // Tim 13 Dec: element hits by your side hit harder, most on plain soldiers
    if (mk !== 1) strike = { ...strike, damage: strike.damage * mk }
    // the base's gear and skills (stage2): only in a fight started from there
    const edge = stage2.edge
    if (edge && (attacker?.role === 'player' || victim.role === 'player')) {
      strike = { ...strike, damage: strike.damage * (attacker?.role === 'player' ? edge.dealt : 1) * (victim.role === 'player' ? edge.taken : 1) }
    }
    // combat-depth 6: a riposte (after a perfect parry) or counter (after a perfect dodge) boosts the next melee hit
    let bonusBal = 0
    if (attacker && from === null && this.fight.bonus.size > 0) {
      const b = this.fight.takeBonus(attacker.id)
      if (b) {
        strike = { ...strike, damage: strike.damage * b.dmg }
        bonusBal = b.bal
        if (b.unblockable) unblockable = true
        if (this.labOn) this.labLog(b.kind, attacker, victim)
      }
    }
    // combat-depth 11: the heavy landing now (stage 2 cannot be blocked); Earth's heavy has armour during its startup
    const hc = this.heavyCtx && this.heavyCtx.by === attacker && from === null ? this.heavyCtx : null
    if (hc?.hit.unblockable) unblockable = true
    const vh = this.heavies.get(victim.id)
    let armoured = false
    if (vh && heavyBusy(vh) && armourTakes(vh)) {
      armoured = true
      strike = { ...strike, knock: 0 }
      victim.sinceStagger = Math.min(victim.sinceStagger, 0)
      this.fight.event('armour', victim.id, attacker?.id ?? -1)
      if (this.labOn) this.labLog('armour', attacker, victim)
    }
    // combat-depth 6: Earth's absorb (hit armour after a perfect parry): the hit lands but does not push or stagger
    if (this.fight.armour.size > 0 && this.fight.hasArmour(victim.id)) {
      strike = { ...strike, knock: 0 }
      victim.sinceStagger = 0
    }
    const src = from ?? attacker
    // combat-depth 12: soldier types (D3): a shinobi sidesteps some lights; a vanguard's front block stops lights
    // until a Breaker opens it; a Breaker goes through a vanguard's block
    const light = !hc && from === null && !!attacker && (comboActive(attacker.combo) || attacker.swing >= 0)
    if (light && victim.cls === 'shinobi' && victim.stunT <= 0 && victim.role !== 'player' && Math.random() < SOLDIER_TYPES.shinobiSidestep) {
      const side = Math.random() < 0.5 ? 1 : -1
      victim.kx += Math.cos(victim.yaw) * 3 * side
      victim.kz -= Math.sin(victim.yaw) * 3 * side
      if (this.labOn) this.labLog('sidestep', attacker, victim)
      return
    }
    if (hc?.kind === 'breaker' && victim.cls === 'vanguard' && victim.role !== 'player') {
      unblockable = true
      if ((this.shieldOpen.get(victim.id) ?? -1) < this.matchTime) {
        this.fight.event('shield-broken', attacker?.id ?? -1, victim.id)
        if (this.labOn) this.labLog('shield-broken', attacker, victim)
      }
      this.shieldOpen.set(victim.id, this.matchTime + SOLDIER_TYPES.shieldOpen)
    }
    let guard = src && !unblockable
      ? resolveGuard(victim.grd, Math.sin(victim.yaw), Math.cos(victim.yaw), src.x - victim.x, src.z - victim.z)
      : 'hit'
    // Auto block (guard-assist.ts): the player doing nothing else blocks a blow from the front by themselves
    if (guard === 'hit' && src && !unblockable && victim.role === 'player' && this.autoBlockOn) {
      const dx = src.x - victim.x
      const dz = src.z - victim.z
      const cosFront = (Math.sin(victim.yaw) * dx + Math.cos(victim.yaw) * dz) / (Math.hypot(dx, dz) || 1)
      if (autoBlocks({ on: true, idle: this.playerIdle(victim), unblockable: false, cosFront })) {
        guard = 'blocked'
        victim.grd.blocked = true
        this.autoBlocked++
      }
    }
    // (only where there is a Breaker to open it: elsewhere a vanguard guards as everybody does, and is open when it does not)
    if (this.depth && guard === 'hit' && light && src && victim.cls === 'vanguard' && victim.role !== 'player' && !this.fight.isBroken(victim.id) && (this.shieldOpen.get(victim.id) ?? -1) < this.matchTime) {
      const dx = src.x - victim.x
      const dz = src.z - victim.z
      if ((Math.sin(victim.yaw) * dx + Math.cos(victim.yaw) * dz) / (Math.hypot(dx, dz) || 1) > SOLDIER_TYPES.shieldCos) guard = 'blocked'
    }
    // combat-depth 20: an aligned attacker (D5) makes the defender's parry window 0.03 s smaller
    const aff = attacker && attacker !== victim ? affinity(attacker.bendEl, victim.bendEl, this.advantageOn && this.depth) : 'neutral'
    if (guard === 'parried' && aff === 'aligned' && victim.grd.sincePress > victim.grd.window + affinityParry(aff)) {
      guard = 'blocked'
      victim.grd.parried = false
      victim.grd.blocked = true
    }
    this.lastGuard = guard
    if (victim.role !== 'player' && guard !== 'hit') this.botStats[guard === 'parried' ? 'parries' : 'blocks']++
    if (guard === 'parried') {
      const perfect = wasPerfect(victim.grd) // combat-depth 6
      // tactical: a Perfect Deflect (block within 200 ms) gives stamina back and calls it out
      if (victim.role === 'player' && perfectDeflect(victim.grd.sincePress, true)) {
        onDeflect(this.tac)
        this.tacWord(victim, 'PERFECT DEFLECT', 0xfff1a8)
        this.tacDeflect = true
      }
      if (this.labOn) this.labLog('parried', attacker, victim, { pressAgo: victim.grd.sincePress, note: perfect ? 'PERFECT' : 'NORMAL' }) // combat-depth 2
      this.onParry(victim, attacker, from === null, perfect)
      this.guardWalls.struck(victim.id, true)
      return
    }
    // a Bending Wall (8.9) stops most of a blow from the side it covers
    if (src) {
      const w = this.kit.wallOf(victim, src.x, src.z)
      if (w) {
        strike = { ...strike, damage: strike.damage * wallLeft(w), knock: strike.knock * 0.15, burn: 0, burnDps: 0, slow: 0 }
        this.kit.wallStruck(victim, w, src.x, src.z)
        if (strike.damage <= 0) return
      }
    }
    const blocked = guard === 'blocked'
    if (blocked) this.guardWalls.struck(victim.id, false)
    // tactical guard-break triangle: a heavy elemental breaker shatters a held guard and staggers the guard
    if (blocked && hc && guardTriangle('heavy', 'guard') === 'guardBreak' && victim.grd.holding) {
      victim.stunT = Math.max(victim.stunT, onGuardBreak(victim.role === 'player' ? this.tac : makeTactical()))
      victim.sinceStagger = 0
      dropGuard(victim.grd)
      this.audio.guardBreak(victim.bendEl)
      this.tacWord(victim, 'GUARD BREAK', 0xff7a59)
    }
    if (blocked && run && victim.role === 'player' && victim.grd.holding && run.tire(strike.damage)) {
      // no stamina left behind the guard: it breaks
      this.audio.guardBreak(victim.bendEl)
      victim.sinceStagger = 0
      victim.staggerLen = BENDING.guard.broken
      victim.staggersN++
      victim.stunT = Math.max(victim.stunT, BENDING.guard.broken)
      if (src) this.guardBroke(victim, attacker, victim.x - src.x, victim.z - src.z)
    }
    // classes (MASTER_PLAN 5.4): an officer's aura on the attacker, heavy blows and heavy armour (not tower shots)
    const own = attacker && from === null
    // the Harmonist (9.5) hits a little softer with everything
    const classDmg = (own ? attacker.auraK : 1) * (attacker?.role === 'player' ? damageScale(this.harmonist) : attacker?.hero === 'harmonist' ? damageScale(true) : 1)
    // combat-depth 12: the Element ender ignores knock resistance; a brute shrugs off a light's knock
    const classKnock = light && victim.legion === 'brute' ? 0 : (own ? CLASSES[attacker.cls].knockDealt : 1) * (hc?.kind === 'ender' ? 1 : CLASSES[victim.cls].knockTaken * (victim.legion ? legionStats(victim.legion).knockTaken : 1))
    // combat-depth 5: a broken soldier takes more (a broken captain gets the Ending Strike, Step 28)
    const brokenK = !blocked && this.fight.isBroken(victim.id) && this.balanceKind(victim) !== 'captain' && this.balanceKind(victim) !== 'hero' ? BALANCE.brokenSoldierK : 1
    // combat-depth 19: a hit of another element on an aura sets off a reaction (D6)
    const rc = this.depth && !blocked && attacker && attacker !== victim && strike.damage > 0 && !this.swirling ? this.reactionFor(attacker, victim, !!hc) : null
    if (rc === 'shatter') bonusBal += REACTION.shatter.balance
    // combat-depth 13: hits in one combo are counted; on a juggled (airborne) foe they scale down (100, 90, ... 30%)
    const jg = own && !blocked ? this.juggleOf(victim) : null
    const jShare = jg ? juggleHit(jg) : 1
    const jugK = jg && jg.airborne ? jShare : 1
    const empK = attacker && !light && !hc && this.empowerUntil.size > 0 && this.empowered(attacker) ? SURGE.empowerK : 1 // combat-depth 24
    const awK = attacker && this.awaken.size > 0 && this.awakened(attacker) ? AWAKEN.damage : 1 // combat-depth 26
    const awT = this.awaken.size > 0 && this.awakened(victim) ? AWAKEN_FX.taken : 1 // Tim 14 Dec: harder to stop while awakened
    const damage = (blocked ? strike.damage * GUARD.blockDamage : strike.damage) * empK * awK * awT * classDmg * this.kit.takenK(victim.id) * brokenK * jugK * (rc ? reactionDamage(rc) : 1) * affinityDamage(aff) // combat-depth 19 / 20
    const knock = (blocked ? strike.knock * GUARD.blockKnock : strike.knock) * classKnock * (jg?.airborne ? JUGGLE.airKnock : 1) // combat-depth 13
    victim.hp -= damage
    // combat-depth 5: Balance (D1): a clean hit fills the victim's bar, a blocked one 60% of that
    if (attacker && attacker !== victim && victim.hp > 0 && strike.damage > 0) {
      // combat-depth 11: a heavy puts its own balance on (a charged one blocked crushes the guard: x2)
      if (hc) this.fight.balanceAdd(this.balUnit(victim), attacker.id, (blocked ? BALANCE.blockShare * hc.hit.guardCrush : 1) * hc.hit.balance + bonusBal)
      else if (!(blocked && light && victim.grd.rooted)) {
        // combat-depth 15: Stone Root; combat-depth 19: Quench doubles the hit's balance
        const affBal = aff === 'aligned' ? (affinityBalance(aff) - 1) * hitBalance(attacker.bendEl, strike.damage, attacker.damage) : 0 // combat-depth 20
        for (let q = rc === 'quench' ? REACTION.quench.balance : 1; q > 0; q--) this.fight.balanceHit(this.balUnit(victim), attacker.id, attacker.bendEl, strike.damage, attacker.damage, blocked, q === 1 ? bonusBal + affBal : 0)
      }
    }
    if (hc && !blocked && victim.hp > 0) this.heavyAfter(attacker as Fighter, victim, hc.hit.move, hc.kind)
    if (jg && victim.hp > 0) this.juggleAfter(attacker as Fighter, victim, jg, jugK)
    // combat-depth 11: a clean hit stops a heavy being wound up (unless its armour took it)
    if (vh && heavyBusy(vh) && !blocked && !armoured && (vh.phase === 'charge' || vh.phase === 'startup')) cancelHeavy(vh)
    if (this.labOn) this.labLog(blocked ? 'blocked' : 'hit', attacker, victim, { dmg: damage, pressAgo: blocked ? victim.grd.sincePress : undefined }) // combat-depth 2
    // Tim 14 Dec: an awakened melee blow echoes as a burst of the element round the foe struck
    if (awK > 1 && own && (light || hc) && !blocked && damage > 0 && !this.awakenRun.echoing) this.awakenRun.blow(attacker, attacker.bendEl, victim, damage)
    if (!blocked && attacker?.role === 'player') {
      // combat-depth 35: the best combo (the Duel's end screen, the Dojo's counter)
      const c = this.comboRun
      c.n = c.on === victim.id && this.matchTime - c.t <= 1.2 ? c.n + 1 : 1
      c.on = victim.id
      c.t = this.matchTime
      c.best = Math.max(c.best, c.n)
      countHit(this.count, damage, this.blowFinisher)
    }
    // combat-depth 24: a blocked Surge Strike is safe: the striker slides back 2 m
    if (blocked && hc?.kind === 'surge' && attacker) {
      const bx = attacker.x - victim.x
      const bz = attacker.z - victim.z
      const bd = Math.hypot(bx, bz) || 1
      attacker.kx += (bx / bd) * SURGE_STRIKE.blockPush * 3.2
      attacker.kz += (bz / bd) * SURGE_STRIKE.blockPush * 3.2
      if (this.labOn) this.labLog('surge-blocked', attacker, victim)
    }
    // combat-depth 26: an Awakened attacker's blocked hit takes the rest of the blow as grey health (back only by
    // hitting the attacker); a fighter with grey health from this victim gets it back by hitting it
    if (attacker && attacker !== victim && this.awaken.size > 0) {
      if (blocked && this.awakened(attacker) && victim.hp > 0) {
        const g = greyFromBlock(strike.damage * empK * awK * classDmg, damage)
        const take = Math.min(g, victim.hp - 1)
        if (take > 0) {
          victim.hp -= take
          const was = this.grey.get(victim.id)
          this.grey.set(victim.id, { by: attacker.id, hp: (was?.by === attacker.id ? was.hp : 0) + take })
          if (this.labOn) this.labLog('grey', attacker, victim, { dmg: take })
        }
      }
    }
    if (attacker && attacker !== victim && this.grey.size > 0 && !blocked) {
      const g = this.grey.get(attacker.id)
      if (g && g.by === victim.id) {
        const back = greyBack(g.hp, damage)
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + back)
        g.hp -= back
        if (g.hp <= 0.01) this.grey.delete(attacker.id)
        if (this.labOn) this.labLog('grey-back', attacker, victim, { dmg: back })
      }
    }
    // combat-depth 23: Surge for landing, being blocked and taking hits (D4)
    if (attacker && attacker !== victim && damage > 0 && this.foe(attacker.faction, victim.faction)) {
      this.addSurge(attacker, blocked ? 'blocked' : hc ? 'heavyHit' : 'hit')
      if (!blocked) this.addSurge(victim, 'taken')
    }
    this.lastDamage = damage
    // look plan Step 22: the attacker's element marks the one hit (scorch, damp, dust)
    if (attacker && damage > 0) markHit(victim.marks, attacker.bendEl, damage / Math.max(1, victim.maxHp))
    if (rc && attacker) this.reactionAfter(rc, attacker, victim, damage) // combat-depth 19
    else if (this.depth && !blocked && attacker && attacker !== victim && damage > 0 && !this.swirling) this.auraHit(attacker, victim) // combat-depth 18
    if (!blocked && attacker?.bendEl === 'air') this.airAt.set(victim.id, this.matchTime) // combat-depth 19: Firestorm
    // the Harmonist's hits (9.7): marked for assists; three or more in one move fill the Storm meter a little
    if (attacker && damage > 0 && this.isHarmonist(attacker) && this.foe(victim.faction, attacker.faction)) {
      victim.harmT = this.matchTime
      if (this.matchTime - this.harmMultiT > STORM.multiWindow) {
        this.harmMultiT = this.matchTime
        this.harmMultiN = 0
      }
      this.harmMultiN++
      if (isMulti(this.harmMultiN) && !isMulti(this.harmMultiN - 1)) this.gainStorm('multi', attacker)
    }
    // a brute's blow staggers a hero (9.4)
    if (!blocked && own && attacker.legion === 'brute' && victim.stunT <= 0 && !this.foe(victim.faction, this.element)) victim.stunT = LEGION.bruteStagger
    if (attacker?.role === 'player') this.stats.damage += Math.min(damage, Math.max(0, victim.hp + damage))
    victim.hurt = blocked ? 0.05 : 0.14
    if (!blocked) {
      if (strike.burn > victim.burnT) {
        victim.burnT = strike.burn
        victim.burnDps = strike.burnDps
      }
      if (strike.slow > victim.slowT) victim.slowT = strike.slow
    }
    const ax = src?.x ?? victim.x
    const az = src?.z ?? victim.z + 0.001
    const dx = victim.x - ax
    const dz = victim.z - az
    const d = Math.hypot(dx, dz) || 1
    // a blocked hit always skids the defender back a little (MASTER_PLAN 2.6)
    let push = blocked ? Math.max(knock, GUARD_SKID) : knock
    if (this.knockCut === victim) {
      push *= 0.1 // combat-depth 24: wall splat / crumple
      this.knockCut = null
    }
    victim.kx += (dx / d) * push
    victim.kz += (dz / d) * push
    if (!blocked) {
      // hit reactions (MASTER_PLAN 6.6): flinch away from the side the hit came from; a hard hit puts a
      // captain on the ground for a moment (then they get up, and cannot be floored again straight away)
      victim.hitSideV = hitSide(victim.yaw, -dx, -dz)
      // combat-depth 8: hits in a row from the same attacker (a bot may Shed Step out after the 3rd)
      if (attacker) {
        const lh = this.lastHit.get(victim.id)
        const n = lh && lh.by === attacker.id && this.matchTime - lh.t < 1.0 ? lh.n + 1 : 1
        this.lastHit.set(victim.id, { by: attacker.id, n, t: this.matchTime })
        if (victim.role !== 'player' && victim.hp > 0 && !(this.labDummy?.id === victim.id && this.labDummy.behaviour !== 'bot') && botSheds(this.skillName(victim), n, Math.random())) this.shedQueue.push(victim)
      }
      victim.hitsN++
      victim.hitT = 0
      const floored = victim.hp > 0 && !stormArmour && knocksDown(knock, false, victim.sinceDown) && !this.fight.isBroken(victim.id) // combat-depth 9
      if (floored) {
        victim.downT = 0
        victim.sinceDown = 0
        victim.stunT = Math.max(victim.stunT, downTime())
        if (victim.role === 'player') this.feel.addTrauma(0.25)
      }
      // getting hit (MASTER_PLAN 8.4): a big hit staggers (a stumble back that stops you for about a
      // second); light hits only flinch. Not again straight after one, so nobody is stun-locked.
      const weight = hitWeight(damage, victim.maxHp, knock, this.blowFinisher)
      victim.lastWeight = weight
      if (weight >= HIT_SQUASH.minWeight) this.hitPuff(victim, dx / d, dz / d, attacker ? attacker.bendEl : null)
      if (this.hitLog.length >= 200) this.hitLog.shift()
      this.hitLog.push({ w: +weight.toFixed(2), dmg: +damage.toFixed(1), maxHp: victim.maxHp, knock: +knock.toFixed(1), fin: this.blowFinisher, player: victim.role === 'player', by: attacker?.role === 'player' })
      if (victim.hp > 0 && !stormArmour && !(victim.role === 'player' && run?.firm) && staggers(weight, victim.sinceStagger, floored || victim.downT >= 0)) {
        const len = staggerTime(weight)
        victim.sinceStagger = 0
        victim.staggerLen = len
        victim.staggersN++
        victim.stunT = Math.max(victim.stunT, len)
        victim.swing = -1
        cancelCombo(victim.combo)
        cancelCharge(victim.strike)
        dropGuard(victim.grd)
      }
      // a hard blow throws them in a low arc, not flat along the grass (hit-feel.ts)
      if (victim.role !== 'player' && victim.mv.grounded) {
        const hop = hopFor(floored, victim.staggerLen > 0 && victim.sinceStagger === 0, victim.legion === 'brute' || victim.legion === 'warlord')
        if (hop > 0) launchUp(victim.mv, hop)
      }
      if (victim.role === 'player') this.playerHurt(weight, -dx, -dz)
    } else if (attacker && from === null && attacker.alive && attacker.swing >= 0 && Math.hypot(attacker.x - victim.x, attacker.z - victim.z) < attacker.reach + 1.5) {
      // a sword blocked: the attacker's blade bounces back and they stagger for a moment
      attacker.stunT = Math.max(attacker.stunT, REACT.recoil.stun)
      attacker.recoilsN++
    }
    if (!blocked && attacker?.faction === 'fire' && strike.burn > 0) {
      // fire hit (MASTER_PLAN 6.1): the armour glows hot and they flinch back from the heat
      victim.heatT = 0
      victim.kx += (dx / d) * FIRE.heat.flinch
      victim.kz += (dz / d) * FIRE.heat.flinch
      this.fireHitBurst(victim, dx / d, dz / d)
    }
    if (!blocked && attacker?.faction === 'water') {
      // water hit (MASTER_PLAN 6.2): soaked (dripping, darker cloth) and slowed; frost after the ice spear
      victim.soakT = WATER.soak.time
      victim.slowT = Math.max(victim.slowT, WATER.soak.slow)
      if (this.iceHit) victim.frostT = WATER.frost.time
      this.waterHitBurst(victim, dx / d, dz / d)
    }
    if (!blocked && attacker?.faction === 'earth') {
      // earth hit (MASTER_PLAN 6.3): a heavy stagger and dust bursting off them; the knockback skid
      // leaves drag marks (tracks.ts)
      victim.stunT = Math.max(victim.stunT, EARTH.hit.stagger)
      if (!this.earthFar(victim.x, victim.z)) {
        const g = heightAt(victim.x, victim.z) + victim.mv.y
        for (let i = 0; i < this.earth.count(EARTH.hit.dust); i++) {
          this.earth.puff(victim.x + (Math.random() - 0.5) * 0.5, g + 0.5 + Math.random() * 1.1, victim.z + (Math.random() - 0.5) * 0.5,
            (dx / d) * 2 + (Math.random() - 0.5) * 2, 0.3 + Math.random(), (dz / d) * 2 + (Math.random() - 0.5) * 2, 0.7)
        }
        this.earth.grit(victim.x, g + 1, victim.z, 5, 2.5, 2)
      }
    }
    if (!blocked && attacker?.faction === 'air') {
      // air hit (MASTER_PLAN 6.4): light, lifting; a strong hit lifts them off their feet, a gust whips
      // their hair and cloth, leaves and dust blow off them
      const lift = hitLift(strike.knock)
      if (lift > 0 && victim.mv.grounded) launchUp(victim.mv, lift)
      victim.gustT = AIR.hit.gust
      victim.gustX = (dx / d) * 9
      victim.gustZ = (dz / d) * 9
      if (!this.airFar(victim.x, victim.z)) {
        const g = heightAt(victim.x, victim.z) + victim.mv.y
        for (let i = 0; i < this.air.count(AIR.hit.leaves); i++) {
          this.air.leaf(victim.x, g + 1 + Math.random() * 0.8, victim.z, (dx / d) * 4 + (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (dz / d) * 4 + (Math.random() - 0.5) * 2)
        }
        for (let i = 0; i < this.air.count(AIR.hit.dust, 'dust'); i++) {
          this.air.dust(victim.x + (Math.random() - 0.5) * 0.6, victim.z + (Math.random() - 0.5) * 0.6, (dx / d) * 3, (dz / d) * 3, 0.8)
        }
        this.air.ripple(victim.x, g + 1.1, victim.z, 'blast', 0.5)
      }
    }
    if (blocked) {
      victim.guardHits++
      this.fx.land(victim.x, victim.z, 0.12, false)
    }
    this.popup(victim.x, heightAt(victim.x, victim.z) + 1.8, victim.z, damage, attacker?.faction ?? victim.faction, victim.role === 'player')
    const heard = victim.role === 'player' || attacker?.role === 'player' ? undefined : this.soundAt(victim)
    // sword sounds (MASTER_PLAN 4.3): a clang on a block; a thump, plus a clank on an armoured captain, on a clean hit
    this.audio.impact(blocked ? 'blocked' : 'clean', !!victim.figure.anim, knock >= 2, heard)
    this.fx.hit(victim.x, heightAt(victim.x, victim.z) + 1.2, victim.z, ELEMENTS[attacker?.faction ?? victim.faction].accent)
    if (victim.mv.y < 0.3) this.world.ripple(victim.x, victim.z, RIPPLES.hit)
    if (victim.role === 'player') {
      this.regenWait = STAT.regenDelay * (victim.cls === 'samurai' ? STEADY_REGEN : 1)
      this.feelStruck(victim, attacker, dx / d, dz / d, blocked, victim.lastWeight, this.blowFinisher)
    } else if (attacker?.role === 'player') {
      this.feelLanded(victim, attacker, dx / d, dz / d, blocked, victim.lastWeight, { finisher: this.blowFinisher, hard: !!hc })
      if (victim.hp <= 0) this.audio.duck(0.6)
    }
    this.hitVoices(victim, attacker, damage, blocked, !!hc)
    if (victim.hp <= 0) this.fell(victim, attacker)
  }

  /** The player's blow landed on `v`, going along (dx, dz): the hold, the knock of the picture and the mark on the page. */
  private feelLanded(v: Fighter, by: Fighter, dx: number, dz: number, blocked: boolean, weight: number, o: { finisher: boolean; hard: boolean; k?: { shake: number; stop: number } }): void {
    const [right, up] = kickOnScreen(this.camYaw, dx, dz)
    const g = heightAt(v.x, v.z) + v.mv.y + 1.2
    if (blocked) {
      this.feel.onBlocked(right, up)
      this.hitMarks?.show('block', v.x, g, v.z)
      return
    }
    const kind = this.balanceKind(v)
    const fell = v.hp <= 0
    const tier = hitTier(weight, { finisher: o.finisher, hard: o.hard, fell, kick: by.combo.connected >= 0 && isKick(by.bendEl, by.combo.connected), crowd: kind === 'soldier' || kind === 'vanguard' })
    this.feel.onHit(tier, right, up, o.k)
    this.audio.hitStop(tier)
    this.hitMarks?.show(confirmKind(tier, fell), v.x, g, v.z)
    this.clash.mine = this.matchTime
    this.clash.on = v.id
    this.tryClash(by, v, dx, dz)
  }

  /** A blow came in on the player, going along (dx, dz). */
  private feelStruck(p: Fighter, by: Fighter | null, dx: number, dz: number, blocked: boolean, weight: number, finisher: boolean): void {
    const [right, up] = kickOnScreen(this.camYaw, dx, dz)
    if (blocked) {
      this.feel.onBlocked(right, up)
      return
    }
    const tier = hitTier(weight, { finisher })
    this.feel.onPlayerHurt(tier, right, up)
    this.audio.hitStop(tier)
    if (!by) return
    this.clash.theirs = this.matchTime
    this.clash.by = by.id
    this.tryClash(p, by, -dx, -dz)
  }

  /** Two blows that land on each other at once are a clash: it is said, and the picture jumps in on it. */
  private tryClash(p: Fighter, foe: Fighter, dx: number, dz: number): void {
    const c = this.clash
    const t = this.matchTime
    if (c.on !== foe.id || c.by !== foe.id || !isClash(t - c.mine, t - c.theirs, t - c.last)) return
    c.last = t
    const [right, up] = kickOnScreen(this.camYaw, dx, dz)
    this.feel.onClash(right, up)
    const x = (p.x + foe.x) / 2
    const z = (p.z + foe.z) / 2
    const y = heightAt(x, z) + 1.3
    this.fx.parry(x, y, z, 0xffffff)
    this.words.show('CLASH', 0xfff2d0, x, y + 1.2, z)
  }

  /** A blow turned aside at its last moment, with the player in it: you parried, or were parried. */
  private feelParried(v: Fighter, dx: number, dz: number, perfect: boolean): void {
    const [right, up] = kickOnScreen(this.camYaw, dx, dz)
    this.feel.kick(right, up, 0.05)
    this.feel.pushIn(perfect ? 0.4 : 0.22, perfect ? 2 : 1)
    this.words.show(perfect ? 'PERFECT PARRY' : 'PARRY', v.role === 'player' ? 0x9fe8ff : 0xffb59a, v.x, heightAt(v.x, v.z) + v.mv.y + 2.4, v.z)
  }

  /** A guard gives way (its stamina, or its Balance, is gone). */
  private guardBroke(v: Fighter, by: Fighter | null, dx: number, dz: number): void {
    if (v.role !== 'player' && by?.role !== 'player') return
    const [right, up] = kickOnScreen(this.camYaw, dx, dz)
    this.feel.onClash(right, up)
    if (v.role === 'player') this.audio.staggered()
    this.words.show('GUARD BREAK', v.role === 'player' ? 0xff7a5c : 0xffd76a, v.x, heightAt(v.x, v.z) + v.mv.y + 2.4, v.z)
  }

  // The player took a clean hit of this weight from (toX, toZ) (MASTER_PLAN 8.4): the red edge flash,
  // an arc on the side it came from, the health bar's chunk; a heavy one also thumps and shakes harder.
  private playerHurt(weight: number, toX: number, toZ: number): void {
    const p = this.player()
    if (!p) return
    if (hurtTier(weight) === 'heavy' || p.hp <= 0) dropCount(this.count)
    const before = Math.min(1, (p.hp + (this.lastDamage || 0)) / p.maxHp)
    const angle = Math.hypot(toX, toZ) > 1e-3 ? arcAngle(this.camYaw, toX, toZ) : null
    this.hurtFx.hit(weight, angle, before)
    if (hurtTier(weight) === 'heavy') {
      this.feel.addTrauma(0.3)
      this.audio.staggered()
    }
  }

  // A hit landed inside the defender's parry window: no damage; a melee attacker is staggered.
  // combat-depth 2: the combat lab --------------------------------------------------------------------------------
  private labLog(kind: string, by: Fighter | null, on: Fighter | null, extra: { dmg?: number; pressAgo?: number; note?: string } = {}): void {
    if (this.combatLog.length >= 300) this.combatLog.shift()
    const e: { t: number; kind: string; by: number; on: number; dmg?: number; pressAgo?: number; note?: string } = { t: +this.matchTime.toFixed(3), kind, by: by?.id ?? -1, on: on?.id ?? -1 }
    if (extra.dmg !== undefined) e.dmg = +extra.dmg.toFixed(2)
    if (extra.pressAgo !== undefined) e.pressAgo = +extra.pressAgo.toFixed(3)
    if (extra.note) e.note = extra.note
    this.combatLog.push(e)
  }

  /** A lab dummy's tick: face the player, block / swing by its behaviour, get pushed by hits; never walks. */
  private stepLabDummy(f: Fighter, dt: number, stunned: boolean): void {
    const d = this.labDummy!
    const prev = d.t
    d.t += dt
    const plan = dummyPlan(d.behaviour, prev, d.t)
    const p = this.player()
    if (p && !stunned) f.yaw = Math.atan2(p.x - f.x, p.z - f.z)
    stepGuard(f.grd, plan.block && !stunned && f.swing < 0, dt, parryExtra(f.bendEl))
    this.rootStep(f, dt) // combat-depth 15
    if (plan.attack && plan.peril && !stunned && p) {
      // combat-depth 31: the peril dummy uses its element's captain peril (or the one a test picked)
      const kind = this.labPerilKind ?? CAPTAIN_PERIL[f.bendEl]
      if (this.startPeril(f, kind, p, PERIL_NAME[`captain-${f.bendEl}`])) d.perils++
    } else if (plan.attack && !stunned && !f.grd.holding) {
      f.cooldown = 0
      this.trySwing(f, true)
      if (f.swing === 0) {
        d.swings++
        if (plan.peril) d.perils++
        this.labLog(plan.peril ? 'peril-swing' : 'swing', f, p ?? null)
      }
    }
    // walks back to its spot once a knock has died down, so a test can keep hitting it where it was put
    let wx = 0
    let wz = 0
    const hx = d.homeX - f.x
    const hz = d.homeZ - f.z
    const away = Math.hypot(hx, hz)
    if (!stunned && away > 0.15 && Math.hypot(f.kx, f.kz) < 1) {
      const sp = Math.min(LAB.walkBack, away / dt)
      wx = (hx / away) * sp
      wz = (hz / away) * sp
    }
    const slid = slideVelocity(f.x, f.z, f.kx + wx, f.kz + wz, f.radius, this.nearCircles(f.x, f.z))
    f.x += slid.vx * dt
    f.z += slid.vz * dt
    f.mv.vx = f.mv.vz = 0
    // combat-depth 12: a launched dummy flies and falls like anyone (juggles)
    if (!f.mv.grounded || f.mv.vy > 0) stepMove(f.mv, this.idleIntent, dt)
    f.moving = 0
    f.kx *= Math.exp(-3.2 * dt)
    f.kz *= Math.exp(-3.2 * dt)
    this.stepSwing(f, dt)
  }

  /** Scripted presses (`__bastions.press`) into the input script, once per sim tick. */
  private applyLabPresses(): void {
    if (!this.labPresses.length) return
    const { held, edges } = pressesAt(this.labPresses, this.matchTime)
    const base = this.input.script ?? { forward: 0, strafe: 0, attack: false, block: false, jump: false, dodge: false, ability: false, skill: false }
    this.input.script = { ...base, attack: held.has('light'), block: held.has('block') }
    this.input.script = { ...this.input.script, heavy: held.has('heavy'), surge: held.has('surge') } // combat-depth 11 / 23
    for (const e of edges) {
      if (e === 'jump') this.input.jumpEdge = true
      else if (e === 'dodge') this.input.dodgeEdge = true
      else if (e === 'heavy' || e === 'light' || e === 'block' || e === 'surge') continue
      else this.labLog('unsupported', this.player() ?? null, null, { note: e + ' (later step)' })
    }
    this.labPresses = prunePresses(this.labPresses, this.matchTime)
  }

  private labFighterInfo(f: Fighter | undefined | null) {
    if (!f) return null
    return {
      id: f.id,
      element: f.faction,
      hp: +f.hp.toFixed(1),
      maxHp: f.maxHp,
      balance: +(this.fight.balanceShare(f.id) * 100).toFixed(1), // combat-depth 5: % full
      broken: this.fight.isBroken(f.id),
      surge: Math.round(this.surgeOf(f)), // combat-depth 23
      grey: +(this.grey.get(f.id)?.hp ?? 0).toFixed(1), // combat-depth 26
      awakened: this.awakened(f),
      lastBreath: this.breathReady(f), // combat-depth 27
      shedPips: this.fight.shedPips(f.id), // combat-depth 8
      aura: { kind: this.auras.get(f.id)?.s.kind ?? null, left: +(this.auras.get(f.id)?.s.left ?? 0).toFixed(2), burn: +f.burnT.toFixed(2), soak: +f.soakT.toFixed(2), frost: +f.frostT.toFixed(2), dust: +f.dustT.toFixed(2), gust: +f.gustT.toFixed(2) }, // combat-depth 18
      comboStep: f.combo.step,
      blocking: f.grd.holding,
      stunT: +f.stunT.toFixed(2),
      airborne: f.mv.y > 0.25,
      y: +f.mv.y.toFixed(2),
      x: +f.x.toFixed(2),
      z: +f.z.toFixed(2),
    }
  }

  /** combat-depth 23: a fighter's Surge meter (D4) */
  private surgeOf(f: Fighter): number {
    return this.surgeV.get(f.id) ?? SURGE.start
  }

  private addSurge(f: Fighter | null, ev: SurgeEvent): void {
    if (!this.depth || !f || !f.alive || 'hordeI' in f) return
    this.surgeV.set(f.id, gainSurge(this.surgeOf(f), ev))
  }

  /** combat-depth 23: the player's Surge button (V, LB+RB, the round phone button): tap / hold (surge.ts) */
  private stepPlayerSurge(f: Fighter, can: boolean, dt: number): void {
    const v = this.surgeOf(f)
    const act = stepSurgeButton(this.surgeBtn, this.input.surge, dt, { segs: segments(v), awakened: this.awakened(f), lastBreath: this.breathReady(f), harmonist: this.harmonist })
    if (act && can) this.surgeAct(f, act)
  }

  /** combat-depth 23: what a Surge press does (Steps 24-27 fill these in) */
  private surgeAct(f: Fighter, act: Exclude<SurgeAct, null>): void {
    this.fight.event('surge', f.id, -1, act)
    if (this.labOn) this.labLog('surge', f, null, { note: act })
    if (act === 'strike') this.startSurgeStrike(f)
    else if (act === 'ultimate') this.startUlt(f, 'ultimate')
    else if (act === 'awaken') this.startAwaken(f)
    else if (act === 'release') this.release(f)
    else if (act === 'lastBreath') this.startUlt(f, 'lastBreath')
  }

  /** combat-depth 27: Last Breath (D4): ready once a match at or under 30% health (12 s after a miss or a block) */
  private breathOf(f: Fighter): LastBreathState {
    let b = this.breath.get(f.id)
    if (!b) {
      b = makeLastBreath()
      this.breath.set(f.id, b)
    }
    return b
  }

  private breathReady(f: Fighter): boolean {
    return f.alive && lastBreathReady(this.breathOf(f), f.hp / f.maxHp, this.matchTime)
  }

  // ---------------- combat-depth 26: Awakening (D4) ----------------

  /** Hold Surge with 3 segments: 10 s Awakened (paused while a foe it hit is stunned or down, 16 s at most). */
  private startAwaken(f: Fighter): boolean {
    if (this.awaken.has(f.id)) return false
    const left = spendSurge(this.surgeOf(f), 3)
    if (left === null) return false
    this.surgeV.set(f.id, left)
    this.awaken.set(f.id, { f, a: startAwakening() })
    this.punchBurst(f, COMBO_LAST)
    this.awakenRun.begin(f, f.bendEl) // the shock going in
    this.audio.gong()
    this.fight.event('awaken', f.id, -1)
    if (this.labOn) this.labLog('awaken', f, null)
    return true
  }

  /** Release: a 70% Ultimate that ends Awakening. */
  private release(f: Fighter): void {
    if (!this.awaken.has(f.id)) return
    if (this.startUlt(f, 'release')) this.endAwaken(f)
  }

  private endAwaken(f: Fighter): void {
    if (!this.awaken.delete(f.id)) return
    this.fight.event('awaken-end', f.id, -1)
    if (this.labOn) this.labLog('awaken-end', f, null)
  }

  private awakened(f: Fighter): boolean {
    return this.awaken.size > 0 && this.awaken.has(f.id)
  }

  /** Tim 14 Dec: the aura, the ground ring, the particles and the dash trail of each awakened fighter. */
  private awakeList: { c: Fighter; el: ElementId; left: number; dashing: boolean }[] = []
  private stepAwakenLooks(dt: number): void {
    const list = this.awakeList
    list.length = 0
    for (const { f, a } of this.awaken.values()) if (f.alive) list.push({ c: f, el: f.bendEl, left: Math.min(a.left, AWAKEN.cap - a.total), dashing: isDashing(f.mv) || isDodging(f.mv) })
    this.awakenRun.update(dt, list)
  }

  /** Tim 14 Dec: the Element Charge begins (a dodge at a sprint): cool-down, look, the hits (element-charge-run.ts). */
  private startCharge(f: Fighter): void {
    f.chargeCd = CHARGE.cd
    this.paceBegan(f, 'charge')
    if (f.role === 'player') this.callOrder('charge')
    else this.shout('push', f)
    dropGuard(f.grd)
    cancelCharge(f.strike)
    cancelCombo(f.combo)
    f.swing = -1
    this.charge.start(f, f.bendEl, f.mv.slideDirX, f.mv.slideDirZ, f.role !== 'player')
  }

  /** A foe the charge went through drops what it was doing: swing, combo, heavy, charged bend, guard. */
  private disarm(v: Fighter): void {
    if ('hordeI' in v || !v.alive) return
    v.swing = -1
    cancelCombo(v.combo)
    cancelCharge(v.strike)
    dropGuard(v.grd)
    const h = this.heavies.get(v.id)
    if (h && heavyBusy(h)) cancelHeavy(h)
  }

  /** Tim 14 Dec: the element wall in front of each blocking fighter near the camera (guard-wall.ts). */
  private stepGuardWalls(dt: number): void {
    const list = this.guardList
    list.length = 0
    const cx = this.camera.position.x
    const cz = this.camera.position.z
    const far2 = GUARD_LOOK.far * GUARD_LOOK.far
    const was = this.guardWas
    for (const f of this.fighters) {
      const up = f.alive && f.grd.holding && f.stunT <= 0
      if (!up && !was.has(f.id)) continue
      if (!f.alive || (f.x - cx) ** 2 + (f.z - cz) ** 2 > far2) {
        was.delete(f.id)
        continue
      }
      list.push({ id: f.id, el: f.bendEl, x: f.x, z: f.z, g: heightAt(f.x, f.z), y: f.mv.y, yaw: f.yaw, up })
    }
    if (list.length > 1) list.sort((a, b) => (a.x - cx) ** 2 + (a.z - cz) ** 2 - ((b.x - cx) ** 2 + (b.z - cz) ** 2))
    this.guardWalls.update(dt, list)
    was.clear()
    // keep reporting a let-go guard while its wall falls
    for (const v of list) if (v.up || this.guardWalls.standing(v.id)) was.add(v.id)
  }

  private stepAwakenings(dt: number): void {
    for (const { f, a } of this.awaken.values()) {
      if (!f.alive) {
        this.awaken.delete(f.id)
        continue
      }
      // the timer waits while a foe this fighter just hit is still reeling (stunned or on the ground)
      const lh = this.fight.target >= 0 && f.role === 'player' ? this.fighters.find((o) => o.id === this.fight.target) : this.minds.get(f)?.target ?? null
      const paused = !!lh && lh.alive && (lh.stunT > 0 || lh.downT >= 0) && (this.lastHit.get(lh.id)?.by === f.id)
      if (stepAwakening(a, dt, paused)) this.endAwaken(f)
    }
    // grey health goes when its maker is gone
    for (const [id, g] of this.grey) if (!this.awaken.has(g.by) || !this.fighters.some((o) => o.id === id && o.alive)) this.grey.delete(id)
  }

  // ---------------- combat-depth 25: Ultimates (D4) ----------------

  /** Start an Ultimate (3 segments), a Release (Awakening, 70%) or Last Breath. One at a time on the field. */
  private startUlt(f: Fighter, kind: UltKind): boolean {
    if (this.ult || !f.alive || f.stunT > 0) return false
    if (kind !== 'lastBreath' && (f.role === 'player' ? this.harmonist : f.hero === 'harmonist')) return false
    if (kind === 'ultimate') {
      const left = spendSurge(this.surgeOf(f), 3)
      if (left === null) return false
      this.surgeV.set(f.id, left)
    }
    cancelCombo(f.combo)
    f.swing = -1
    const hv = this.heavyOf(f)
    if (heavyBusy(hv)) cancelHeavy(hv)
    this.paceBegan(f, 'heavy')
    const m = ultMove(f.bendEl, kind)
    const len = flashTime(kind)
    this.ult = { by: f, kind, m, t: 0, phase: 'flash', targets: [], x: f.x, z: f.z, yaw: f.role === 'player' ? this.camYaw : f.yaw, cx: f.x, cz: f.z, hit: false, landed: false, gale: -1, puffT: 0 }
    if (f.role === 'player') f.yaw = this.camYaw
    this.ultVis.startFlash(f.x, heightAt(f.x, f.z), f.z, len, kind === 'lastBreath')
    this.warnSwing(f, len) // bots see the flash too and may dodge it
    this.audio.gong()
    this.fight.event('ultimate', f.id, -1, `${kind} ${m.name}`)
    if (this.labOn) this.labLog('ultimate', f, null, { note: `${kind} ${m.name}` })
    return true
  }

  private stepUlt(dt: number): void {
    const u = this.ult
    if (!u) return
    this.ultVis.update(dt)
    const f = u.by
    if (!f.alive) {
      this.endUlt()
      return
    }
    u.t += dt
    if (u.phase === 'flash') {
      f.kx = f.kz = 0
      if (u.t < flashTime(u.kind)) return
      // who is caught: everyone in the area not dodging right now
      const fy = Math.sin(u.yaw)
      const fz = Math.cos(u.yaw)
      const foes = this.fighters.filter((o) => o.alive && o !== f && this.foe(o.faction, f.faction))
      const pick = ultTargets(f.bendEl, u.kind, fy, fz, foes.map((o) => ({ dx: o.x - f.x, dz: o.z - f.z, dodging: isInvulnerable(o.mv) || isDodging(o.mv) })))
      u.targets = pick.map((i) => foes[i])
      this.ultLog.push({ by: f.id, kind: u.kind, el: f.bendEl, caught: u.targets.length, t: this.matchTime })
      if (!u.targets.length) {
        this.fight.event('ultimate-miss', f.id, -1)
        if (this.labOn) this.labLog('ultimate-miss', f, null)
        this.endUlt()
        return
      }
      let sx = 0
      let sz = 0
      for (const v of u.targets) {
        sx += v.x
        sz += v.z
      }
      u.cx = sx / u.targets.length
      u.cz = sz / u.targets.length
      u.x = f.x
      u.z = f.z
      u.phase = 'cine'
      u.t = 0
      if (f.bendEl === 'water' && u.kind !== 'lastBreath') this.ultVis.startWhirl(f.x, heightAt(f.x, f.z), f.z, u.m.radius, u.m.cine)
      return
    }
    // the cinematic: everyone else stands frozen; the caught are held in the move
    for (const o of this.fighters) {
      if (!o.alive || o === f) continue
      o.stunT = Math.max(o.stunT, 0.12)
      if (!u.targets.includes(o)) {
        o.kx = 0
        o.kz = 0
      }
    }
    // tap to skip (the player's own Ultimate): straight to the blow and the end
    const skip = f.role === 'player' && u.t > 0.2 && (this.tapBuf > 0 || this.input.jumpEdge)
    this.ultChoreo(u, dt)
    if (!u.hit && (u.t >= u.m.hitAt || skip)) this.ultBlow(u)
    if (u.t >= u.m.cine || skip) this.endUlt()
  }

  /** each element's moves during the cinematic (looks from the element visuals already in the game) */
  private ultChoreo(u: NonNullable<Game['ult']>, dt: number): void {
    const f = u.by
    const el = f.bendEl
    u.puffT -= dt
    const puff = u.puffT <= 0
    if (puff) u.puffT = 0.08
    if (u.kind === 'lastBreath') {
      if (puff) this.punchBurst(f, 2)
      return
    }
    if (el === 'fire') {
      // Phoenix Dive: leap, then dive onto the middle of the caught
      const up = u.m.hitAt * 0.55
      const k = u.t <= up ? 0 : Math.min(1, (u.t - up) / (u.m.hitAt - up))
      f.x = u.x + (u.cx - u.x) * k
      f.z = u.z + (u.cz - u.z) * k
      f.mv.y = phoenixHeight(Math.min(u.t, u.m.hitAt), u.m)
      f.mv.vy = 0
      f.mv.grounded = f.mv.y <= 0
      if (puff && f.mv.y > 0.5) this.fx.flame(f.x, heightAt(f.x, f.z) + f.mv.y + 0.8, f.z, 0, -2, 0, 0.5, 1.4)
    } else if (el === 'water') {
      // Maelstrom: pulled in, frozen, then the burst
      const pullEnd = u.m.cine * ULTIMATE.pullUntil
      for (const v of u.targets) {
        if (u.t < pullEnd) {
          const dx = f.x - v.x
          const dz = f.z - v.z
          const d = Math.hypot(dx, dz) || 1
          if (d > 1.6) {
            v.x += (dx / d) * Math.min(d - 1.6, 6 * dt)
            v.z += (dz / d) * Math.min(d - 1.6, 6 * dt)
          }
        } else v.frostT = Math.max(v.frostT, 1.2)
      }
      if (puff && u.t < pullEnd) this.water.splash(f.x + (Math.random() - 0.5) * u.m.radius, heightAt(f.x, f.z) + 0.3, f.z + (Math.random() - 0.5) * u.m.radius, 0.8, heightAt(f.x, f.z), true)
    } else if (el === 'earth') {
      // Mountain's Fall: a ring of spikes bursts up round the caster
      if (u.gale < 0 && u.t >= 0.15) {
        u.gale = 0
        for (let i = 0; i < ULTIMATE.spikes; i++) {
          const a = (i / ULTIMATE.spikes) * Math.PI * 2
          const r = i % 2 ? u.m.radius * 0.55 : u.m.radius * 0.9
          this.sig.spike(f.x + Math.sin(a) * r, f.z + Math.cos(a) * r, 1.2)
        }
        for (const v of u.targets) this.sig.spike(v.x, v.z, 1.3)
        this.earthShake(f.x, f.z, 0.8)
      }
    } else {
      // Heaven's Gale: blink to each caught foe in turn, a cut each
      const i = galeStep(u.t, u.m, u.targets.length)
      if (i !== u.gale) {
        u.gale = i
        if (i >= 0) {
          const v = u.targets[i]
          const a = Math.atan2(f.x - v.x, f.z - v.z) + 0.6
          f.x = v.x + Math.sin(a) * 1.3
          f.z = v.z + Math.cos(a) * 1.3
          f.yaw = Math.atan2(v.x - f.x, v.z - f.z)
          this.airBurst(v.x, v.z, 'gust', 0.6)
          this.punchBurst(f, COMBO_LAST)
        } else if (u.t > 0.3) {
          f.x = u.x
          f.z = u.z
        }
      }
    }
  }

  /** the Ultimate's blow on everyone caught */
  private ultBlow(u: NonNullable<Game['ult']>): void {
    u.hit = true
    const f = u.by
    const el = f.bendEl
    const g = heightAt(u.cx, u.cz)
    if (u.kind === 'lastBreath') this.surgeLook(f)
    else if (el === 'fire') {
      f.mv.y = 0
      f.mv.grounded = true
      this.fire.ring(u.cx, u.cz, g, 'ground', u.m.radius)
      this.fire.crater(u.cx, u.cz, 3.2)
      this.fire.scorchAt(u.cx, u.cz, u.m.radius * 0.8, true)
    } else if (el === 'water') {
      for (const v of u.targets) this.water.shatter(v.x, heightAt(v.x, v.z) + 1, v.z, 1.2, heightAt(v.x, v.z))
      this.water.wave(f.x, f.z, u.yaw, 'tidal', u.m.radius)
    } else if (el === 'earth') this.earthShake(f.x, f.z, 1)
    else {
      f.x = u.x
      f.z = u.z
      this.airBurst(f.x, f.z, 'slam', 1.2)
    }
    if (f.role === 'player' || u.targets.some((v) => v.role === 'player')) this.feel.addTrauma(0.55)
    this.feel.hitStop(HIT_STOP.ending)
    let landed = false
    for (const v of u.targets) {
      if (!v.alive) continue
      // Last Breath can be blocked (then it comes back in 12 s); an Ultimate that caught you cannot
      if (u.kind === 'lastBreath' && v.grd.holding) {
        const dx = f.x - v.x
        const dz = f.z - v.z
        const d = Math.hypot(dx, dz) || 1
        if ((Math.sin(v.yaw) * dx + Math.cos(v.yaw) * dz) / d > 0.2) {
          if (this.labOn) this.labLog('blocked', f, v, { dmg: 0, note: 'last breath' })
          continue
        }
      }
      const dmg = ultDamage(this.balanceKind(v), v.hp, v.maxHp, u.kind)
      landed = true
      v.hp -= dmg
      v.hurt = 0.2
      v.hitsN++
      v.hitT = 0
      this.lastDamage = dmg
      if (f.role === 'player') this.stats.damage += Math.min(dmg, Math.max(0, v.hp + dmg))
      this.popup(v.x, heightAt(v.x, v.z) + 1.8, v.z, dmg, f.faction, v.role === 'player')
      if (this.labOn) this.labLog('hit', f, v, { dmg, note: u.kind })
      if (v.role === 'player') this.playerHurt(0.8, f.x, f.z)
      if (el === 'fire' && u.kind !== 'lastBreath') {
        v.burnT = Math.max(v.burnT, ULTIMATE.burn)
        v.burnDps = Math.max(v.burnDps, 4)
      }
      if (el === 'earth' && u.kind !== 'lastBreath') launchUp(v.mv, Math.sqrt(2 * 26 * ULTIMATE.launch))
      if (el === 'air' && u.kind !== 'lastBreath') launchUp(v.mv, Math.sqrt(2 * 26 * 1.2))
      if (v.hp <= 0) this.fell(v, f)
      else this.addSurge(v, 'taken')
    }
    u.landed = landed
  }

  // ---------------- combat-depth 28: Ending Strikes (D9, finisher.ts) ----------------

  /** the Broken foe a light from `f` would end now (nearest within 3 m), or null */
  private endTarget(f: Fighter): Fighter | null {
    let best: Fighter | null = null
    let bd = Infinity
    for (const v of this.fightersNear(f.x, f.z, ENDING.reach + 1)) {
      if (!v.alive || v === f || !this.foe(f.faction, v.faction) || !this.fight.isBroken(v.id)) continue
      if (this.ends.some((e) => e.v === v || e.by === v)) continue
      const d = Math.hypot(v.x - f.x, v.z - f.z)
      if (canEnd(true, d) && d < bd) {
        bd = d
        best = v
      }
    }
    return best
  }

  private tryEnding(f: Fighter): boolean {
    if (!f.alive || this.ends.some((e) => e.by === f) || (this.ult && this.ult.by === f)) return false
    const v = this.endTarget(f)
    if (!v) return false
    this.startEnding(f, v, false)
    return true
  }

  /** a heavy within 2 m of a knocked-down soldier: one stamp, 0.5 s */
  private tryGroundFinish(f: Fighter): boolean {
    if (!f.alive || this.ends.some((e) => e.by === f)) return false
    for (const v of this.fightersNear(f.x, f.z, 3)) {
      if (!v.alive || !this.foe(f.faction, v.faction) || this.ends.some((e) => e.v === v)) continue
      const kind = this.balanceKind(v)
      if (canGroundFinish(v.downT >= 0, kind === 'soldier' || kind === 'vanguard', Math.hypot(v.x - f.x, v.z - f.z))) {
        this.startEnding(f, v, true)
        return true
      }
    }
    return false
  }

  private startEnding(f: Fighter, v: Fighter, grounded: boolean): void {
    this.paceBegan(f, 'heavy')
    const m = endMove(f.bendEl, grounded)
    cancelCombo(f.combo)
    f.swing = -1
    const hv = this.heavyOf(f)
    if (heavyBusy(hv)) cancelHeavy(hv)
    const yaw = Math.atan2(v.x - f.x, v.z - f.z)
    f.yaw = yaw
    f.cast = m.clip
    f.castLead = m.blow
    f.castFaceT = Math.max(f.castFaceT, m.time)
    v.stunT = Math.max(v.stunT, m.time + 0.1)
    v.yaw = yaw + Math.PI
    const kind = this.balanceKind(v)
    this.ends.push({ by: f, v, m, t: 0, hit: false, x: f.x, z: f.z, vx: v.x, vz: v.z, yaw, soldier: kind === 'soldier' || kind === 'vanguard', puffT: 0 })
    if (f.role === 'player' || v.role === 'player') this.audio.duck(0.7)
    this.fight.event('ending', f.id, v.id, m.name)
    if (this.labOn) this.labLog('ending', f, v, { note: m.name })
  }

  private stepEndings(dt: number): void {
    for (let i = this.ends.length - 1; i >= 0; i--) {
      const e = this.ends[i]
      e.t += dt
      const f = e.by
      // both stand still for the strike (the victim is held in place while it lives)
      f.x = e.x
      f.z = e.z
      f.kx = f.kz = 0
      f.yaw = e.yaw
      if (e.v.alive && !e.hit) {
        e.v.x = e.vx
        e.v.z = e.vz
        e.v.kx = e.v.kz = 0
      }
      if (!e.hit && e.t < e.m.blow) this.endingWindup(e, dt)
      if (!e.hit && e.t >= e.m.blow) this.endingBlow(e)
      if (e.hit && e.soldier) this.endingFade(e, dt)
      if (e.t >= e.m.time || !f.alive) this.ends.splice(i, 1)
    }
  }

  /** the build-up: fire glows in the palm, water spirals round the foe, the ground cracks, the wind gathers */
  private endingWindup(e: Game['ends'][number], dt: number): void {
    e.puffT -= dt
    if (e.puffT > 0 || !this.nearCamera(e.vx, e.vz)) return
    e.puffT = 0.06
    const g = heightAt(e.vx, e.vz)
    const el = e.by.bendEl
    const a = e.t * 14
    if (el === 'fire') this.fx.flame(e.vx, g + 1.2, e.vz, 0, 0.6, 0, 0.3, 10)
    else if (el === 'water') this.smokeFx.mist(e.vx + Math.sin(a) * 0.7, g + 0.4 + e.t, e.vz + Math.cos(a) * 0.7, Math.cos(a) * 1.5, 0.8, -Math.sin(a) * 1.5, 0.5, 14)
    else if (el === 'earth') this.fx.pebble(e.vx + Math.sin(a) * 0.6, g + 0.1, e.vz + Math.cos(a) * 0.6, g, 0, 0)
    else this.fx.leaf(e.vx + Math.sin(a) * 0.8, g + 0.3 + e.t, e.vz + Math.cos(a) * 0.8, Math.cos(a) * 2, 1.5, -Math.sin(a) * 2)
  }

  private nearCamera(x: number, z: number): boolean {
    return Math.hypot(x - this.camera.position.x, z - this.camera.position.z) < 45
  }

  private endingBlow(e: Game['ends'][number]): void {
    e.hit = true
    const f = e.by
    const v = e.v
    const el = f.bendEl
    const g = heightAt(e.vx, e.vz)
    this.feel.hitStop(HIT_STOP.ending)
    if (f.role === 'player' || v.role === 'player') this.feel.addTrauma(0.35)
    this.audio.finisher(1.2, f.role === 'player' ? undefined : this.soundAt(f))
    // nearby foes 2 m from the victim are pushed back
    for (const o of this.fightersNear(e.vx, e.vz, ENDING.push + 0.5)) {
      if (o === v || o === f || !o.alive || !this.foe(f.faction, o.faction)) continue
      const dx = o.x - e.vx
      const dz = o.z - e.vz
      const d = Math.hypot(dx, dz) || 1
      if (d > ENDING.push) continue
      o.kx += (dx / d) * ENDING.pushKnock
      o.kz += (dz / d) * ENDING.pushKnock
    }
    if (v.alive) {
      const kind = this.balanceKind(v)
      const vk = e.soldier ? 'soldier' : kind === 'warlord' ? 'rival' : 'captain'
      const dmg = endDamage(vk, v.hp, v.maxHp, 1) // a rival's bar is one pip: the Ending takes it
      v.hp -= dmg
      v.hurt = 0.2
      v.hitsN++
      v.hitT = 0
      this.lastDamage = dmg
      if (f.role === 'player') this.stats.damage += dmg
      this.popup(v.x, g + 1.8, v.z, dmg, f.faction, v.role === 'player')
      if (this.labOn) this.labLog('hit', f, v, { dmg, note: `ending ${e.m.name}` })
      if (v.role === 'player') this.playerHurt(0.8, f.x, f.z)
      this.fight.endBreakOf(v.id)
      if (v.hp <= 0 || e.soldier) {
        this.fell(v, f)
        // soldiers leave as ash / mist / stone / wind: the body is taken off at once, the effect carries on
        if (e.soldier && v.role !== 'player' && !v.hero) v.deadT = BODY.stay + BODY.sink - 0.001
      } else {
        // captains: kneel smoking (Fire) / frozen kneeling (Water) / thrown out of the stone (Earth) / slammed down (Air)
        v.downT = 0
        v.stunT = Math.max(v.stunT, e.m.kneel)
        if (el === 'fire') {
          v.burnT = Math.max(v.burnT, 2)
          v.burnDps = Math.max(v.burnDps, 3)
        } else if (el === 'water') v.frostT = Math.max(v.frostT, e.m.kneel + 0.5)
        else if (el === 'earth') {
          launchUp(v.mv, Math.sqrt(2 * 26 * 1.2))
          v.kx += Math.sin(e.yaw) * 6
          v.kz += Math.cos(e.yaw) * 6
        }
      }
    }
    // the blow's look
    if (el === 'fire') {
      this.fire.ring(e.vx, e.vz, g, 'ground', 1.6)
      this.fire.scorchAt(e.vx, e.vz, 1.4, false)
    } else if (el === 'water') {
      this.water.shatter(e.vx, g + 1, e.vz, 1, g)
      this.water.wetAt(e.vx, e.vz, 1.6)
    } else if (el === 'earth') {
      this.sig.spike(e.vx, e.vz, e.soldier ? 1.4 : 1.0)
      this.earthShake(e.vx, e.vz, 0.3)
    } else this.airBurst(e.vx, e.vz, e.soldier ? 'gust' : 'slam', 0.8)
    this.addSurge(f, 'ending')
    this.fight.refillShed(f.id, ENDING.shedPips)
    this.fight.event('ending-blow', f.id, v.id, e.m.name)
  }

  /** a soldier leaving: ash and embers blow away, mist drifts off, stone crumbles, wind carries it up */
  private endingFade(e: Game['ends'][number], dt: number): void {
    e.puffT -= dt
    if (e.puffT > 0 || !this.nearCamera(e.vx, e.vz)) return
    e.puffT = 0.05
    const m = e.m
    const k = 1 - Math.min(1, Math.max(0, (e.t - m.blow) / (m.time - m.blow)))
    const n = Math.max(1, Math.round(this.fire.count(END_PARTICLES.high / 10) * k))
    const g = heightAt(e.vx, e.vz)
    const wx = Math.sin(e.yaw)
    const wz = Math.cos(e.yaw)
    for (let i = 0; i < n; i++) {
      const y = g + 0.2 + Math.random() * 1.6
      const ox = (Math.random() - 0.5) * 0.6
      const oz = (Math.random() - 0.5) * 0.6
      const x = e.vx + ox
      const z = e.vz + oz
      switch (m.soldier) {
        case 'ash':
          if (i % 2) this.fx.emberFall(x, y, z, wx * 1.5, 0.8, wz * 1.5, g)
          else this.smokeFx.smoke(x, y, z, wx * 1.2, 0.7, wz * 1.2, 1.2, 12, 0.25)
          break
        case 'mist':
          this.smokeFx.mist(x, y, z, wx * 0.6 + ox, 0.5, wz * 0.6 + oz, 1.2, 18)
          if (i % 3 === 0) this.fx.glint(x, y, z, 0, 0.4, 0, 0.6, 6)
          break
        case 'stone':
          this.fx.crumble(x, y, z, g)
          break
        default:
          this.fx.leaf(x, y, z, ox * 2, 4 + Math.random() * 2, oz * 2)
          this.smokeFx.mist(x, y, z, ox, 3, oz, 0.8, 12)
      }
    }
  }

  // ---------------- combat-depth 32: rival captains (D11, rival.ts) ----------------

  private stepRival(dt: number): void {
    const rv = this.rival
    if (rv) {
      const f = rv.f
      if (!f.alive) {
        this.rival = null
        return
      }
      const ph = rivalPhase(rv.pips, f.hp / f.maxHp)
      if (ph > rv.phase) {
        rv.phase = ph
        f.stunT = Math.max(f.stunT, RIVAL.pose)
        f.speed *= RIVAL.phaseSpeed
        f.period /= RIVAL.phaseSpeed
        this.announce(rivalLine(rv.el, ph as 2 | 3))
        // phase 3: Last Breath and an Ultimate when the meter allows (the meter fills for it)
        if (ph === 3) this.surgeV.set(f.id, Math.max(this.surgeOf(f), SURGE.max))
        this.fight.event('rival-phase', f.id, -1, `${ph}`)
        if (this.labOn) this.labLog('rival-phase', f, null, { note: `${ph}` })
      }
      return
    }
    if (this.rivalCalled || this.phase !== 'play' || this.mode.id !== 'depth' || this.labOn) return
    this.rivalCheckT -= dt
    if (this.rivalCheckT > 0) return
    this.rivalCheckT = 1
    if (rivalCall(this.matchTime, this.stats.kills)) this.callRival()
  }

  /** the enemy city's rival takes the field, 22 m from the player towards that city */
  private callRival(el?: ElementId): Fighter | null {
    const p = this.player()
    if (!p) return null
    const pick = el ?? ORDER.find((e) => this.foe(e, this.element) && this.coreState[e]?.alive) ?? ORDER.find((e) => this.foe(e, this.element))
    if (!pick) return null
    this.rivalCalled = true
    const dx = LAYOUTS[pick].x - p.x
    const dz = LAYOUTS[pick].z - p.z
    const d = Math.hypot(dx, dz) || 1
    const k = Math.min(RIVAL.spawnDist, d * 0.5)
    const x = p.x + (dx / d) * k
    const z = p.z + (dz / d) * k
    const f = this.spawnFighter(pick, 'skirmish', x, z, Math.atan2(p.x - x, p.z - z), pick, { cls: 'samurai' })
    f.maxHp *= RIVAL.hpK
    f.hp = f.maxHp
    f.damage *= RIVAL.damageK
    this.rival = { f, el: pick, pips: RIVAL.pips, phase: 1, perils: 0 }
    this.surgeV.set(f.id, 100)
    this.announce(rivalLine(pick, 'enter'))
    this.music.stinger('wave')
    this.fight.event('rival', f.id, -1, rivalFullName(pick))
    return f
  }

  // ---------------- combat-depth 35: Duel mode (D12, duel.ts) ----------------

  /** `worn`: the exported character the player wears, or null. */
  private setupDuel(p: Fighter, worn: string | null): void {
    const d = this.setup.duel ?? { foe: 'fire', rounds: 3 as const, standoff: true, dojo: null }
    this.duelPick = parseFoe(d.foe, ORDER.find((e) => e !== p.faction) ?? 'fire')
    if (this.duelPick.el === p.faction && !this.foe(p.faction, this.duelPick.el)) this.duelPick = { el: ORDER.find((e) => e !== p.faction) ?? 'fire', rival: this.duelPick.rival }
    this.duel = newDuel(d.rounds)
    if (!this.duelHud) this.duelHud = new DuelHud(this.hud)
    const el = this.duelPick.el
    const s = DUEL.start
    let theirs = this.motion.on ? this.motion.character(el, this.mode.id === 'trial2' ? 'foe' : 'trial', worn) : null
    const body = this.motion.body(theirs, el)
    if (!body) theirs = null
    if (this.mode.id === 'trial2') {
      // Trial 2: stone against water; both have the same health and speed (bending-fight.ts)
      const f = this.spawnFighter(el, 'skirmish', FIGHT.start, 0, -Math.PI / 2, el, { cls: 'samurai', body })
      this.duelFoe = f
      p.maxHp = f.maxHp = FIGHT.health
      this.makeBending().begin({
        player: p, foe: f, books: [this.motion.book(worn), this.motion.book(theirs)], el: p.faction, foeEl: el,
        skill: normalizeDifficulty(this.setup.difficulty), practice: !!d.dojo, seed: Math.floor(Math.random() * 1e9),
      })
      this.duelRound(true)
      this.duel.phaseT = DUEL.intro // the 3, 2, 1 before the match was the first round's
      if (d.dojo) this.view.duel = { status: 'play', line: this.duelLine(this.duel) } // (for the start card)
      return
    }
    if (d.dojo) {
      // the Dojo: the practice dummy with the behaviour picked in the setup
      this.labOn = true
      this.labQuiet = true
      const f = this.spawnFighter(el, 'skirmish', s.x + DUEL.apart / 2, s.z, -Math.PI / 2, el, { cls: 'samurai' })
      this.labDummy = { id: f.id, behaviour: normalizeBehaviour(d.dojo), t: 0, swings: 0, perils: 0, homeX: f.x, homeZ: f.z }
      this.duelFoe = f
    } else {
      const f = this.spawnFighter(el, 'skirmish', s.x + DUEL.apart / 2, s.z, -Math.PI / 2, el, { cls: 'samurai', body })
      this.duelFoe = f
      f.damage *= DUEL.foeDamage // smoothness pass (Tim 12 Dec): no more one-second stun from every ordinary blow
      if (this.duelPick.rival) {
        f.maxHp *= RIVAL.hpK
        f.hp = f.maxHp
        f.damage *= RIVAL.damageK
        this.rival = { f, el, pips: 1, phase: 1, perils: 0 }
        this.rivalCalled = true
      }
    }
    if (this.mode.id === 'duel') {
      for (const g of [p, this.duelFoe]) g.hp = g.maxHp = duelHealth(g.bendEl, g.maxHp, ELEMENTS[g.bendEl].playerHp)
      this.mercy = newMercy()
      if (!this.labDummy) this.duelPace = newFoePace(el, this.levelOf(this.duelFoe))
    }
    this.duelRound(true)
  }

  /** both back to their marks, health full, Balance / Energy / Shed pips reset; Surge carries (D12) */
  private duelRound(first: boolean): void {
    const p = this.player()
    const f = this.duelFoe
    if (!p || !f) return
    const marks = this.pairBend ? duelMarks({ x: 0, z: 0 }, FIGHT.start * 2) : duelMarks(DUEL.start, DUEL.apart)
    if (!first) this.clearRound()
    if (this.duelPace) openRound(this.duelPace)
    if (this.mercy) this.mercy = newMercy()
    for (const [g, mark] of [[p, marks[0]], [f, marks[1]]] as const) {
      if (!g.alive || !first) this.reviveHero(g, 1)
      g.hp = g.maxHp
      putOnMark(g, mark)
      this.fight.resetFighter(g.id)
      this.grey.delete(g.id)
      this.awaken.delete(g.id)
    }
    if (this.duelPick.rival && !this.rival && !this.labDummy) this.rival = { f, el: this.duelPick.el, pips: 1, phase: 1, perils: 0 }
    this.energy = SIGNATURE.energy.max
    this.camYaw = Math.PI / 2
    this.bending?.round()
    this.duelHud?.say(this.duel && !this.duelStill() ? roundLabel(this.duel) : '')
    if (!first) {
      // the two are back on their marks: the picture cuts there with them, it does not swing across the court
      this.fillCircles()
      this.lookYaw = this.lookPitch = this.swingV = 0
      this.snapCamera()
    }
    if (!first && !this.duelStill()) this.bow(0.3, p, f)
  }

  /** Nothing of the round before goes on in the next: shots in the air, walls, blows and moves under way, plans. */
  private clearRound(): void {
    this.clearBends()
    this.kit.clear()
    this.tech.clear()
    this.charge.clear()
    this.heavies.clear()
    this.botHeavyFs.clear()
    this.juggles.clear()
    this.stunCaps.clear()
    for (let i = this.perils.length - 1; i >= 0; i--) this.endPeril(i)
    this.ends.length = 0
    this.ult = null
    this.ultVis.clear()
    this.drop = null
    this.sOff = null
    this.pounding = false
    this.fightSlowT = 0
    this.minds = new WeakMap()
    this.acts = new WeakMap()
    this.auras.clear()
    this.reacts.clear()
    this.rzones.length = 0
    this.tellVis.clear()
  }

  /** Duel: the foe's pace, if `f` is that foe. */
  private paceOf(f: Fighter): FoePace | null {
    return f === this.duelFoe ? this.duelPace : null
  }

  /** Duel: the foe has begun an attack of this kind. */
  private paceBegan(f: Fighter, kind: AttackKind): void {
    const pace = this.paceOf(f)
    if (pace) attackBegan(pace, kind)
  }

  /** Duel, each tick: the foe's pace, and the player's stun kept short. */
  private stepDuelPace(p: Fighter, f: Fighter, dt: number): void {
    const fight = this.duel?.phase === 'fight' && !this.sOff
    if (this.duelPace) {
      const busy = f.swing >= 0 || f.mv.charging || heavyBusy(this.heavyOf(f)) || this.ult?.by === f || this.perils.some((e) => e.by === f) || this.ends.some((e) => e.by === f) || (this.botAct(f).comboLeft > 0 && mayChain(this.duelPace) && f.stunT <= 0)
      stepFoePace(this.duelPace, dt, { held: !fight, busy, stunned: f.stunT > 0 }, Math.random())
    }
    if (this.mercy && fight && p.alive && !this.ends.some((e) => e.v === p) && this.ult?.phase !== 'cine') {
      const held = p.stunT > 0
      const now = stepMercy(this.mercy, p.stunT, p.downT >= 0, dt)
      p.stunT = now.stun
      if (held && now.stun <= 0) this.fight.endBreakOf(p.id)
      if (now.safe > 0) p.guard = Math.max(p.guard, now.safe)
    }
  }

  /** The two bow to each other before a round, the winner after it (the motion library's `air.emote`). */
  private bow(after: number, ...who: (Fighter | null | undefined)[]): void {
    for (const g of who) if (g?.alive) this.motion.play(g.figure.anim, 'air.emote', after)
  }

  /** Practice (the Dojo, Trial 2's practice): no rounds and no clock. */
  private duelStill(): boolean {
    return !!this.labDummy || (this.mode.id === 'trial2' && !!this.setup.duel?.dojo)
  }

  private stepDuelMode(dt: number): void {
    const d = this.duel!
    const p = this.player()
    const f = this.duelFoe
    if (!p || !f) return
    const ps = p.alive ? p.hp / p.maxHp : 0
    const fs = f.alive ? f.hp / f.maxHp : 0
    const still = this.duelStill()
    const ev = still ? null : stepDuel(d, dt, ps, fs)
    if (still && d.phase === 'intro') {
      // the Dojo has no rounds: straight to practice
      d.phase = 'fight'
      this.duelHud?.say(this.labDummy ? 'Dojo' : 'Practice')
      this.duelCallT = 1.2
    }
    // practice in Trial 2: whoever does go down stands up again
    if (still && !this.labDummy && (!p.alive || !f.alive)) this.duelRound(false)
    if (ev === 'hajime') {
      // (the count before the match has already said it for Trial 2's first round)
      this.duelHud?.say(this.pairBend && d.round === 1 ? '' : 'Hajime!')
      this.duelCallT = 1
      if (this.setup.duel?.standoff !== false && f.alive) this.startStandoff(f)
    } else if (ev === 'round-end') {
      const w = d.lastWinner
      this.duelHud?.say(w === 'draw' ? 'Draw' : (ps <= 0 || fs <= 0 ? 'K.O.' : 'Time') + (w === 'player' ? ' · You win the round' : ' · Round lost'))
      this.duelCallT = DUEL.outro
      this.sOff = null
      if (w !== 'draw') this.bow(0.7, w === 'player' ? p : f)
    } else if (ev === 'next') this.duelRound(false)
    if (this.duelCallT > 0) {
      this.duelCallT -= dt
      if (this.duelCallT <= 0 && d.phase === 'fight') this.duelHud?.say('')
    }
    // before the fight and between rounds both stand still
    if (d.phase !== 'fight') {
      for (const g of [p, f]) if (g.alive) g.stunT = Math.max(g.stunT, 0.1)
    }
    // the soft ring: pushed back towards the middle, never out
    for (const g of [p, f]) {
      const dx = g.x - DUEL.centre.x
      const dz = g.z - DUEL.centre.z
      const dd = Math.hypot(dx, dz)
      const push = ringPush(dd)
      if (push > 0) {
        g.kx -= (dx / dd) * push * dt * 3.2
        g.kz -= (dz / dd) * push * dt * 3.2
      }
    }
    if (ev === 'hajime') p.stunT = f.stunT = 0
    this.stepDuelPace(p, f, dt)
    this.view.duel = { status: d.phase === 'done' ? d.status : 'play', line: this.duelLine(d) }
  }

  private duelLine(d: DuelState): string {
    if (this.labDummy) return 'Dojo: practise on the dummy'
    if (this.duelStill()) return `Practice: try all ${bendKit().order.length} moves`
    return `${roundLabel(d)} · ${d.wins[0]} – ${d.wins[1]}`
  }

  /** What the duel's foe is called when they have no name of their own. */
  private duellist(): string {
    return `${ELEMENTS[this.duelPick.el].name} ${this.mode.id === 'trial2' ? 'warrior' : 'captain'}`
  }

  private updateDuelHud(): void {
    const d = this.duel
    const p = this.player()
    const f = this.duelFoe
    if (!d || !p || !f || !this.duelHud) return
    const col = (el: ElementId): string => `#${ELEMENTS[el].accent.toString(16).padStart(6, '0')}`
    const foeName = this.duelPick.rival ? RIVALS[this.duelPick.el].name : this.labDummy ? 'Dummy' : this.duellist()
    this.duelHud.update(
      { name: 'You', hp: p.alive ? p.hp / p.maxHp : 0, balance: this.fight.balanceShare(p.id), surge: this.surgeOf(p), wins: d.wins[0], color: col(p.faction) },
      { name: foeName, hp: f.alive ? f.hp / f.maxHp : 0, balance: this.fight.balanceShare(f.id), surge: this.surgeOf(f), wins: d.wins[1], color: col(this.duelPick.el) },
      this.duelStill() ? DUEL.roundTime : timeLeft(d),
      toWin(d.rounds),
    )
    if (this.labDummy) this.updateDojo(p, f) // combat-depth 36
  }

  /** combat-depth 36: the Dojo read-out from the lab log, and its Reset button */
  private updateDojo(p: Fighter, f: Fighter): void {
    if (!this.dojoHud) this.dojoHud = new DojoHud(this.hud, GUARD.parryWindow, GUARD.perfectWindow)
    const log = this.combatLog
    for (let i = this.dojoSeen; i < log.length; i++) {
      const e = log[i]
      const toPlayer = e.on === p.id && e.by === f.id
      if (!toPlayer && !(e.by === p.id && e.on === f.id)) continue
      if (!['parried', 'blocked', 'hit'].includes(e.kind) && !e.kind.startsWith('peril-')) continue
      this.dojoLast = dojoRead({ kind: e.kind, toPlayer, pressAgo: e.pressAgo, note: e.note, dmg: e.dmg }, GUARD.parryWindow, GUARD.perfectWindow)
    }
    this.dojoSeen = log.length
    if (log.length >= 300) {
      // the log is capped (oldest dropped): start over
      log.length = 0
      this.dojoSeen = 0
    }
    const c = this.comboRun
    this.dojoHud.update(this.dojoLast, this.matchTime - c.t <= 1.2 ? c.n : 0, this.lastDamage, this.fight.balanceShare(f.id))
    if (this.dojoHud.resetTapped) {
      this.dojoHud.resetTapped = false
      this.duelRound(false)
      this.dojoLast = { line: 'Reset', tone: 'info', mark: -1 }
    }
  }

  // ---------------- Trial 2: the bending moves (bending-run.ts) ----------------

  /** What the player holds: a controller, a phone, or the keys. */
  private bendDevice(): BendDevice {
    return this.input.padConnected ? 'pad' : this.coarse() ? 'touch' : 'keys'
  }

  /** The runner with its looks and HUD, built once, behind the loading screen of the first Trial 2 match. */
  private makeBending(): BendRunner {
    if (this.bending) return this.bending
    const kit = { scene: this.scene, fx: this.fx, smoke: this.smokeFx, earth: this.earth, water: this.water, fire: this.fire, air: this.air }
    this.bending = new BendRunner(kit, {
      part: (id, part, out) => {
        const cap = this.fighters.find((f) => f.id === id)?.figure.anim
        return !!cap && bodyPart(cap, part, out)
      },
      blow: (to, by, s, e) => this.bendBlow(to as Fighter, by as Fighter, s, e),
      sound: (q, x, y, z) => {
        const p = this.player()
        const own = !!p && Math.hypot(p.x - x, p.z - z) < 2
        this.audio.element(q.cue, q.size, own ? undefined : { x, y: heightAt(x, z) + y, z }, q.delay ?? 0)
      },
      shake: (x, z, k) => this.earthShake(x, z, k),
      grass: (x, z, k) => this.world.pressGrass(x, z, k),
    }, this.hud)
    this.bending.setTier(this.perf.tier)
    return this.bending
  }

  /** Bodies on the motion library start, stop and turn by where a fighter wants to go, not by where they slide. */
  private tellWish(f: Fighter, it: MoveIntent, sprint: boolean): void {
    const m = f.figure.anim?.animator.motion
    if (!m) return
    const v = Math.hypot(it.wantX, it.wantZ)
    m.wish(v > 0.3 ? it.wantX / v : 0, v > 0.3 ? it.wantZ / v : 0, sprint)
  }

  /** One fighter's tick in Trial 2: the runner says what they do, this moves the body by the game's own rules. */
  private bendMove(f: Fighter, dt: number): void {
    const run = this.bending!
    const me = f.role === 'player'
    const foe = (me ? this.duelFoe : this.player()) ?? null
    const facing = foe?.alive ? foe : null
    const mv = f.mv
    const live = this.phase === 'play' && this.duel?.phase === 'fight'
    let stick: BendStick | null = null
    if (me) {
      const a = live ? this.input.forward : 0
      const b = live ? this.input.strafe : 0
      stick = this.bendStick
      stick.x = Math.sin(this.camYaw) * a - Math.cos(this.camYaw) * b
      stick.z = Math.cos(this.camYaw) * a + Math.sin(this.camYaw) * b
      stick.sprint = this.input.sprint && Math.hypot(a, b) > 0.2
      stick.jump = this.edge.jump && live
      stick.riding = mv.flying
      this.edge.jump = false
    }
    const d = run.drive(f, stick, live, dt)
    const stunned = f.stunT > 0
    if (d.started) {
      cancelCombo(f.combo)
      f.swing = -1
      if (me) this.bendPunch = 0
      if (Math.random() < 0.3) this.grunt('effort', 0.5, f)
    }
    stepGuard(f.grd, d.guard, dt)
    cancelCharge(f.strike)
    if (mv.flying && (!me || !live || !d.ride || stunned || this.pounding)) stopFlight(mv)

    // walking: the player round the foe at the distance they hold (as when locked on), the foe as it likes
    const len = Math.hypot(d.x, d.z)
    const punching = me ? comboActive(f.combo) : f.swing >= 0
    const pace = !d.free || stunned ? 0 : (d.speed * (punching ? (me ? COMBOS[f.bendEl][f.combo.step].move : 0.42) : 1)) / Math.max(1, len)
    const it = me ? this.moveIntent : this.botIntent
    it.wantX = d.x * pace
    it.wantZ = d.z * pace
    if (me && facing && !d.sprint && pace > 0 && len > 0.2) {
      const o = orbitWant(f.x, f.z, facing.x, facing.z, it.wantX, it.wantZ, this.orbitHold, dt)
      it.wantX = o.x
      it.wantZ = o.z
      this.orbitHold = o.hold
    } else if (me) this.orbitHold = -1
    this.slopeSpeed(f, it)
    it.jump = d.jump
    // Jump held in the air rides the element (move.ts FLIGHT), for as long as the stamina lasts
    it.jumpHeld = me && live && this.input.jumpHeld && d.ride && !stunned && !this.pounding
    it.flight = me && d.ride ? FLIGHT[f.faction] : null
    if (me) this.aimFlip(it, live ? this.input.forward : 0, live ? this.input.strafe : 0, dt)
    it.dodge = it.dodgeHeld = it.slide = it.charge = it.dash = it.dashBack = false
    it.slope = 0
    it.faceX = Math.sin(f.yaw)
    it.faceZ = Math.cos(f.yaw)
    if (!d.free) {
      const grip = Math.exp(-18 * dt) // a move takes the feet: what was left of the walk dies away
      mv.vx *= grip
      mv.vz *= grip
    }
    if (me) this.stepPlayerMove(f, dt)
    else stepMove(mv, it, dt)
    this.tellWish(f, it, d.sprint)
    if (d.y >= 0) {
      // the move holds the feet (the ridden slab, its hop)
      mv.y = d.y
      mv.vy = 0
      mv.grounded = true
    } else if (mv.grounded && mv.y > 0) {
      // ... and lets go: down they come
      if (mv.y > 0.25) mv.grounded = false
      else mv.y = 0
      mv.vy = 0
    }
    const [sx, sz] = this.stepInVel(f, dt)
    const slid = slideVelocity(f.x, f.z, mv.vx + d.vx + f.kx + sx, mv.vz + d.vz + f.kz + sz, f.radius, this.nearCircles(f.x, f.z))
    f.x += slid.vx * dt
    f.z += slid.vz * dt
    // a ride at full speed would carry them past the soft edge of the ring
    const far = Math.hypot(f.x - DUEL.centre.x, f.z - DUEL.centre.z)
    if (far > DUEL.ring + 2) {
      f.x = DUEL.centre.x + ((f.x - DUEL.centre.x) * (DUEL.ring + 2)) / far
      f.z = DUEL.centre.z + ((f.z - DUEL.centre.z) * (DUEL.ring + 2)) / far
    }
    run.settle(f)

    f.castFaceT = Math.max(0, f.castFaceT - dt)
    const sp = Math.hypot(mv.vx, mv.vz)
    if (d.yaw !== null) f.yaw = d.yaw
    // (a back or side flip out of a sprint faces the foe, or it would go over the wrong way)
    else if (((d.sprint && f.castFaceT <= 0) || mv.flying) && sp > 2 && !punching && !stunned) f.yaw = turnToward(f.yaw, runYaw(f, it), dt, 11, 11)
    else if (facing && !stunned) f.yaw = turnToward(f.yaw, Math.atan2(facing.x - f.x, facing.z - f.z), dt, 14, 12)
    f.moving = me ? (d.free ? Math.min(1, len) : 0) : Math.min(1, sp / FIGHT.walk)
    f.lean = me ? -this.input.strafe : 0
    f.bob += dt * (3 + f.moving * 9)

    if (me) {
      // the foe is the lock-on target all through (the legs strafe, the head looks, a punch steps in)
      this.lockId = facing ? facing.id : -1
      this.lockHeld = false
      this.stance.on = !!facing
      this.strafeLock = d.sprint || mv.flying ? null : facing
      const down = this.input.attack && live
      if ((down && !this.bendPunchWas) || (d.punch && live)) this.bendPunch = COMBO_TUNING.buffer
      this.bendPunchWas = down
      this.bendPunch = Math.max(0, this.bendPunch - dt)
      // Punch after a second jump: down into the ground
      if (this.bendPunch > 0 && d.free && !stunned && !this.pounding && canPound(mv.grounded, mv.airJumpsUsed > 0, mv.y)) {
        this.bendPunch = 0
        if (run.spend(f.id, BENDING.pound)) {
          stopFlight(mv)
          this.startPound(f)
        } else this.audio.deny()
      }
      this.cutPunch(f, d.guard)
      this.stepPlayerCombo(f, (this.bendPunch > 0 || (down && live)) && !d.guard && d.free && !stunned && this.punchFooting(mv), dt)
      if (f.combo.started >= 0 || f.combo.queued) this.bendPunch = 0
    } else {
      if (d.punch && f.swing < 0 && f.cooldown <= 0 && !stunned) {
        // on in its chain while the last blow is fresh
        const b = this.foeBlow
        b.step = f.swingStep = nextBlow(f.bendEl, b.step, this.matchTime - b.t)
        b.t = this.matchTime
        f.swing = 0
        f.cooldown = blowGap(f.bendEl, b.step)
        f.hits.length = 0
        this.audio.cut(COMBOS[f.bendEl][b.step].kind, this.swingHit(f), this.soundAt(f))
      }
      this.stepSwing(f, dt)
    }
    const drag = Math.exp(-3.2 * dt)
    f.kx *= drag
    f.kz *= drag
  }

  // ---- the same bending in every other mode (bend-open.ts): one player, many foes ----

  /** hook `openBending(false)`: the old kit's buttons instead (the older test scripts drive those) */
  private oldKit = false
  /** seconds of nobody about: a sprint opens up (0..1) */
  private roadClear = 0
  /** the stun of the last tick, to tell a new one; a Dodge began in this tick */
  private stunWas = 0
  private bendDodged = false
  private readonly openList: OpenTarget[] = []
  private readonly openPool: OpenTarget[] = []

  /** The bending of an open field, or null (the menu, Trial 2, the old kit). */
  private get openBend(): BendRunner | null {
    return this.bending?.isOpen ? this.bending : null
  }

  /** The player is up in the Harmony Storm. */
  private get myStorm(): boolean {
    return this.storm.active && this.stormOwner === this.player()
  }

  /** Trial 2: both fighters bend, by the runner's own rules. */
  private get pairBend(): boolean {
    return !!this.bending?.on && !this.bending.isOpen
  }

  private beginOpen(p: Fighter, worn: string | null): void {
    this.roadClear = this.stunWas = 0
    this.bendDodged = false
    if (this.harmonist) p.bendEl = p.faction // (the Harmonist begins in their own city's element)
    const el = p.bendEl
    this.makeBending().beginOpen({ player: p, book: this.motion.book(worn), el, all: this.harmonist }, {
      targets: () => this.openTargets(),
      camYaw: () => this.camYaw,
      locked: () => (this.duelFoe?.alive ? this.duelFoe.id : this.stance.on ? this.lockId : -1),
      solid: (kind, half, x, z) => this.bendStops(kind, half, x, z),
      wide: this.mode.id === 'duel' ? DUEL_ELEMENT.air.reach : 1,
      strike: (id, s) => this.openStrike(id, s),
      frozen: (id, left) => {
        const v = this.fighters.find((f) => f.id === id)
        if (!v?.alive) return
        v.stunT = Math.max(v.stunT, left)
        v.frostT = Math.max(v.frostT, left)
        v.swing = -1
      },
      instead: (id) => this.bendInstead(id),
    })
  }

  /** Everybody and everything the player's moves can strike near them. */
  private openTargets(): readonly OpenTarget[] {
    const out = this.openList
    out.length = 0
    const p = this.player()
    if (!p) return out
    const put = (id: number, x: number, z: number, r: number): OpenTarget => {
      const t = (this.openPool[out.length] ??= { id: 0, x: 0, z: 0, r: 0, y: 0, tall: 1.8, yaw: 0, vx: 0, vz: 0, immune: false, thing: false, cold: false, tough: false })
      Object.assign(t, { id, x, z, r, y: 0, tall: 1.8, yaw: 0, vx: 0, vz: 0, immune: false, thing: false, cold: false, tough: false })
      out.push(t)
      return t
    }
    const near = (x: number, z: number, r = 0): boolean => Math.hypot(x - p.x, z - p.z) - r < OPEN.field
    for (const o of this.fightersNear(p.x, p.z, OPEN.field)) {
      if (o === p || !o.alive || !this.foe(o.faction, p.faction) || !near(o.x, o.z)) continue
      const t = put(o.id, o.x, o.z, o.radius)
      t.y = o.mv.y
      t.tall = 1.85 * (o.figure.root.scale.y || 1)
      t.yaw = o.yaw
      t.vx = o.mv.vx
      t.vz = o.mv.vz
      t.immune = o.guard > 0 || isInvulnerable(o.mv)
      t.cold = !(o === this.stormOwner && this.storm.active)
      const kind = this.balanceKind(o)
      t.tough = kind !== 'soldier' && kind !== 'vanguard' && kind !== 'brute'
    }
    const h = this.horde
    if (h && this.onBandSide(p)) eachNear(h, p.x, p.z, OPEN.field, (i) => {
      if (h.state[i] < H_DEAD && near(h.x[i], h.z[i])) put(HORDE_ID + i, h.x[i], h.z[i], 0.45)
    })
    if (this.siege) for (const q of this.siege.targets()) {
      if (!near(q.x, q.z, q.r)) continue
      const t = put(SIEGE_ID + q.id, q.x, q.z, q.r)
      t.tall = q.tall
      t.thing = q.thing
    }
    if (out.length > OPEN.bodies) {
      out.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
      // (the ones left out go back to the pool with the rest)
      for (let i = 0; i < out.length; i++) this.openPool[i] = out[i]
      out.length = OPEN.bodies
    }
    for (const s of this.structures) {
      if (!s.alive || !this.foe(s.faction, p.faction) || !near(s.x, s.z, s.radius + (s.span ?? 0))) continue
      const at = this.structSpot(s, p.x, p.z)
      const t = put(STRUCT_ID + s.id, at.x, at.z, s.radius)
      t.thing = true
      t.tall = 4
    }
    if (this.mode.systems.cores && !this.arena && !(this.assault && !throneOpen(this.assault))) {
      ORDER.forEach((id, i) => {
        const c = LAYOUTS[id]
        if (!this.foe(id, p.faction) || !this.coreState[id].alive || (this.assault && id !== this.throneOwner) || !near(c.x, c.z, 1.7)) return
        const t = put(CORE_ID + i, c.x, c.z, 1.7)
        t.thing = true
        t.tall = 4
      })
    }
    return out
  }

  /** Whether something the player's moves sent off meets a wall, a house or a trunk there (a gate or a tower is struck, not met). */
  private bendStops(kind: ThingKind, half: number, x: number, z: number): boolean {
    if (Math.abs(x) > FIELD_LIMIT || Math.abs(z) > FIELD_LIMIT) return true
    for (const t of this.openList) if (t.thing && Math.hypot(t.x - x, t.z - z) < t.r + half + 1.2) return false
    for (const c of this.nearCircles(x, z)) if (Math.hypot(c.x - x, c.z - z) < c.r && stopsAt(kind, half, c.r)) return true
    return false
  }

  /** One of the player's moves lands on somebody or something. False: it was caught on a guard, or did not count. */
  private openStrike(id: number, s: BendStrike): boolean {
    const p = this.player()
    if (!p) return false
    if (id >= SIEGE_ID) {
      if (!this.siege) return false
      const dmg = s.damage * p.auraK * damageScale(this.harmonist) * MIGHT.damage.captain * (stage2.edge?.dealt ?? 1)
      if (!this.siege.strike(id - SIEGE_ID, dmg, s.knock, s.fromX, s.fromZ, s.chill > 0 ? 1.2 : s.heavy ? 0.45 : 0)) return false
      this.stats.damage += dmg
      this.fx.hit(s.x, heightAt(s.x, s.z) + 1.1, s.z, ELEMENTS[p.bendEl].accent)
      if (s.heavy) this.feel.hitStop(blowStop(s.damage, true) * 0.6)
      return true
    }
    if (id >= STRUCT_ID && id < CORE_ID) {
      const st = this.structures.find((q) => q.id === id - STRUCT_ID)
      if (!st?.alive) return false
      this.withDamage(p, s.damage / Math.max(1, p.damage), () => this.hurtStructure(st, p))
      return true
    }
    if (id >= CORE_ID) {
      this.withDamage(p, s.damage / Math.max(1, p.damage), () => this.hurtCore(ORDER[id - CORE_ID], p))
      return true
    }
    // (it pushes the way the blow goes, whatever side of its maker they stand on)
    const from = { x: 0, z: 0 }
    const place = (x: number, z: number): boolean => {
      const pull = s.dirX * (x - s.fromX) + s.dirZ * (z - s.fromZ) < 0
      from.x = pull ? s.fromX : x - s.dirX * 2
      from.z = pull ? s.fromZ : z - s.dirZ * 2
      return pull
    }
    this.mightOn++
    try {
      if (id >= HORDE_ID) {
        const u = this.hordeUnits[id - HORDE_ID]
        const h = this.horde
        if (!u || !h) return false
        const i = u.hordeI
        place(h.x[i], h.z[i])
        this.hitHordeUnit(u, p, s.damage * this.mightFor(p, null, true), s.knock, from, s.chill > 0 ? 1.2 : s.heavy ? 0.45 : 0)
        this.fx.hit(s.x, heightAt(s.x, s.z) + 1.1, s.z, ELEMENTS[p.bendEl].accent)
        if (s.heavy) this.feel.hitStop(blowStop(s.damage, true) * 0.6)
        return true
      }
      const v = this.fighters.find((f) => f.id === id)
      if (!v?.alive) return false
      const pull = place(v.x, v.z)
      const strike = resist(v.faction, strikeFor(p.bendEl, s.damage * p.auraK * damageScale(this.harmonist) * (this.mode.id === 'duel' ? DUEL_ELEMENT[p.bendEl].power : 1), false))
      strike.knock = pull ? 0 : s.knock
      if (s.soak) strike.slow = Math.max(strike.slow, FIGHT.soak.time)
      const hp = v.hp
      const ice = this.iceHit
      this.iceHit = s.chill > 0
      this.lastGuard = 'none'
      this.hurtFighter(v, p, strike, from, s.under || s.move === 'water-spout' || s.move === 'ice-prison')
      this.iceHit = ice
      const guard = this.lastGuard as string
      this.commandAllies({ kind: 'unit', id: v.id })
      if (guard === 'blocked' || guard === 'parried' || v.hp === hp) return false
      if (s.heavy) this.feel.hitStop(blowStop(s.damage, true) * (s.feel?.stop ?? 1))
      if (!v.alive) return true
      if (pull) {
        v.kx += s.dirX * s.knock
        v.kz += s.dirZ * s.knock
      }
      if (s.launch > 0) launchUp(v.mv, s.launch * CLASSES[v.cls].knockTaken)
      return true
    } finally {
      this.mightOn--
    }
  }

  /** A move's button that does something else here: out of a stun (Shed Step, the roll out of a break), or a siege tool. */
  private bendInstead(id: BendMoveId): boolean {
    const p = this.player()
    if (!p) return false
    if (stage2.edge?.locked.includes(id)) {
      this.audio.deny()
      const why = `${BEND_MOVES[id].name} is not learned yet: Your Base, Skills`
      if (this.coarse()) this.announce(why, true) // (phones have no hint line)
      else this.hint(why)
      return true
    }
    if (id === 'dodge') {
      if (this.depth && this.tryShed(p)) return true
      if (this.depth && p.stunT > 0 && this.fight.safetyRoll(p.id)) {
        p.stunT = 0
        p.guard = Math.max(p.guard, BALANCE.safetyIframes)
      }
      return false
    }
    return !!this.assault && WALL_MOVES.includes(id) && p.mv.grounded && p.stunT <= 0 && this.siegePower(p)
  }

  /** The player's tick in every mode but Trial 2: Trial 2's moves and pace. `k`: what slows or speeds them now. */
  private openMove(f: Fighter, dt: number, k: number): void {
    const run = this.openBend!
    const mv = f.mv
    if (run.firm && f.downT < 0) f.stunT = 0
    if (f.stunT > Math.max(0.3, this.stunWas + 0.05)) run.shaken()
    this.stunWas = f.stunT
    const duel = this.duelFoe?.alive ? this.duelFoe : null
    // (something else has the body: a Drop, an Ending, an Ultimate, a standoff)
    const taken = !!this.drop || !!this.sOff || this.ult?.by === f || this.ends.some((e) => e.by === f)
    const live = this.phase === 'play' && !taken && (!this.duel || this.duel.phase === 'fight')
    const a = this.input.forward
    const b = this.input.strafe
    const mag = Math.hypot(a, b)
    const stick = this.bendStick
    stick.x = Math.sin(this.camYaw) * a - Math.cos(this.camYaw) * b
    stick.z = Math.cos(this.camYaw) * a + Math.sin(this.camYaw) * b
    stick.sprint = this.input.sprint && mag > 0.2
    stick.jump = this.edge.jump && live
    stick.riding = mv.flying
    this.edge.jump = false
    this.edge.dodge = false
    this.edge.dodgeSide = 0
    this.edge.dash = false
    const d = run.drive(f, stick, live, dt)
    if (f.bendEl !== run.element) {
      // the Harmonist goes on to another element: a combo begun in one does not finish in another
      f.bendEl = run.element
      f.combo = makeCombo()
      this.harmonySince = 0
      this.harmonyUsed = false
    }
    const stunned = f.stunT > 0
    this.bendDodged = d.started === 'dodge'
    if (d.started) {
      cancelCombo(f.combo)
      cancelHeavy(this.heavyOf(f))
      f.swing = -1
      this.bendPunch = 0
      if (Math.random() < 0.3) this.grunt('effort', 0.5, f)
      if (isRide(d.started)) this.callOrder('charge')
      // combat-depth 24: Surge held as a move begins: it is free and hits harder
      if (this.depth && d.started !== 'dodge' && d.started !== 'break-free' && canEmpower(this.surgeBtn, this.surgeOf(f)) && !this.surgeBtn.used) {
        this.useEmpower()
        run.refund()
      }
      if (BEND_MOVES[d.started].cost >= 25) recordEvent({ type: 'art_used', element: this.element })
    }
    stepGuard(f.grd, d.guard, dt, parryExtra(f.bendEl))
    this.rootStep(f, dt)
    cancelCharge(f.strike)
    if (mv.flying && (!live || !d.ride || stunned || this.pounding)) stopFlight(mv)

    // how fast: Trial 2's walk and sprint; with nobody about a sprint opens up
    const near = this.nearestFighterNear(f.faction, f.x, f.z, OPEN.alone)
    const alone = !duel && !near && !(this.horde && nearestHorde(this.horde, f.x, f.z, OPEN.alone) >= 0)
    this.roadClear = stepClear(this.roadClear, alone ? Infinity : 0, d.sprint && mv.grounded, dt)
    const len = Math.hypot(d.x, d.z)
    const punching = comboActive(f.combo)
    const heavy = this.heavies.get(f.id)
    const top = (d.sprint ? openPace(true, this.roadClear) : d.speed) * bodyPace(f.speed) * k
    const slow = (punching ? COMBOS[f.bendEl][f.combo.step].move : 1) * (heavy?.phase === 'charge' ? HEAVY.chargeMove : 1)
    const pace = !d.free || stunned ? 0 : (top * slow) / Math.max(1, len)
    const it = this.moveIntent
    it.wantX = d.x * pace
    it.wantZ = d.z * pace
    // facing somebody: the foe of a duel all through, else whom one is locked on to
    const facing = duel ?? (this.stance.on ? this.lockTarget() : null)
    this.strafeLock = facing && !d.sprint && !mv.flying ? facing : null
    if (this.strafeLock && pace > 0 && len > 0.2) {
      const o = orbitWant(f.x, f.z, this.strafeLock.x, this.strafeLock.z, it.wantX, it.wantZ, this.orbitHold, dt)
      it.wantX = o.x
      it.wantZ = o.z
      this.orbitHold = o.hold
    } else this.orbitHold = -1
    this.slopeSpeed(f, it)
    const sprinting = d.sprint && mv.grounded && !stunned && d.free
    if (sprinting && !this.sprintWas) this.footKick('start', f, 0.8, f.x, f.z, -f.mv.vx, -f.mv.vz)
    this.sprintWas = sprinting
    it.jump = d.jump
    it.jumpHeld = live && this.input.jumpHeld && d.ride && !stunned && !this.pounding
    it.flight = d.ride ? FLIGHT[f.faction] : null
    this.aimFlip(it, a, b, dt)
    it.dodge = it.dodgeHeld = it.slide = it.charge = it.dash = it.dashBack = false
    it.slope = 0
    it.faceX = Math.sin(f.yaw)
    it.faceZ = Math.cos(f.yaw)
    if (!d.free) {
      const grip = Math.exp(-18 * dt)
      mv.vx *= grip
      mv.vz *= grip
    }
    if (d.free && this.stepVault(f, dt)) run.settle(f)
    else {
      if (!d.free) this.vault = null
      this.stepPlayerMove(f, dt)
      this.tellWish(f, it, d.sprint)
      if (d.y >= 0) {
        mv.y = d.y
        mv.vy = 0
        mv.grounded = true
      } else if (mv.grounded && mv.y > 0) {
        if (mv.y > 0.25) mv.grounded = false
        else mv.y = 0
        mv.vy = 0
      }
      const [sx, sz] = this.stepInVel(f, dt)
      const near = this.nearCircles(f.x, f.z)
      this.wallHit(f, near)
      const slid = slideVelocity(f.x, f.z, mv.vx + d.vx + f.kx + sx, mv.vz + d.vz + f.kz + sz, f.radius, near)
      f.x += slid.vx * dt
      f.z += slid.vz * dt
      if (duel) {
        const far = Math.hypot(f.x - DUEL.centre.x, f.z - DUEL.centre.z)
        if (far > DUEL.ring + 2) {
          f.x = DUEL.centre.x + ((f.x - DUEL.centre.x) * (DUEL.ring + 2)) / far
          f.z = DUEL.centre.z + ((f.z - DUEL.centre.z) * (DUEL.ring + 2)) / far
        }
      }
      if (d.free && mag > 0.5 && !stunned && !punching) this.tryVault(f)
      run.settle(f)
    }

    f.castFaceT = Math.max(0, f.castFaceT - dt)
    const sp = Math.hypot(mv.vx, mv.vz)
    if (d.yaw !== null) f.yaw = d.yaw
    else if (this.strafeLock && !stunned) f.yaw = turnToward(f.yaw, Math.atan2(this.strafeLock.x - f.x, this.strafeLock.z - f.z), dt, 14, 12)
    else if (punching || f.castFaceT > 0 || heavyBusy(this.heavyOf(f)) || (d.guard && run.mark < 0)) f.yaw = turnToward(f.yaw, this.camYaw, dt, 16, 14)
    else if (d.guard) {
      // Block turns to whoever is in front
      const t = this.openList.find((q) => q.id === run.mark)
      if (t) f.yaw = turnToward(f.yaw, Math.atan2(t.x - f.x, t.z - f.z), dt, 14, 12)
    } else if (sp > 0.5 && !stunned) f.yaw = turnToward(f.yaw, runYaw(f, it), dt, mv.flying ? 5 : 11, mv.grounded ? 11 : 7)
    f.moving = d.free ? Math.min(1, len) : 0
    f.lean = -b
    f.bob += dt * (3 + f.moving * 9)
    if (this.regenWait > 0) this.regenWait -= dt
    else if (f.hp < f.maxHp) f.hp = Math.min(f.maxHp, f.hp + STAT.regenPerSec * (stage2.edge?.heal ?? 1) * dt)

    // Punch, the Ground Pound after a second jump, and (Combat Depth, Duel) the heavy, Surge and the Challenge
    const down = this.input.attack && live
    if ((down && !this.bendPunchWas) || (d.punch && live)) this.bendPunch = COMBO_TUNING.buffer
    this.bendPunchWas = down
    this.bendPunch = Math.max(0, this.bendPunch - dt)
    if (this.bendPunch > 0 && d.free && !stunned && !this.pounding && canPound(mv.grounded, mv.airJumpsUsed > 0, mv.y)) {
      this.bendPunch = 0
      if (run.spend(f.id, BENDING.pound)) {
        stopFlight(mv)
        this.startPound(f)
      } else this.audio.deny()
    }
    if (this.depth) this.challengeInput(f, mag, dt)
    const can = live && d.free && !d.guard && !stunned && !this.pounding && !mv.flying
    const edge = this.input.heavy && !this.heavyWas
    if (edge) this.heavyPressAt = this.matchTime
    this.heavyWas = this.input.heavy
    this.heavyBuf = edge ? 0.25 : Math.max(0, this.heavyBuf - dt)
    const go = this.heavyBuf > 0 && can
    if (go) this.heavyBuf = 0
    this.stepPlayerHeavy(f, go && this.depth, dt)
    if (this.depth) this.stepPlayerSurge(f, can, dt)
    const hv = this.heavyOf(f)
    if (this.bendPunch > 0 && (hv.kind === 'rising' || hv.kind === 'surge') && hv.phase === 'recover') cancelHeavy(hv)
    const busy = heavyBusy(hv) || this.drop !== null
    // (Punch held down goes on with the chain; the Ground Pound asks for a fresh press)
    this.cutPunch(f, d.guard)
    this.stepPlayerCombo(f, (this.bendPunch > 0 || down) && can && !busy && this.punchFooting(mv), dt)
    if (f.combo.started === 0) this.lightStartT = this.matchTime
    if (f.combo.started >= 0 && this.labOn) this.labLog('light', f, null, { note: String(f.combo.started + 1) })
    if (f.combo.started >= 0 || f.combo.queued) this.bendPunch = 0
    if (duel) {
      this.lockId = duel.id
      this.lockHeld = false
      this.stance.on = true
    } else this.stepLock(f, dt)
    const drag = Math.exp(-3.2 * dt)
    f.kx *= drag
    f.kz *= drag
  }

  /** A blow in Trial 2 (a move's, or a punch): the health, the shove, and everything a hit looks and sounds like. */
  private bendBlow(v: Fighter, by: Fighter, s: BendStrike, e: BlowEffect): void {
    this.tallyHit(by.faction, v.faction)
    this.struckAt.set(by.id, this.matchTime)
    if (!v.alive) return
    const mine = by.role === 'player'
    const iced = this.bending!.iced(v.id) && !e.froze
    if (mine) this.stats.damage += Math.min(s.damage, Math.max(0, v.hp))
    if (mine && !e.guard && s.damage > 0) countHit(this.count, s.damage, s.move === 'punch' && s.heavy)
    else if (!mine && e.stagger) dropCount(this.count)
    v.hp -= s.damage
    this.lastDamage = s.damage
    if (s.el) {
      markHit(v.marks, s.el, s.damage / v.maxHp)
      v.marks.dust = Math.min(v.marks.dust, BEND_DUST) // (a whole duel against one element would paint the armour white)
    }
    if (e.guard) {
      // caught on the element: the wall in front of them flashes, the body rocks back on its feet
      this.guardWalls.struck(v.id, e.guard === 'parry')
      const mineToo = mine || v.role === 'player'
      this.audio.impact(e.guard === 'parry' ? 'parried' : 'blocked', true, s.heavy, mineToo ? undefined : this.soundAt(v))
      if (e.guard === 'parry') {
        v.parries++
        this.fx.parry(v.x + Math.sin(v.yaw) * 0.7, heightAt(v.x, v.z) + 1.3, v.z + Math.cos(v.yaw) * 0.7, ELEMENTS[v.faction].accent)
        if (mineToo) {
          this.feel.hitStop(PARRY_HIT_STOP)
          this.feelParried(v, s.dirX, s.dirZ, false)
        }
        return
      }
      v.guardHits++
    }
    v.hurt = 0.14
    const go = shoved(v.kx, v.kz, s.dirX, s.dirZ, s.knock * e.push)
    v.kx = go.x
    v.kz = go.z
    if (s.launch > 0 && e.push === 1 && !iced) launchUp(v.mv, s.launch)
    if (!iced && e.guard !== 'block') {
      // (a body held in ice does not flinch, nor all at once when it is free)
      v.hitSideV = hitSide(v.yaw, -s.dirX, -s.dirZ)
      v.hitsN++
      v.hitT = 0
    }
    const weight = hitWeight(s.damage, v.maxHp, s.knock)
    v.lastWeight = weight
    if (weight >= HIT_SQUASH.minWeight) this.hitPuff(v, s.dirX, s.dirZ, s.el)
    if (e.guard === 'break') this.audio.guardBreak(v.bendEl, mine || v.role === 'player' ? undefined : this.soundAt(v))
    if (e.stagger && v.hp > 0) {
      v.sinceStagger = 0
      v.staggerLen = e.guard ? BENDING.guard.broken : FIGHT.stagger
      v.staggersN++
      v.stunT = Math.max(v.stunT, v.staggerLen)
    }
    if (e.stagger || e.froze || e.broke) {
      v.swing = -1
      cancelCombo(v.combo)
    }
    if (s.soak) {
      v.soakT = WATER.soak.time
      this.waterHitBurst(v, s.dirX, s.dirZ)
    }
    if (s.chill > 0) v.frostT = WATER.frost.time
    const g = heightAt(v.x, v.z)
    const me = v.role === 'player'
    this.popup(v.x, g + v.mv.y + 1.8, v.z, s.damage, by.faction, me)
    if (!s.el || s.heavy) this.audio.impact('clean', !!v.figure.anim, s.heavy, me || mine ? undefined : this.soundAt(v))
    if (!s.el) this.fx.hit(s.x, g + s.y, s.z, ELEMENTS[by.faction].accent)
    if (me) {
      this.playerHurt(weight, -s.dirX, -s.dirZ)
      this.feelStruck(v, by, s.dirX, s.dirZ, e.guard === 'block', weight, s.move === 'punch' && s.heavy)
    } else {
      this.feelLanded(v, by, s.dirX, s.dirZ, e.guard === 'block', weight, { finisher: s.move === 'punch' && s.heavy, hard: s.heavy, k: s.feel })
      if (v.hp <= 0) this.audio.duck(0.6)
    }
    if (e.guard === 'break') this.guardBroke(v, by, s.dirX, s.dirZ)
    // a hard blow throws them in a low arc, not flat along the grass
    if (!me && !iced && s.launch <= 0 && e.push > 0 && v.mv.grounded) {
      const hop = hopFor(false, e.stagger && v.hp > 0, false)
      if (hop > 0) launchUp(v.mv, hop)
    }
    // the blow bites for a moment, both ways, longer the harder it is
    if (me || mine) this.feel.hitStop(blowStop(s.damage, s.heavy) * (s.feel?.stop ?? 1))
    if (v.hp > 0 && Math.random() < 0.4) this.grunt('pain', Math.min(1, (s.damage / v.maxHp) * 3), v)
    if (v.hp <= 0) this.fell(v, by)
  }

  // ---------------- combat-depth 34: Challenge and standoff (D8, standoff.ts) ----------------

  private standSkill(f: Fighter): StandSkill {
    if (this.rival?.f === f) return 'rival'
    return this.levelOf(f)
  }

  /** the foe a challenge would go to now, or null */
  private challengeFoe(p: Fighter): Fighter | null {
    if (this.sOff || this.ult || this.phase !== 'play') return null
    const id = this.fight.target
    const t = id >= 0 ? this.fighters.find((o) => o.id === id) : undefined
    if (!t || !t.alive || this.fight.isBroken(t.id)) return null
    const quiet = this.matchTime - (this.struckAt.get(t.id) ?? -99)
    return canChallenge(Math.hypot(t.x - p.x, t.z - p.z), quiet, this.isBotCaptain(t)) ? t : null
  }

  /** the chip (phone), or block held 0.6 s standing still (keyboard / controller LT) */
  private challengeInput(p: Fighter, mag: number, dt: number): void {
    const foe = this.challengeFoe(p)
    if (!this.sOffHud) this.sOffHud = new StandoffHud(this.hud)
    this.sOffHud.chipShown(!!foe && !this.sOff)
    const tapped = this.sOffHud.tapped
    this.sOffHud.tapped = false
    if (!foe) {
      this.challengeHold = 0
      return
    }
    this.challengeHold = this.input.block && mag < 0.1 ? this.challengeHold + dt : 0
    if (tapped || this.challengeHold >= STANDOFF.holdStart) {
      this.challengeHold = 0
      this.startStandoff(foe)
    }
  }

  private startStandoff(foe: Fighter, seed = Math.floor(Math.random() * 1e9)): boolean {
    const p = this.player()
    if (!p || !foe.alive || this.sOff) return false
    const yaw = Math.atan2(foe.x - p.x, foe.z - p.z)
    const fx = p.x + Math.sin(yaw) * STANDOFF.distance
    const fz = p.z + Math.cos(yaw) * STANDOFF.distance
    cancelCombo(p.combo)
    cancelCharge(p.strike)
    p.grd.holding = false
    this.sOff = { foe, plan: makePlan(this.standSkill(foe), seed), t: 0, held: false, released: null, result: 'pending', px: p.x, pz: p.z, fx, fz, yaw, feintI: 0, slid: false }
    this.holdBackUntil = this.matchTime + STANDOFF.holdBackAfter
    this.audio.duck(0.9)
    this.sOffHud?.say('Standoff', 'Hold Punch, let go when his foot slides. Move to skip.')
    this.fight.event('standoff', p.id, foe.id)
    if (this.labOn) this.labLog('standoff', p, foe, { note: `slide ${this.sOff.plan.slideAt.toFixed(2)} feints ${this.sOff.plan.feints.length}` })
    return true
  }

  private stepStandoff(dt: number): void {
    const p = this.player()
    const so = this.sOff
    if (!so) {
      this.stepStreak(dt)
      return
    }
    const f = so.foe
    if (!p || !p.alive || !f.alive) {
      this.endStandoff()
      return
    }
    so.t += dt
    // both stand still, facing each other 5 m apart
    p.x = so.px
    p.z = so.pz
    p.kx = p.kz = 0
    p.yaw = so.yaw
    // (walking in to it: nobody jumps there from where they stood)
    f.x = walkIn(f.x, so.fx, dt)
    f.z = walkIn(f.z, so.fz, dt)
    f.kx = f.kz = 0
    f.yaw = so.yaw + Math.PI
    f.swing = -1
    f.cooldown = Math.max(f.cooldown, 0.5)
    f.grd.holding = false
    // feints: a shout and a shoulder twitch (the glint flickers and dies), no foot movement
    while (so.feintI < so.plan.feints.length && so.t >= so.plan.feints[so.feintI]) {
      so.feintI++
      this.addTell(f, 0.4, 'heavy')
      this.tellVis.feint(f.id, this.matchTime)
      f.hitT = 0.15
      this.audio.swing()
    }
    // the real attack: the front foot slides first
    if (!so.slid && so.t >= so.plan.slideAt) {
      so.slid = true
      so.fx -= Math.sin(so.yaw) * 0.35
      so.fz -= Math.cos(so.yaw) * 0.35
      f.cast = 'Kata_Cannon'
      f.castLead = STANDOFF.slide
      this.addTell(f, STANDOFF.slide, 'heavy')
      this.audio.footstep({ surface: 'dirt', pace: 'run', step: 1, armour: 0.6, cloth: 0.5, wet: false })
    }
    const held = this.input.attack
    // smoothness pass (Tim, 12 Dec: Duel "not very good movement"): before Punch is held, pushing the stick,
    // jumping or dodging skips the standoff with no penalty, so it never traps someone who just wants to fight
    if (!held && !so.held && (Math.hypot(this.input.forward, this.input.strafe) > STANDOFF_SKIP || this.edge.jump || this.edge.dodge)) {
      if (this.labOn) this.labLog('standoff-skip', p, f)
      this.endStandoff()
      this.sOffHud?.say('Standoff skipped', '')
      setTimeout(() => this.sOffHud?.say(''), 1000)
      f.cooldown = Math.max(f.cooldown, 0.6)
      return
    }
    if (held) so.held = true
    else if (so.held && so.released === null) so.released = so.t
    const r = judge(so.plan, so.released, so.t)
    if (r !== 'pending') this.resolveStandoff(r)
  }

  private resolveStandoff(r: StandResult): void {
    const so = this.sOff!
    const p = this.player()!
    const f = so.foe
    so.result = r
    this.standoffLog.push({ result: r, at: so.released ?? so.t, plan: so.plan })
    if (this.standoffLog.length > 20) this.standoffLog.shift()
    if (r === 'win') {
      // "Clean Draw": a soldier dies; a captain loses 40% and is Broken; a rival 25%
      const kind = this.balanceKind(f)
      const vk = kind === 'soldier' || kind === 'vanguard' ? 'soldier' : kind === 'rival' ? 'rival' : 'captain'
      const dmg = winDamage(vk, f.hp, f.maxHp)
      f.hp -= dmg
      f.hitsN++
      f.hitT = 0
      this.popup(f.x, heightAt(f.x, f.z) + 1.8, f.z, dmg, p.faction, false)
      this.stats.damage += dmg
      this.feel.hitStop(HIT_STOP.perfectParry)
      this.feel.addTrauma(0.3)
      this.audio.finisher(1.4)
      this.punchBurst(p, COMBO_LAST)
      this.sOffHud?.say('Clean Draw', '')
      if (this.labOn) this.labLog('standoff-win', p, f, { dmg })
      if (f.hp <= 0 || vk === 'soldier') this.fell(f, p)
      else this.fight.balanceAdd({ id: f.id, kind, player: false }, p.id, 99999)
      this.addSurge(p, 'perfectParry')
      this.sOffAfter = { until: this.matchTime + 3, cut: 0, near: -1, inAt: -1, wasHeld: this.input.attack }
    } else {
      // lost: 20% health and a 0.8 s stagger, and the fight starts
      p.hp -= p.maxHp * STANDOFF.loseShare
      p.stunT = Math.max(p.stunT, STANDOFF.loseStagger)
      this.playerHurt(0.8, f.x, f.z)
      this.sOffHud?.say(r === 'feint' ? 'Fooled' : r === 'early' ? 'Too soon' : 'Too late', '')
      if (this.labOn) this.labLog('standoff-lose', f, p, { note: r })
      if (p.hp <= 0) this.fell(p, f)
      f.cooldown = 0
    }
    this.fight.event(`standoff-${r}`, p.id, f.id)
    this.sOff = null
    setTimeout(() => this.sOffHud?.say(''), 1400)
  }

  /** after a win: up to 2 soldiers charge one after another; let go of Punch as each comes within 2.5 m */
  private stepStreak(_dt: number): void {
    const a = this.sOffAfter
    const p = this.player()
    if (!a || !p || this.matchTime > a.until || a.cut >= STANDOFF.streak) {
      this.sOffAfter = null
      return
    }
    let near: Fighter | null = null
    let nd = Infinity
    for (const o of this.fightersNear(p.x, p.z, STANDOFF.streakRange + 1)) {
      const k = this.balanceKind(o)
      if (!o.alive || !this.foe(o.faction, p.faction) || (k !== 'soldier' && k !== 'vanguard')) continue
      const d = Math.hypot(o.x - p.x, o.z - p.z)
      if (d < nd) {
        nd = d
        near = o
      }
    }
    if (near && near.id !== a.near) {
      a.near = near.id
      a.inAt = this.matchTime
    }
    const held = this.input.attack
    if (a.wasHeld && !held && near && streakCut(nd, this.matchTime - a.inAt)) {
      a.cut++
      a.until = this.matchTime + 3
      this.punchBurst(p, COMBO_LAST)
      this.audio.finisher(1)
      if (this.labOn) this.labLog('standoff-streak', p, near, { note: `${a.cut}` })
      this.fell(near, p)
    }
    a.wasHeld = held
  }

  private endStandoff(): void {
    this.sOff = null
    this.sOffHud?.say('')
  }

  // ---------------- combat-depth 31: peril attacks (D10, peril.ts) ----------------

  /** a bot with a peril uses it when its target is in reach and its peril has cooled down */
  private botPeril(f: Fighter): boolean {
    const tgt = this.minds.get(f)?.target
    if (!tgt || !tgt.alive || (this.perilCd.get(f.id) ?? 0) > this.matchTime) return false
    let kind: PerilKind | null = null
    let name = ''
    let cd = PERIL.cooldown.captain
    if (this.rival && this.rival.f === f) {
      // combat-depth 32: the rival's two perils by turns, more often in later phases
      const rp = rivalPeril(this.rival.el, this.rival.perils)
      kind = rp.kind
      name = rp.name
      cd = RIVAL.perilEvery[this.rival.phase - 1]
    } else if (f.legion === 'brute') {
      kind = 'grab'
      name = PERIL_NAME.brute
      cd = PERIL.cooldown.brute
    } else if (f.legion === 'warlord') {
      kind = Math.random() < 0.5 ? 'sweep' : 'grab'
      name = PERIL_NAME[`warlord-${kind}`]
      cd = PERIL.cooldown.warlord
    } else if (this.isBotCaptain(f) && isExpert(this.levelOf(f))) {
      kind = CAPTAIN_PERIL[f.bendEl]
      name = PERIL_NAME[`captain-${f.bendEl}`]
    }
    if (!kind) return false
    const d = Math.hypot(tgt.x - f.x, tgt.z - f.z)
    if (d > PERIL.reach[kind] * 0.85 || (kind === 'thrust' && d < 2.5)) return false
    if (Math.random() > 0.35) {
      this.perilCd.set(f.id, this.matchTime + 1.5) // not every chance: look again in a moment
      return false
    }
    if (!this.startPeril(f, kind, tgt, name)) return false
    if (this.rival?.f === f) this.rival.perils++
    this.perilCd.set(f.id, this.matchTime + cd)
    f.cooldown = PERIL.warn + 0.8
    return true
  }

  private startPeril(f: Fighter, kind: PerilKind, v: Fighter, name: string): boolean {
    if (!f.alive || !v.alive || this.perils.some((e) => e.by === f) || this.ends.some((e) => e.by === f || e.v === f)) return false
    cancelCombo(f.combo)
    f.swing = -1
    const hv = this.heavyOf(f)
    if (heavyBusy(hv)) cancelHeavy(hv)
    const yaw = Math.atan2(v.x - f.x, v.z - f.z)
    f.yaw = yaw
    f.cast = kind === 'sweep' ? 'Kata_Tide' : kind === 'grab' ? 'Kata_Palm' : kind === 'storm' ? 'Kata_Lightning' : 'Kata_Cannon'
    f.castLead = PERIL.warn
    f.castFaceT = Math.max(f.castFaceT, PERIL.warn + 0.2)
    const ring = this.perilVis.take()
    // a bot victim may find the right answer, by its skill
    const answer = v.role === 'player' ? -1 : Math.random() < (PERIL.botAnswer[this.skillName(v)] ?? 0.45) ? 1 : 0
    this.perils.push({ by: f, v, kind, name, t: 0, yaw, x: f.x, z: f.z, done: false, outcome: '', jumps: v.mv.airJumpsUsed, ring, answer })
    this.paceBegan(f, 'heavy')
    this.addTell(f, PERIL.warn, 'unblockable')
    if (v.role === 'player' || f.role === 'player' || this.nearCamera(f.x, f.z)) this.audio.peril(v.role === 'player' ? undefined : this.soundAt(f))
    this.fight.event('peril', f.id, v.id, `${kind} ${name}`)
    if (this.labOn) this.labLog('peril', f, v, { note: `${kind} ${name}` })
    return true
  }

  private stepPerils(dt: number): void {
    for (let i = this.perils.length - 1; i >= 0; i--) {
      const e = this.perils[i]
      e.t += dt
      const f = e.by
      const v = e.v
      if (!e.done) {
        if (!f.alive || f.downT >= 0 || (this.fight.isBroken(f.id) && e.t < PERIL.warn)) {
          this.endPeril(i)
          continue
        }
        f.x = e.x
        f.z = e.z
        f.kx = f.kz = 0
        if (e.t < PERIL.warn - 0.15 && v.alive) e.yaw = Math.atan2(v.x - f.x, v.z - f.z)
        f.yaw = e.yaw
        if (e.ring >= 0) this.perilVis.place(e.ring, f.x, heightAt(f.x, f.z), f.z, Math.min(1, e.t / PERIL.warn))
        // a bot victim's answer, just before it lands
        if (e.answer === 1 && e.t >= PERIL.warn - 0.18) {
          e.answer = 2
          if (perilAnswer(e.kind) === 'jump') launchUp(v.mv, 8)
          else {
            const act = this.botAct(v)
            const dx = v.x - f.x
            const dz = v.z - f.z
            const d = Math.hypot(dx, dz) || 1
            const side = Math.random() < 0.5 ? 1 : -1
            act.dodgeAt = this.matchTime
            act.dodgeX = (-dz / d) * side
            act.dodgeZ = (dx / d) * side
          }
        }
        if (e.t >= PERIL.warn) this.perilBlow(e)
      } else if (e.kind === 'sweep' && e.outcome === 'avoided' && v.alive) {
        // Head Stomp: jump again on top of the attacker within 0.4 s of the sweep
        const since = e.t - PERIL.warn
        if (headStomp(since, Math.hypot(v.x - f.x, v.z - f.z), v.mv.airJumpsUsed > e.jumps)) {
          e.outcome = 'stomped'
          this.fight.balanceAdd({ id: f.id, kind: this.balanceKind(f), player: f.role === 'player' }, v.id, PERIL.stompBalance)
          launchUp(v.mv, PERIL.stompBounce)
          this.feel.hitStop(0.06)
          this.punchBurst(v, 2)
          this.fight.event('head-stomp', v.id, f.id)
          if (this.labOn) this.labLog('head-stomp', v, f, { note: e.name })
        }
      }
      if (e.done && e.t >= PERIL.warn + PERIL.stompWindow + 0.05) this.endPeril(i)
    }
  }

  private endPeril(i: number): void {
    const e = this.perils[i]
    if (e.ring >= 0) this.perilVis.give(e.ring)
    this.perils.splice(i, 1)
  }

  private perilBlow(e: Game['perils'][number]): void {
    e.done = true
    if (e.ring >= 0) {
      this.perilVis.give(e.ring)
      e.ring = -1
    }
    const f = e.by
    const v = e.v
    const g = heightAt(v.x, v.z)
    let dx = v.x - f.x
    let dz = v.z - f.z
    let dist = Math.hypot(dx, dz)
    // the thrust dashes in: the attacker ends 1 m short of where the target stands (or at its reach)
    if (e.kind === 'thrust') {
      const go = Math.max(0, Math.min(PERIL.reach.thrust, dist - PERIL.thrustStop))
      const ux = dx / (dist || 1)
      const uz = dz / (dist || 1)
      f.x += ux * go
      f.z += uz * go
      if (f.bendEl === 'fire') for (let k = 0; k < this.fire.count(10); k++) this.fx.flame(f.x - ux * k * 0.6, heightAt(f.x, f.z) + 1, f.z - uz * k * 0.6, 0, 0.5, 0, 0.35, 10)
      else this.airBurst(f.x, f.z, 'gust', 0.5)
      dx = v.x - f.x
      dz = v.z - f.z
      dist = Math.hypot(dx, dz)
    }
    // the look of the blow
    if (e.kind === 'sweep') {
      if (f.bendEl === 'water') this.water.wave(f.x, f.z, e.yaw, 'sweep', PERIL.reach.sweep)
      else this.earthShake(f.x, f.z, 0.3)
    } else if (e.kind === 'storm') {
      this.fire.ring(v.x, v.z, g, 'ground', 1.4)
      this.airBurst(v.x, v.z, 'slam', 0.6)
    } else if (e.kind === 'grab' && f.bendEl === 'earth') this.sig.spike(v.x, v.z, 0.9)
    const inReach = e.kind === 'storm' ? dist <= PERIL.reach.storm : e.kind === 'thrust' ? dist <= PERIL.thrustStop + 1.4 : dist <= PERIL.reach[e.kind]
    const dodging = isDodging(v.mv)
    const toAtt = { x: -dx / (dist || 1), z: -dz / (dist || 1) }
    const dodgeDot = dodging ? v.mv.dodgeDirX * toAtt.x + v.mv.dodgeDirZ * toAtt.z : NaN
    const out = !v.alive || !inReach ? 'avoided' : perilOutcome(e.kind, { airborne: v.mv.y > 0.35, dodging, dodgeDot, blocking: v.grd.holding })
    e.outcome = out
    const strike = resist(v.faction, strikeFor(f.bendEl, f.damage * PERIL.damage[e.kind], false))
    if (out === 'hit') {
      this.hurtFighter(v, f, strike, null, true)
      if (v.alive) {
        if (e.kind === 'grab') v.stunT = Math.max(v.stunT, PERIL.grabHold)
        if (e.kind === 'sweep' && v.downT < 0) {
          v.downT = 0
          v.stunT = Math.max(v.stunT, downTime())
        }
      }
    } else if (out === 'countered') {
      if (e.kind === 'thrust') this.fight.balanceAdd({ id: f.id, kind: this.balanceKind(f), player: f.role === 'player' }, v.id, PERIL.counterBalance)
      else this.hurtFighter(f, v, { ...strike, damage: strike.damage * REDIRECT.damage }, null, true) // the storm thrown back
    }
    this.fight.event(`peril-${out}`, f.id, v.id, e.kind)
    if (this.labOn) this.labLog(`peril-${out}`, f, v, { note: `${e.kind} ${e.name}` })
  }

  private endUlt(): void {
    const u = this.ult
    if (!u) return
    this.ult = null
    const f = u.by
    f.mv.y = Math.max(0, f.mv.y)
    if (u.phase === 'cine' && !u.hit) this.ultBlow(u)
    if (u.kind === 'lastBreath') lastBreathDone(this.breathOf(f), u.landed, this.matchTime) // combat-depth 27
    this.fight.event('ultimate-end', f.id, -1, u.landed ? 'landed' : 'missed')
    if (this.labOn) this.labLog('ultimate-end', f, null, { note: u.landed ? 'landed' : 'missed' })
  }

  /** the side camera while the player's Ultimate (or one on the player) plays; none with Reduce motion */
  private ultCamera(): void {
    const u = this.ult
    if (!u || u.phase !== 'cine' || this.reduceMotion || this.camPin) return
    const p = this.player()
    if (!p || (u.by !== p && !u.targets.includes(p))) return
    const f = u.by
    const spot = ultCameraSpot(u.yaw, u.t, u.m)
    const mx = (u.x + u.cx) / 2
    const mz = (u.z + u.cz) / 2
    const cx = mx + spot.dx
    const cz = mz + spot.dz
    const k = Math.min(1, u.t / 0.15, (u.m.cine - u.t) / 0.15)
    if (k <= 0) return
    this.camera.position.lerp(this.cineAim.set(cx, Math.max(heightAt(cx, cz) + 0.8, heightAt(mx, mz) + spot.dy), cz), k)
    const fwd = this.cineAim.set(0, 0, -1).applyQuaternion(this.camera.quaternion).multiplyScalar(6).add(this.camera.position)
    fwd.lerp(this.cineLook.set(mx, heightAt(mx, mz) + 1.2 + f.mv.y * 0.5, mz), k)
    this.camera.lookAt(fwd)
  }

  /** combat-depth 24: Surge Strike (D4): one segment; runs on the heavy machinery (heavy.ts kind 'surge'): two hits
   * of armour in the 0.42 s startup, closes in up to 3 m, x2.0, 60 balance, knocks down. Bots use it too. */
  private startSurgeStrike(f: Fighter): boolean {
    const hv = this.heavyOf(f)
    if (heavyBusy(hv) || (f.role === 'player' && this.drop)) return false
    const left = spendSurge(this.surgeOf(f), 1)
    if (left === null) return false
    this.paceBegan(f, 'heavy')
    this.surgeV.set(f.id, left)
    cancelCombo(f.combo)
    f.swing = -1
    this.assisted.delete(f.id)
    startHeavy(hv, f.bendEl, 'surge')
    this.heavyClip(f, hv)
    this.enderStep(f)
    if (f.role !== 'player') {
      this.botHold.set(f.id, 0)
      this.botHeavyFs.add(f)
      this.warnSwing(f, SURGE_STRIKE.startup)
    }
    this.punchBurst(f, 2)
    this.fight.event('surge-strike', f.id, -1)
    if (this.labOn) this.labLog('surge-strike', f, null, { note: heavyMove(f.bendEl, 'surge').name })
    return true
  }

  /** combat-depth 24: after a clean Surge Strike: a foe with a wall or tree right behind it is splatted (a free
   * juggle), a Broken foe or one with its Balance bar 80% full crumples (1.2 s); otherwise it is knocked down. */
  private surgeAfter(by: Fighter, v: Fighter): void {
    const dx = v.x - by.x
    const dz = v.z - by.z
    const d = Math.hypot(dx, dz) || 1
    const ux = dx / d
    const uz = dz / d
    let wall = false
    for (const c of this.nearCircles(v.x, v.z)) {
      const ox = c.x - v.x
      const oz = c.z - v.z
      const along = ox * ux + oz * uz
      if (along <= 0) continue
      if (Math.abs(ox * uz - oz * ux) < c.r + 0.3 && along - c.r < SURGE_STRIKE.wallRange) {
        wall = true
        break
      }
    }
    if (wall) {
      this.knockCut = v
      v.sinceDown = 0 // no knockdown: the splat is a free juggle
      launchUp(v.mv, Math.sqrt(2 * 26 * SURGE_STRIKE.wallPop))
      juggleLaunch(this.juggleOf(v))
      v.stunT = Math.max(v.stunT, 0.8)
      if (by.role === 'player') {
        this.risingAt = this.matchTime
        this.risingOn = v.id
      }
      this.earthShake(v.x, v.z, 0.4)
      this.fight.event('wall-splat', by.id, v.id)
      if (this.labOn) this.labLog('wall-splat', by, v)
    } else if (this.fight.isBroken(v.id) || this.fight.balanceShare(v.id) >= SURGE_STRIKE.crumpleShare) {
      this.knockCut = v
      v.sinceDown = 0
      v.stunT = Math.max(v.stunT, SURGE_STRIKE.crumpleTime)
      v.swing = -1
      this.fight.event('crumple', by.id, v.id)
      if (this.labOn) this.labLog('crumple', by, v)
    }
  }

  /** combat-depth 24: each element's Surge Strike look (element visuals already in the game) */
  private surgeLook(f: Fighter): void {
    const x = f.x + Math.sin(f.yaw) * 1.4
    const z = f.z + Math.cos(f.yaw) * 1.4
    const g = heightAt(x, z)
    if (f.bendEl === 'earth') {
      this.sig.spike(x, z, 0.9)
      this.earthShake(x, z, 0.5)
    } else if (f.bendEl === 'fire') this.fire.ring(x, z, g, 'spin', 2.2)
    else if (f.bendEl === 'air') this.airBurst(x, z, 'gust', 1)
    else this.water.wave(f.x, f.z, f.yaw, 'sweep', 2.5)
  }

  /** combat-depth 24: an element move started while the Surge button is held: Empowered (free, x1.4) */
  private empowered(f: Fighter): boolean {
    const t = this.empowerUntil.get(f.id)
    return t !== undefined && t > this.matchTime
  }

  private useEmpower(): void {
    const p = this.player()
    if (!p) return
    const left = spendSurge(this.surgeOf(p), 1)
    if (left === null) return
    this.surgeV.set(p.id, left)
    this.surgeBtn.used = true
    this.empowerUntil.set(p.id, this.matchTime + 3)
    this.punchBurst(p, 2)
    this.fight.event('empower', p.id, -1)
    if (this.labOn) this.labLog('empower', p, null)
  }

  private onParry(victim: Fighter, attacker: Fighter | null, melee: boolean, perfect = false): void {
    const mine = victim.role === 'player' || attacker?.role === 'player'
    this.audio.impact('parried', true, false, mine ? undefined : this.soundAt(victim))
    if (mine) this.audio.duck(0.7)
    victim.parries++
    this.addSurge(victim, perfect ? 'perfectParry' : 'parry') // combat-depth 23
    // where the blades meet: in front of the defender at chest height; a bright burst of sparks and a flash
    const color = ELEMENTS[victim.faction].accent
    this.fx.parry(victim.x + Math.sin(victim.yaw) * 0.7, heightAt(victim.x, victim.z) + 1.3, victim.z + Math.cos(victim.yaw) * 0.7, color)
    if (victim.role === 'player') {
      this.feel.hitStop(perfect ? HIT_STOP.perfectParry : PARRY_HIT_STOP) // combat-depth 6 / 16
      this.feel.addTrauma(0.28)
    }
    if (mine) this.feelParried(victim, -Math.sin(victim.yaw), -Math.cos(victim.yaw), perfect)
    // combat-depth 6: a perfect parry (D2): slow motion and a chime when the player is in it, a flash on the
    // defender's fists, a riposte window, and the element's flavour
    if (perfect) {
      if (mine) {
        this.slowFight(REWARD.perfect.slowScale, REWARD.perfect.slowTime)
        this.audio.chime()
      }
      if (this.fistTip(victim)) this.fx.parry(this.fistR.x, this.fistR.y, this.fistR.z, 0xffffff)
      this.fight.grantBonus(victim.id, 'riposte', REWARD.perfect.riposteTime, REWARD.perfect.riposteDmg, REWARD.perfect.riposteBal, true)
      if (victim.bendEl === 'earth') this.fight.giveArmour(victim.id, REWARD.earthArmour)
      if (victim.bendEl === 'fire' && attacker && attacker.alive && melee) {
        attacker.burnT = Math.max(attacker.burnT, REWARD.fireScorch)
        attacker.burnDps = Math.max(attacker.burnDps, REWARD.fireScorchDps)
      }
      this.fight.event('perfect-parry', victim.id, attacker?.id ?? -1)
    }
    // Riposte: the defender's next swing comes sooner (for the player, the combo is ready at once).
    victim.cooldown *= 1 - GUARD.parryRiposte
    victim.combo.recoverT = 0
    // combat-depth 5: Balance (D1): the parried attacker +30, the defender +4 (perfect parries: Step 6)
    this.fight.balanceParry(this.balUnit(victim), attacker && melee && attacker.alive ? this.balUnit(attacker) : null, perfect, false)
    if (!attacker || !melee || !attacker.alive) return
    attacker.stunT = Math.max(attacker.stunT, perfect ? GUARD.perfectStagger : GUARD.parryStagger)
    attacker.swing = -1
    cancelCombo(attacker.combo)
    attacker.cooldown = Math.max(attacker.cooldown, GUARD.parryStagger)
    dropGuard(attacker.grd)
    const dx = attacker.x - victim.x
    const dz = attacker.z - victim.z
    const d = Math.hypot(dx, dz) || 1
    attacker.kx += (dx / d) * 5
    attacker.kz += (dz / d) * 5
  }

  /** The Harmonist: the player who chose to bend all four, or Kanade among the Last Stand heroes. */
  private isHarmonist(f: Fighter): boolean {
    return f.role === 'player' ? this.harmonist : f.hero === 'harmonist'
  }

  private harmonistFighter(): Fighter | null {
    for (const f of this.fighters) if (this.isHarmonist(f)) return f
    return null
  }

  private gainStorm(event: StormEvent, who: Fighter | null = this.player() ?? null): void {
    // no gains while he is in the storm
    if (!who || (this.storm.active && this.stormOwner === who)) return
    if (who.role !== 'player') {
      who.stormM = stormGain(who.stormM, event)
      return
    }
    if (!this.harmonist) return
    const was = this.stormMeter
    this.stormMeter = stormGain(this.stormMeter, event)
    if (was < 1 && this.stormMeter >= 1) {
      this.hint('Harmony Storm is ready: press G (or the Storm button).')
      this.hintT = 2.5
      this.audio.elementCues(ELEMENT_SFX.air.neutral.cast, 0.8)
    }
  }

  private fell(victim: Fighter, attacker: Fighter | null): void {
    if (!victim.alive) return
    // combat-depth 32: a rival with a life pip left loses the pip instead (health back to full, a pose, a line)
    const rv = this.rival
    if (rv && rv.f === victim) {
      if (rv.pips > 1) {
        rv.pips--
        victim.hp = victim.maxHp
        victim.stunT = Math.max(victim.stunT, RIVAL.pose)
        this.fight.endBreakOf(victim.id)
        this.addSurge(victim, 'captainKill')
        this.announce(`${RIVALS[rv.el].name} rises again!`)
        this.fight.event('rival-pip', victim.id, attacker?.id ?? -1)
        if (this.labOn) this.labLog('rival-pip', attacker, victim, { note: `${rv.pips} left` })
        return
      }
      this.rivalBeaten = rv.el
      this.rival = null
      this.announce(rivalLine(rv.el, 'beaten'))
      this.music.stinger('wave')
      if (attacker && !this.foe(attacker.faction, this.element)) recordRival(rv.el)
      if (this.labOn) this.labLog('rival-beaten', attacker, victim, { note: rivalFullName(rv.el) })
    }
    if (attacker && attacker !== victim) this.addSurge(attacker, this.balanceKind(victim) === 'soldier' || this.balanceKind(victim) === 'vanguard' ? 'soldierKill' : 'captainKill') // combat-depth 23
    if (attacker && !this.foe(attacker.faction, this.element)) this.noteBlow(victim.x, heightAt(victim.x, victim.z) + 1, victim.z)
    victim.hp = 0
    victim.alive = false
    victim.deadT = 0.001
    victim.figure.barGroup.visible = false
    this.fallVoices(victim, attacker)
    this.posts?.onDeath(this.view.teams[victim.faction])
    // Fortress Siege: every fall of the war band costs a ticket
    if (this.assault && !this.foe(victim.faction, this.element)) {
      assaultDeath(this.assault)
      this.view.tickets[this.view.teams[this.element]] = this.assault.tickets
      if (victim.role !== 'player') this.bandLost++
    }
    if (attacker?.role === 'player') {
      this.stats.kills += 1
      recordEvent({ type: 'kill', element: this.element })
      // Harmony Storm (9.6): the Harmonist's kills fill the Storm meter (not while in the storm)
      if (this.harmonist && !this.storm.active) this.gainStorm('kill')
    } else if (attacker?.hero === 'harmonist') this.gainStorm('kill', attacker)
    // an assist (9.7): someone else finished a foe the Harmonist hurt in the last few seconds
    if (victim.harmT >= 0 && isAssist(victim.harmT, this.matchTime) && (!attacker || !this.isHarmonist(attacker))) {
      const h = this.harmonistFighter()
      if (h?.alive && this.foe(victim.faction, h.faction)) this.gainStorm('assist', h)
    }
    if (
      !this.pairBend && // (Trial 2: two fighters need no list of who fell)
      (victim.role === 'player' ||
        attacker?.role === 'player' ||
        victim.faction === this.element ||
        attacker?.faction === this.element)
    ) {
      const who = (f: Fighter) => (f.role === 'player' ? 'You' : `${ELEMENTS[f.faction].name} soldier`)
      this.combat.kill(
        attacker ? { name: who(attacker), faction: attacker.faction } : null,
        { name: who(victim), faction: victim.faction },
        { byPlayer: attacker?.role === 'player', playerDied: victim.role === 'player' },
      )
    }
    if (victim.role === 'player') {
      this.stats.deaths += 1
      this.hint(
        this.stand
          ? 'You are down. A teammate can bring you back, or hold on until the wave is beaten.'
          : this.assault
          ? 'You fell. It cost a ticket; pick where you come back.'
          : this.siege
          ? 'You fell. Your squads fight on; you are back in a moment.'
          : this.duel // combat-depth 38
          ? 'K.O.'
          : 'You fell. The core calls you back.',
      )
      this.hintT = 3
    }
  }

  private hurtStructure(s: Structure, attacker: Fighter): void {
    if (s.kind === 'breach') {
      this.tallyHit(attacker.faction, s.faction)
      const dmg = siegeDamage({ wood: !!s.wood }, attacker.bendEl, strikeFor(attacker.faction, attacker.damage, true).damage)
      this.popup(s.x, heightAt(s.x, s.z) + 2.4, s.z, dmg, attacker.faction)
      this.audio.hit(attacker.role === 'player' ? undefined : { x: s.x, z: s.z, y: heightAt(s.x, s.z) + 2 })
      this.damageBreach(s, dmg, attacker)
      return
    }
    this.tallyHit(attacker.faction, s.faction)
    const strike = strikeFor(attacker.faction, attacker.damage, true)
    s.hp -= strike.damage
    s.flash = 0.15
    this.popup(s.x, heightAt(s.x, s.z) + 1.6, s.z, strike.damage, attacker.faction)
    this.audio.hit(attacker.role === 'player' ? undefined : { x: s.x, z: s.z, y: heightAt(s.x, s.z) + 1.2 })
    if (s.hp <= 0) {
      s.hp = 0
      s.alive = false
      s.mesh.visible = false
      if (s.kind === 'gate') {
        // the door bursts: a shower of splinters and stone, a heavy shake for anyone near (MASTER_PLAN 8.2)
        this.fx.coreShatter(s.x, s.z, ELEMENTS[s.faction].accent)
        this.audio.shatter({ x: s.x, z: s.z, y: heightAt(s.x, s.z) + 3 })
        if (s.faction === this.element) this.hint('Our gate is down! Hold the avenue.')
        else if (attacker.role === 'player' || attacker.faction === this.element) this.hint(`The ${ELEMENTS[s.faction].bastion} gate is down. Storm the city!`)
        this.hintT = 3
      }
      const pl = this.player()
      if (attacker.role === 'player' || s.faction === this.element || (pl && Math.hypot(s.x - pl.x, s.z - pl.z) < 22)) {
        this.feel.onStructureDestroyed()
      }
    }
  }

  /** A fortress part takes damage (10.9): its look's stage and sound, and once broken the way through opens. */
  private damageBreach(s: Structure, dmg: number, by: Fighter | null): void {
    if (!s.alive || !s.breakId) return
    s.hp = Math.max(0, s.hp - dmg)
    s.flash = 0.15
    const id = s.breakId
    const stage = this.world.fortress?.setBreak(id, breakShare(s.hp, s.maxHp)) ?? -1
    const at = { x: s.x, z: s.z, y: heightAt(s.x, s.z) + 3 }
    if (stage > (s.stage ?? 0)) {
      s.stage = stage
      const cue = breakCue(id, stage)
      if (cue) this.audio.siege(cue, s.wood ? 1 : 1.4, at)
      if (by && by.alive) this.shout('gateBreaking', by, true)
    }
    if (s.hp > 0) return
    s.alive = false
    if (by && by.alive) this.shout('gateOpen', by, true)
    this.battleEvent(this.foe(s.faction, this.element) ? 'cheer' : 'groan', s.x, s.z)
    this.siegeOpen.add(id)
    this.fx.coreShatter(s.x, s.z, ELEMENTS[s.faction].accent)
    this.announce(id === 'inner-gate' ? 'The inner gate is down! On to the Throne!' : id === 'gate' ? 'The gate is broken! Into the bailey!' : 'The wall is breached! Through the gap!')
    const pl = this.player()
    if (by?.role === 'player' || (pl && Math.hypot(s.x - pl.x, s.z - pl.z) < 30)) this.feel.onStructureDestroyed()
  }

  /** The way-finding grid over the colliders now (10.9; rebuilt when they change), or null off a fortress. */
  private siegeGridNow(): SiegeGrid | null {
    if (!this.assault) return null
    this.fillCircles()
    if (!this.siegeG || this.siegeGKey !== this.circlesKey) {
      this.siegeG = siegeGrid(this.circles, WORLD_HALF)
      this.siegeGKey = this.circlesKey
      this.siegeFields.clear()
    }
    return this.siegeG
  }

  /** The flow field to a goal (shared by goals in the same few metres); null if none is kept and this tick's builds are spent. */
  private siegeField(x: number, z: number): Int16Array | null {
    const g = this.siegeGridNow()
    if (!g) return null
    const b = SIEGE.goalBucket
    const key = Math.round(x / b + 500) * 1000 + Math.round(z / b + 500)
    const kept = this.siegeFields.get(key)
    if (kept) {
      this.siegeFields.delete(key)
      this.siegeFields.set(key, kept)
      return kept
    }
    if (this.siegeBuilt >= SIEGE.fieldsPerFrame) return null
    this.siegeBuilt++
    const field = flowField(g, x, z)
    this.siegeFields.set(key, field)
    if (this.siegeFields.size > SIEGE.fields) this.siegeFields.delete(this.siegeFields.keys().next().value as number)
    return field
  }

  /** Where a bot walks next towards dest on a fortress: straight while nothing is in the way, else round by the open way. */
  private siegeWay(f: Fighter, dest: { x: number; z: number }): { x: number; z: number } {
    const g = this.siegeGridNow()
    if (!g || lineClear(g, f.x, f.z, dest.x, dest.z)) return dest
    const field = this.siegeField(dest.x, dest.z)
    return (field && stepAlong(g, field, f.x, f.z)) || dest
  }

  /** A war band bot whose goal is shut off (10.9): the nearest gate or weak section it can reach, to break; else null. */
  /**
   * A goal behind a shut gate or an unbroken wall (10.9): the nearest way in the bot can get to, a part to break
   * (struck from its approach spot) or a ready siege tool whose landing leads on to the goal (walk to its foot; it
   * is set as the tool to board). Null when the goal is in a straight clear line or its field reaches the bot.
   */
  private wayIn(f: Fighter, x: number, z: number): Focus | null {
    this.boardWant.delete(f)
    const g = this.siegeGridNow()
    if (!g || lineClear(g, f.x, f.z, x, z)) return null
    const field = this.siegeField(x, z)
    if (!field || stepAlong(g, field, f.x, f.z, 0)) return null
    let best: Focus | null = null
    let tool: SiegeTool | null = null
    let bestD = Infinity
    for (const s of this.structures) {
      if (s.kind !== 'breach' || !s.alive) continue
      const d = Math.hypot(s.aimX - f.x, s.aimZ - f.z)
      if (d >= bestD) continue
      const to = this.siegeField(s.aimX, s.aimZ)
      if (!to || !stepAlong(g, to, f.x, f.z, 0)) continue
      best = { kind: 'struct', id: s.id }
      tool = null
      bestD = d
    }
    for (const t of this.tools) {
      // a tool still rising counts (walk up to it); one about to go does not
      if (this.matchTime > t.until - 3) continue
      const foot = t.c.pts[0]
      const land = t.c.pts[t.c.pts.length - 1]
      // a tool is worth a detour over a long walk to a gate still standing
      const d = Math.hypot(foot.x - f.x, foot.z - f.z) - 12
      if (d >= bestD || !stepAlong(g, field, land.x, land.z, 0)) continue
      const to = this.siegeField(foot.x, foot.z)
      if (!to || !stepAlong(g, to, f.x, f.z, 0)) continue
      best = { kind: 'point', x: foot.x, z: foot.z }
      tool = t
      bestD = d
    }
    if (tool) this.boardWant.set(f, tool)
    return best
  }

  /** Make a siege tool of `kind` for someone at (x, z) (10.9), if one may go there and fewer than its cap stand. */
  private makeTool(kind: ToolKind, x: number, z: number, by: Fighter | null): SiegeTool | null {
    if (!this.assault || !this.siegeVis) return null
    if (this.tools.filter((t) => t.c.kind === kind).length >= TOOLS[kind].max) return null
    const g = this.siegeGridNow()
    const c = crossingAt(this.fort, kind, x, z, (px, pz) => !g || g.blocked[cellOf(g, px, pz)] === 0)
    if (!c) return null
    // the wall's own ground under its top; ground points on the ground where they are
    const base = heightAt(c.top.x, c.top.z)
    const ys = c.pts.map((p) => (p.ground ? heightAt(p.x, p.z) : base + p.y))
    const tt = toolTimes(kind)
    const t: SiegeTool = { id: `${kind}-${++this.toolN}`, c, ys, born: this.matchTime, ready: tt.ready, until: this.matchTime + tt.ready + tt.life, by }
    const foot = c.pts[0]
    const v = this.siegeVis
    if (kind === 'ladder') v.ladder(t.id, foot, { x: c.pts[1].x, y: ys[1], z: c.pts[1].z })
    else if (kind === 'ramp') v.ramp(t.id, foot, { x: c.pts[1].x, y: ys[1], z: c.pts[1].z })
    else if (kind === 'bridge') v.bridge(t.id, { x: foot.x, y: ys[0], z: foot.z }, { x: c.pts[1].x, y: ys[1], z: c.pts[1].z })
    else v.updraft(t.id, foot.x, foot.z)
    this.tools.push(t)
    const at = { x: foot.x, z: foot.z, y: ys[0] + 1 }
    if (kind === 'ramp') this.audio.siege('grind', 1.2, at)
    else if (kind === 'bridge') this.audio.siege('iceForm', 1, at)
    else if (kind === 'updraft') this.audio.siege('draft', 1, at)
    else this.audio.siege('creak', 0.8, at)
    return t
  }

  /** The player's element power by a wall or the moat (10.9): Earth raises a ramp, Air an updraft, Water an ice bridge. */
  private siegePower(p: Fighter): boolean {
    if (!this.assault) return false
    const el = p.bendEl
    const kind: ToolKind | null = el === 'earth' ? 'ramp' : el === 'air' ? 'updraft' : el === 'water' ? 'bridge' : null
    if (!kind) return false
    const t = this.makeTool(kind, p.x, p.z, p)
    if (!t) return false
    p.cast = kitClip(el === 'earth' ? 'wall' : 'utility', el) ?? p.cast
    p.castFaceT = 0.45
    p.castLead = 0.05
    if (kind === 'updraft') {
      // up it goes, with the war band within reach
      this.board(p, t)
      for (const b of this.band) for (const m of b.members) if (m.alive && m !== p && !this.climbs.has(m) && Math.hypot(m.x - p.x, m.z - p.z) < TOOLS.updraft.carry) this.board(m, t)
    }
    this.hint(kind === 'ramp' ? 'An earth ramp rises to the wall top.' : kind === 'bridge' ? 'Ice bridges the moat.' : 'The updraft throws you over the wall!')
    this.hintT = 2
    return true
  }

  private board(f: Fighter, t: SiegeTool): void {
    this.climbs.set(f, { tool: t, t: 0 })
    if (f.role === 'player') this.openBend?.reset(false)
    this.boardWant.delete(f)
    f.kx = 0
    f.kz = 0
    if (f.mv.flying) stopFlight(f.mv)
  }

  /**
   * A fighter on a siege tool's way (10.9): placed along it, true while it is. Off one, the player boards a ready
   * tool by walking into its foot towards the wall; a war band bot boards the one it was making for.
   */
  private stepClimb(f: Fighter, dt: number): boolean {
    const on = this.climbs.get(f)
    if (!on) {
      if (!this.tools.length) return false
      const want = f.role === 'player' ? null : this.boardWant.get(f)
      for (const t of this.tools) {
        if (f.role !== 'player' && t !== want) continue
        if (this.matchTime < t.born + t.ready || this.matchTime > t.until) continue
        const foot = t.c.pts[0]
        const d = Math.hypot(foot.x - f.x, foot.z - f.z)
        if (f.role === 'player') {
          if (d > TOOLS.board) continue
          // pushing towards the wall (or across the moat)
          const fx = Math.sin(this.camYaw)
          const fz = Math.cos(this.camYaw)
          const wx = fx * this.input.forward - Math.cos(this.camYaw) * this.input.strafe
          const wz = fz * this.input.forward + Math.sin(this.camYaw) * this.input.strafe
          if (-(wx * t.c.nx + wz * t.c.nz) < 0.4) continue
        } else if (d > Math.max(TOOLS.board, f.reach + 0.9)) continue
        const ahead: number[] = []
        for (const o of this.climbs.values()) if (o.tool === t) ahead.push(o.t)
        if (t.c.kind !== 'updraft' && !canBoard(t.c, ahead)) continue
        this.board(f, t)
        return this.stepClimb(f, dt)
      }
      return false
    }
    on.t += dt
    const t = on.tool
    const p = crossingPos(t.c, on.t)
    const y = t.ys[p.leg] + (t.ys[p.leg + 1] - t.ys[p.leg]) * p.share
    f.x = p.x
    f.z = p.z
    const g = heightAt(f.x, f.z)
    f.mv.vx = 0
    f.mv.vz = 0
    f.mv.vy = 0
    f.kx = 0
    f.kz = 0
    f.yaw = Math.atan2(-t.c.nx, -t.c.nz)
    f.moving = t.c.kind === 'ladder' && p.leg === 0 ? 0.5 : 1
    f.bob += dt * 8
    if (p.done) {
      this.climbs.delete(f)
      f.mv.y = 0
      f.mv.grounded = true
      if (t.c.kind !== 'bridge') {
        this.fx.land(f.x, f.z, 0.8, false)
        if (f.role === 'player') this.feel.addTrauma(0.2)
        this.footstep(f, 'land')
      }
      return false
    }
    f.mv.y = Math.max(0, y - g)
    f.mv.grounded = f.mv.y < 0.05
    return true
  }

  /** Siege tools and the ram each tick (10.9): their looks, their end, the war band making tools at a part it is breaking. */
  private stepSiegeTools(dt: number): void {
    const v = this.siegeVis
    if (!v) return
    const now = this.matchTime
    for (const [f] of this.climbs) if (!f.alive) this.climbs.delete(f)
    for (let i = this.tools.length - 1; i >= 0; i--) {
      const t = this.tools[i]
      const age = now - t.born
      const k = t.ready > 0 ? Math.min(1, age / t.ready) : 1
      const fade = Math.min(1, Math.max(0, (t.until - now) / 1.5))
      if (t.c.kind === 'ladder') v.raise(t.id, k)
      else if (t.c.kind === 'ramp') v.rampRise(t.id, Math.min(k, fade))
      else if (t.c.kind === 'bridge') v.bridgeGrow(t.id, Math.min(k, fade))
      else v.draftLevel(t.id, Math.min(1, age / 0.3, fade))
      let riders = false
      for (const o of this.climbs.values()) if (o.tool === t) riders = true
      if (now >= t.until && !riders) {
        v.drop(t.id)
        this.tools.splice(i, 1)
      }
    }
    v.update(now)
    this.stepRamTick(dt)
    // once a second: war band soldiers breaking a part make a tool by it (a ladder; Earth a ramp, Air an updraft)
    this.toolThinkT -= dt
    if (this.toolThinkT > 0) return
    this.toolThinkT = 1
    for (const s of this.structures) {
      if (s.kind !== 'breach' || !s.alive || !s.breakId) continue
      if (now < (this.toolNext.get(s.breakId) ?? 0)) continue
      let maker: Fighter | null = null
      let n = 0
      for (const b of this.band) {
        for (const m of b.members) {
          if (!m.alive || this.climbs.has(m) || Math.hypot(m.x - s.aimX, m.z - s.aimZ) > 10) continue
          n++
          if (!maker || (maker.bendEl !== 'earth' && m.bendEl === 'earth')) maker = m
        }
      }
      if (n < 2 || !maker) continue
      if (this.tools.some((t) => t.c.kind !== 'bridge' && t.c.kind !== 'updraft' && Math.hypot(t.c.top.x - s.x, t.c.top.z - s.z) < 30)) continue
      const ox = s.aimX - s.x
      const oz = s.aimZ - s.z
      const ol = Math.hypot(ox, oz) || 1
      const ux = -oz / ol
      const uz = ox / ol
      const kinds: ToolKind[] = maker.bendEl === 'earth' ? ['ramp', 'ladder'] : maker.bendEl === 'air' ? ['updraft', 'ladder'] : ['ladder']
      let made: SiegeTool | null = null
      for (const kind of kinds) {
        for (const off of kind === 'updraft' ? [0] : [0, 12, -12, 20, -20]) {
          made = this.makeTool(kind, s.aimX + ux * off, s.aimZ + uz * off, maker)
          if (made) break
        }
        if (made) break
      }
      this.toolNext.set(s.breakId, now + (made ? 20 : 6))
      if (made?.c.kind === 'updraft') {
        for (const b of this.band) for (const m of b.members) if (m.alive && !this.climbs.has(m) && Math.hypot(m.x - made.c.pts[0].x, m.z - made.c.pts[0].z) < TOOLS.updraft.carry + 2) this.board(m, made)
      }
    }
  }

  /** The ram (10.9): rolled from the war band's spawn to the gate being fought for by 3+ of its crew, then struck every 2 s. */
  private stepRamTick(dt: number): void {
    const st = this.assault
    const v = this.siegeVis
    if (!st || !v) return
    if (!this.ram) {
      const b = this.structures.find((s) => s.kind === 'breach' && s.alive && s.wood && this.fort.some((f) => f.k === 'wall' && f.line === st.line && f.sections.some((q) => q.id === s.breakId)))
      if (!b) return
      const sp = bandSpawn(st, this.fort)
      const d = Math.hypot(b.aimX - sp.x, b.aimZ - sp.z) || 1
      const x = sp.x + ((b.aimX - sp.x) / d) * 8
      const z = sp.z + ((b.aimZ - sp.z) / d) * 8
      const id = `ram-${b.breakId}`
      this.ram = { st: newRam(x, z, Math.atan2(b.aimX - x, b.aimZ - z)), b, id, crew: [], crewT: 0, pushers: 0 }
      v.ram(id)
    }
    const r = this.ram
    if (!r.b.alive) {
      v.drop(r.id)
      this.ram = null
      return
    }
    // the crew: the four of the war band nearest it
    r.crewT -= dt
    if (r.crewT <= 0) {
      r.crewT = 3
      const near: { f: Fighter; d: number }[] = []
      for (const b of this.band) for (const m of b.members) if (m.alive && !this.climbs.has(m)) near.push({ f: m, d: Math.hypot(m.x - r.st.x, m.z - r.st.z) })
      near.sort((a, b) => a.d - b.d)
      r.crew = near.slice(0, 4).map((n) => n.f)
    }
    let pushers = 0
    const pl = this.player()
    for (const b of this.band) for (const m of b.members) if (m.alive && Math.hypot(m.x - r.st.x, m.z - r.st.z) < RAM.reach + SIEGE_LOOK.ram.len / 2) pushers++
    if (pl?.alive && Math.hypot(pl.x - r.st.x, pl.z - r.st.z) < RAM.reach + SIEGE_LOOK.ram.len / 2) pushers++
    r.pushers = pushers
    const g = this.siegeGridNow()
    let to = { x: r.b.aimX, z: r.b.aimZ }
    if (g && !lineClear(g, r.st.x, r.st.z, to.x, to.z)) {
      const fl = this.siegeField(to.x, to.z)
      to = (fl && stepAlong(g, fl, r.st.x, r.st.z)) || to
    }
    const dmg = stepRam(r.st, pushers, dt, to, r.b.aimX, r.b.aimZ)
    if (dmg > 0) {
      this.audio.siege('ramBoom', 1.3, { x: r.b.x, z: r.b.z, y: heightAt(r.b.x, r.b.z) + 2 })
      if (pl && Math.hypot(pl.x - r.st.x, pl.z - r.st.z) < 25) this.feel.addTrauma(0.25)
      this.damageBreach(r.b, dmg, null)
    }
    const swing = r.st.cool < 0.6 && r.st.swing <= 0 ? -(1 - r.st.cool / 0.6) : r.st.swing
    v.ramAt(r.id, r.st.x, r.st.z, r.st.yaw, swing)
  }

  private hurtCore(id: ElementId, attacker: Fighter): void {
    const core = this.coreState[id]
    if (!core.alive || !this.mode.systems.cores) return
    // in the arena the only core in play is the Heartstone (the camps' cores wait hidden outside)
    if (this.arena && id !== this.element) return
    // Fortress Siege: only the Hollow Throne, and only once the war band has reached the Inner Ward
    if (this.assault && (id !== this.throneOwner || !throneOpen(this.assault))) {
      if (attacker.role === 'player' && id === this.throneOwner) {
        this.hint('The Throne is warded until the Inner Ward is reached.')
        this.hintT = 2
      }
      return
    }
    this.tallyHit(attacker.faction, id)
    const amount = coreDamageTaken(id, strikeFor(attacker.faction, attacker.damage, true).damage)
    core.hp -= amount
    this.popup(LAYOUTS[id].x, heightAt(LAYOUTS[id].x, LAYOUTS[id].z) + 2.6, LAYOUTS[id].z, amount, attacker.faction)
    this.audio.core(attacker.role === 'player' ? undefined : this.coreSpot(id))
    if (id === this.element && this.matchTime - this.lastCorePing > 0.8) {
      this.lastCorePing = this.matchTime
      this.minimap?.ping(LAYOUTS[id].x, LAYOUTS[id].z, '#ff5a36')
    }
    this.fx.coreHit(LAYOUTS[id].x, LAYOUTS[id].z, ELEMENTS[id].accent)
    if (id === this.element) this.coreThreatT = 2.5
    if (this.stand && id === this.element) {
      // the announcer (9.7): the first blow after a quiet spell, and once when it starts to break
      const call = heartCall(this.calls, this.matchTime, Math.max(0, core.hp) / this.coreMax)
      if (call) {
        this.announce(call.text)
        if (call.low) this.music.stinger('coreLost')
      }
    }
    if (attacker.role === 'player') this.commandAllies({ kind: 'core', faction: id })
    if (core.hp <= 0) {
      core.hp = 0
      core.alive = false
      this.noteBlow(LAYOUTS[id].x, heightAt(LAYOUTS[id].x, LAYOUTS[id].z) + 1.6, LAYOUTS[id].z)
      if (attacker.role === 'player' && id !== this.element) {
        this.stats.cores += 1
        recordEvent({ type: 'core_destroyed', element: this.element })
      }
      this.shatter(id)
      this.checkEnd()
    }
  }

  private shatter(id: ElementId): void {
    const nodes = this.coreNodes(id)
    nodes.crystal.visible = false
    nodes.beam.visible = false
    nodes.light.intensity = 0
    nodes.rubble.visible = true
    this.audio.shatter(this.coreSpot(id))
    this.audio.duck(1)
    this.feel.onCoreDestroyed()
    const pc = this.player()
    if (pc && pc.alive && this.phase === 'play' && !this.artCine && wantsCoreCam(Math.hypot(LAYOUTS[id].x - pc.x, LAYOUTS[id].z - pc.z), this.reduceMotion, !!this.camPin)) {
      this.coreCine = { t: 0, x: LAYOUTS[id].x, z: LAYOUTS[id].z }
      this.coreCines++
    }
    this.fx.coreShatter(LAYOUTS[id].x, LAYOUTS[id].z, ELEMENTS[id].accent)
    if (id === this.element) this.music.stinger('coreLost')
  }

  private checkEnd(): void {
    if (this.phase !== 'play') return
    const status = this.siege ? (this.siege.over ?? 'play') : modeStatus(this.mode, this.matchView())
    if (status !== 'play') this.beginEnding(status)
  }

  // A blow by the player's side that might be the one that wins the match (MASTER_PLAN 6.6).
  private noteBlow(x: number, y: number, z: number): void {
    this.lastBlow.x = x
    this.lastBlow.y = y
    this.lastBlow.z = z
    this.lastBlow.t = this.matchTime
  }

  private beginEnding(kind: 'win' | 'lose'): void {
    if (this.phase === 'ending' || this.phase === 'ended') return
    // the winning blow in slow motion with the camera in close, if it just happened (not with Reduce Motion)
    if (kind === 'win' && !this.reduceMotion && this.matchTime - this.lastBlow.t < 1.5) this.finishT = 0
    this.phase = 'ending'
    this.endKind = kind
    this.endTimer = 1.3
    recordEvent({ type: 'match_end', element: this.element, won: kind === 'win', seconds: Math.floor(this.stats.time) })
    document.body.dataset.state = 'ending'
  }

  private showEnd(): void {
    this.duelHud?.hide() // combat-depth 35
    this.dojoHud?.hide()
    this.sOffHud?.hide()
    this.combat.clear()
    this.phase = 'ended'
    document.body.dataset.state = 'ended'
    if (document.pointerLockElement) document.exitPointerLock()

    const def = ELEMENTS[this.element]
    const win = this.endKind === 'win'
    const swatch = document.querySelector<HTMLElement>(
      `#corestrip .chip[data-faction="${this.element}"] .swatch`,
    )
    const accent = swatch ? getComputedStyle(swatch).backgroundColor : '#e2b84a'
    const whole = (value: number) => Math.max(0, Math.floor(value || 0))
    const seconds = whole(this.stats.time)

    if (win && this.stats.cores === 0) {
      this.stats.cores = ORDER.filter((id) => this.foe(id, this.element) && !this.coreState[id].alive).length
    }

    this.end.style.setProperty('--accent', accent)
    this.end.dataset.result = win ? 'win' : 'lose'
    this.end.hidden = false

    // the player account (account.ts): experience and, in Last Stand, the hero's records (9.7)
    const hero = this.stand ? this.playerHero : undefined
    const ast = this.assault
    const band = ast ? getWarband().name : undefined
    const got = recordMatch({ won: win, kills: this.stats.kills, seconds, cores: this.stats.cores, posts: this.stats.posts, waves: this.stand?.cleared, hero, lines: ast?.linesTaken, band })
    shopInGame.finish(this.end, { won: win, seconds, practice: !!this.setup.duel?.dojo })
    const stance = win ? stage2.stance(this.element) : null
    if (stance) this.motion.play(this.player()?.figure.anim, stance, 0.2)
    const standLineBest = hero
      ? standBestLine(got.record, HEROES[hero].name, this.stand?.cleared ?? 0, this.stats.kills)
      : ast && band
        ? assaultBestLine(got.fort, band, seconds, ast.linesTaken)
        : ''
    // 10.12 trophies: through the gate (the gatehouse's line taken) and the Throne broken
    if (ast) recordEvent({ type: 'assault_end', element: this.element, won: win, gate: ast.lines.slice(0, ast.linesTaken).some((l) => lineKind(l.zones) === 'gate') })
    if (this.stand) recordEvent({ type: 'stand_end', element: this.element, won: win, waves: this.stand.cleared })
    if (this.callEl) this.callEl.hidden = true
    // a wave banner still up when the line broke must not sit over the end screen
    this.standBannerT = 0
    this.showCount('')
    // per-mode end screen (MASTER_PLAN 5.5, flow.ts)
    const team = this.view.teams[this.element]
    const bent = this.pairBend ? this.bending!.record() : null
    const screen = endScreen(
      {
        mode: this.mode.id,
        win,
        seconds,
        kills: this.stats.kills,
        deaths: this.stats.deaths,
        damage: this.stats.damage,
        cores: this.stats.cores,
        postsTaken: this.stats.posts,
        ticketsLeft: this.assault ? this.assault.tickets : this.posts ? this.posts.tickets[team] : 0,
        ticketsStart: this.assault ? this.assault.startTickets : this.posts ? this.posts.startTickets[team] : 0,
        lines: this.assault?.linesTaken,
        linesTotal: this.assault?.lastLine,
        bandLost: this.bandLost,
        why: this.assault?.why,
        bastion: def.bastion,
        className: CLASSES[normalizeClass(this.setup.fighterClass)].name,
        waves: this.stand?.cleared,
        revives: this.standRevives,
        endless: this.stand?.endless,
        best: standLineBest,
        duel: this.duel
          ? {
              won: this.duel.wins[0],
              lost: this.duel.wins[1],
              foe: this.duelPick.rival ? rivalFullName(this.duelPick.el) : `the ${this.duellist()}`,
              perfectParries: this.fight.mine.get('perfect-parry') ?? 0,
              perfectDodges: this.fight.mine.get('perfect-dodge') ?? 0,
              reactions: this.fight.mine.get('reaction') ?? 0,
              endings: this.fight.mine.get('ending') ?? 0,
              bestCombo: this.comboRun.best,
            }
          : undefined, // combat-depth 35
        bend: bent ? { ...bent, best: bent.best === 'ground-pound' ? 'Ground Pound' : bent.best ? BEND_MOVES[bent.best].name : '' } : undefined,
      },
      win ? this.winLine() : '',
    )
    if (this.siege) Object.assign(screen, this.siege.page)
    this.bending?.leave()
    el('endkicker').textContent = screen.kicker
    el('endtitle').textContent = screen.title
    el('endbody').textContent = screen.body
    const dl = this.end.querySelector('#endstats dl') as HTMLElement
    dl.replaceChildren(
      ...screen.rows.map((r) => {
        const d = document.createElement('div')
        d.className = 'stat'
        const dt = document.createElement('dt')
        dt.textContent = r.label
        const dd = document.createElement('dd')
        dd.textContent = r.value
        d.append(dt, dd)
        return d
      }),
    )
    // the experience line under the record
    const lv = levelFor(got.account.xp)
    let xpLine = this.end.querySelector<HTMLElement>('#eba-end')
    if (!xpLine) {
      xpLine = document.createElement('p')
      xpLine.id = 'eba-end'
      xpLine.className = 'eba-end'
      dl.parentElement!.after(xpLine)
    }
    xpLine.textContent = `${got.account.name}: +${got.gained} XP · ${lv.rank}, level ${lv.level}${got.levelUp ? ' — level up!' : ''}${this.rivalBeaten ? ` · Rival beaten: ${rivalFullName(this.rivalBeaten)}` : ''}` // combat-depth 32
    progression.finish(this.end, win, (back) => this.design(back))
    const base = stage2.kind
    stage2.finish(this.end, this.baseEnd(win ? 'win' : 'loss'))
    el('rematch').hidden = base === 'siege'
    el('resetup').hidden = base !== null
    el('rechoose').textContent = base ? 'Back to base' : 'Main menu'
    el<HTMLButtonElement>(base === 'siege' ? 'rechoose' : 'rematch').focus({ preventScroll: true })

    if (win) this.audio.victory()
    else this.audio.defeat()
    this.music.stinger(win ? 'win' : 'lose')
    this.haltMusic()
  }

  /** The victory line: how the enemy fell (cores, troops, or both). */
  private winLine(): string {
    const def = ELEMENTS[this.element]
    const enemies = ORDER.filter((id) => this.foe(id, this.element))
    const broken = enemies.filter((id) => !this.coreState[id].alive)
    if (broken.length === enemies.length) {
      return enemies.length === 3 ? `Every rival core is dark. ${def.bastion} still burns.` : `Every enemy core is dark. ${def.bastion} still burns.`
    }
    if (broken.length === 0) return `The enemy ranks are spent. ${def.bastion} still burns.`
    return `Their cores broken or their ranks spent. ${def.bastion} still burns.`
  }

  private commandAllies(command: Command): void {
    const p = this.player()
    if (!p) return
    for (const f of this.fighters) {
      if (f.role === 'player' || !f.alive || f.faction !== p.faction) continue
      if (Math.hypot(f.x - p.x, f.z - p.z) > 18) continue
      f.command = command
      f.commandT = 7
    }
  }

  // what the collider list was last built from (MASTER_PLAN speed pass): rebuilding ~1000 circles and their
  // grid every tick cost ~4% of the game logic, and they only change when a structure falls, a gate opens or
  // shuts, or the map changes
  private circlesFrom: readonly Circle[] | null = null
  private circlesKey = NaN

  private circlesSignature(): number {
    let h = this.world.colliders.length * 7 + this.structures.length + (this.siege ? 1e5 + this.siege.solidsKey * 131 : 0)
    for (const s of this.structures) {
      const shut = s.kind === 'gate' && s.open < 0.6 ? 2 : 0
      h = (h * 31 + (s.alive ? 1 : 0) + shut + s.x * 0.37 + s.z * 0.73 + s.radius * 3.1 + (s.span ?? 0) * 1.7) % 1e9
    }
    return h
  }

  private fillCircles(): Circle[] {
    const key = this.circlesSignature()
    if (this.circlesFrom === this.world.colliders && key === this.circlesKey) return this.circles
    this.circlesFrom = this.world.colliders
    this.circlesKey = key
    this.circles.length = 0
    for (const c of this.world.colliders) this.circles.push(c)
    // a fortress (10.9): its walls, shut until a gate or weak section breaks
    if (this.assault) for (const c of fortressColliders(this.fort, this.siegeOpen)) this.circles.push(c)
    if (this.siege) for (const c of this.siege.circles()) this.circles.push(c)
    for (const s of this.structures) {
      if (!s.alive || s.kind === 'breach') continue
      if (s.kind !== 'gate') {
        // a long wall blocks along its whole length: a row of circles, not one in the middle
        if (s.span) for (const c of spanCircles(s.x, s.z, s.yaw, s.span)) this.circles.push({ x: c.x, z: c.z, r: s.radius })
        else this.circles.push({ x: s.x, z: s.z, r: s.radius })
      }
      // a shut (or not yet open) door fills its opening
      else if (s.open < 0.6) for (const c of this.gateShut[s.faction]) this.circles.push(c)
    }
    this.gridCircles()
    return this.circles
  }

  // A coarse grid over the colliders (MASTER_PLAN 8.2: the walled cities brought hundreds of circles), so
  // a fighter's movement only looks at the circles near it. Each circle goes in every cell its box touches;
  // a query reads the 3 x 3 cells round a point, which covers every circle that can reach a fighter there.
  private static readonly GRID_CELL = 12
  /** cells per side: 40 (480 m) on the small maps, the whole map on a big one (the Long Road's 1.6 km) */
  private gridN = 40
  private gridCells: number[][] = Array.from({ length: 40 * 40 }, () => [])
  private gridStamp = new Uint32Array(1024)
  private gridMark = 0
  private nearBuf: Circle[] = []

  private gridCell(v: number): number {
    return clamp(Math.floor(v / Game.GRID_CELL) + this.gridN / 2, 0, this.gridN - 1)
  }

  private gridCircles(): void {
    const n = Math.max(40, 2 * Math.ceil(WORLD_HALF / Game.GRID_CELL) + 2)
    if (n !== this.gridN) {
      this.gridN = n
      this.gridCells = Array.from({ length: n * n }, () => [])
    }
    for (const cell of this.gridCells) cell.length = 0
    if (this.gridStamp.length < this.circles.length) this.gridStamp = new Uint32Array(this.circles.length * 2)
    for (let i = 0; i < this.circles.length; i++) {
      const c = this.circles[i]
      const x0 = this.gridCell(c.x - c.r)
      const x1 = this.gridCell(c.x + c.r)
      const z0 = this.gridCell(c.z - c.r)
      const z1 = this.gridCell(c.z + c.r)
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) this.gridCells[gx * this.gridN + gz].push(i)
    }
  }

  /** The colliders near (x, z) (a shared list, valid until the next call). */
  private nearCircles(x: number, z: number): Circle[] {
    const out = this.nearBuf
    out.length = 0
    if (!this.circles.length) return out
    const mark = ++this.gridMark
    const cx = this.gridCell(x)
    const cz = this.gridCell(z)
    for (let gx = Math.max(0, cx - 1); gx <= Math.min(this.gridN - 1, cx + 1); gx++) {
      for (let gz = Math.max(0, cz - 1); gz <= Math.min(this.gridN - 1, cz + 1); gz++) {
        for (const i of this.gridCells[gx * this.gridN + gz]) {
          if (this.gridStamp[i] === mark) continue
          this.gridStamp[i] = mark
          out.push(this.circles[i])
        }
      }
    }
    return out
  }

  private addStructure(
    faction: ElementId,
    kind: 'wall' | 'tower' | 'gate',
    x: number,
    z: number,
    starter: boolean,
    art = false,
    yawOverride?: number,
  ): void {
    const mesh = kind === 'wall' ? createWall(faction) : kind === 'gate' ? createGate(faction) : createTower(faction)
    const yaw = yawOverride ?? Math.atan2(x - LAYOUTS[faction].x, z - LAYOUTS[faction].z)
    mesh.position.set(x, heightAt(x, z), z)
    mesh.rotation.y = yaw
    this.scene.add(mesh)
    const maxHp = art
      ? 260
      : kind === 'gate'
        ? faction === 'earth'
          ? CITY.gateHpEarth
          : CITY.gateHp
        : kind === 'wall'
        ? faction === 'earth'
          ? STAT.wallHpEarth
          : STAT.wallHp
        : faction === 'earth'
          ? STAT.towerHpEarth
          : STAT.towerHp
    this.structures.push({
      id: this.nextId++,
      faction,
      kind,
      x,
      z,
      yaw,
      hp: maxHp,
      maxHp,
      // a gate's radius is its half width: how far from its middle a blow or a shot still lands on it
      radius: kind === 'wall' ? 1.4 : kind === 'gate' ? CITY.gateHalf : 1,
      mesh,
      alive: true,
      cooldown: 0.35,
      starter,
      art,
      ttl: art ? 12 : 0,
      flash: 0,
      tw: makeTower(),
      tgt: -1,
      aimX: x,
      aimZ: z,
      mark: -1,
      open: 0,
    })
  }

  private castArt(): void {
    const player = this.player()
    if (!player?.alive || this.phase !== 'play' || this.pendingArt) return
    if (this.artCd > 0) {
      this.audio.deny()
      return
    }
    const art = ART[player.faction]
    this.artCd = art.cooldown
    this.artMax = art.cooldown
    recordEvent({ type: 'art_used', element: this.element })
    // MASTER_PLAN 6.5: a short wind-up others can see (a warning ring on the ground, the element gathering
    // round you) before the Art lands. Bots in the area get the same warning as a sword swing: they block,
    // parry or roll out.
    const shape = ART_FX[player.faction]
    const yaw = this.camYaw
    player.yaw = yaw
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    this.pendingArt = { f: player, t: shape.windup, fx, fz, yaw }
    player.cast = this.motion.finisher(player.figure.anim, player.faction) ?? ART_CLIP[player.faction]
    player.castFaceT = shape.windup + 0.2
    player.castLead = shape.windup
    this.audio.duck(0.6)
    this.audio.elementCues(ART_SFX[player.faction])
    if (shape.area !== 'wall') this.warnSwing(player, shape.windup, shape.reach, shape.minDot)
    this.artWindup(player, fx, fz)
    if (wantsCine(this.artSeen, this.reduceMotion) && !this.camPin) this.artCine = { t: 0, yaw }
    this.artSeen = true
  }

  // The Art's wind-up look: the element gathering round the caster.
  private artWindup(f: Fighter, fx: number, fz: number): void {
    const g = heightAt(f.x, f.z)
    const shape = ART_FX[f.faction]
    if (f.faction === 'fire') {
      for (let i = 0; i < this.fire.count(26); i++) {
        const a = Math.random() * Math.PI * 2
        const r = shape.reach * (0.5 + Math.random() * 0.5)
        this.fx.flame(f.x + Math.sin(a) * r, g + 0.2, f.z + Math.cos(a) * r, -Math.sin(a) * r * 1.6, 1.2, -Math.cos(a) * r * 1.6, 0.5, 0.5 + Math.random() * 0.4)
      }
      this.fire.flash(f.x, g + 1.1, f.z, FIRE.light.flash * 0.4)
    } else if (f.faction === 'water') {
      this.water.gather(f.x, g + 1.2, f.z, shape.windup)
      for (let i = 0; i < this.water.count(14); i++) {
        const a = Math.random() * Math.PI * 2
        const r = shape.reach * (0.6 + Math.random() * 0.4)
        this.smokeFx.mist(f.x + Math.sin(a) * r, g + 0.3, f.z + Math.cos(a) * r, -Math.sin(a) * 3, 0.4, -Math.cos(a) * 3, 0.9, 24)
      }
    } else if (f.faction === 'air') {
      this.air.spiral(f.x, f.z)
      this.air.ripple(f.x, g + 1.1, f.z, 'gust', 0.5)
    } else {
      // a stomp: the ground cracks toward where the wall will rise
      this.earth.crack(f.x + fx * 1.2, f.z + fz * 1.2, 2.4, f.yaw)
      this.earth.grit(f.x + fx, g + 0.1, f.z + fz, 6, 2, 3)
      this.earthShake(f.x, f.z, 0.1)
    }
  }

  // The warning ring under a winding-up Art, and the Art landing when the wind-up ends.
  private stepArt(dt: number): void {
    // the camera moment runs on game time, so it stops with a pause
    if (this.artCine) {
      this.artCine.t += dt
      if (this.artCine.t >= ART_CINE.time) this.artCine = null
    }
    const p = this.pendingArt
    const ring = this.artWarnMesh()
    const cone = this.artConeMesh()
    if (!p) {
      ring.visible = false
      cone.visible = false
      return
    }
    p.t -= dt
    const f = p.f
    if (!f.alive) {
      this.pendingArt = null
      return
    }
    const shape = ART_FX[f.faction]
    const show = shape.area === 'wall' ? null : shape.area === 'ring' ? ring : cone
    ring.visible = show === ring
    cone.visible = show === cone
    if (show) {
      show.position.set(f.x, heightAt(f.x, f.z) + 0.14, f.z)
      show.scale.setScalar(shape.reach)
      show.rotation.y = p.yaw
      const mat = show.material as THREE.MeshBasicMaterial
      mat.color.setHex(ELEMENTS[f.faction].accent)
      // the filled cone is a large area, so it is kept fainter than the thin ring
      mat.opacity = (show === cone ? 0.25 : 0.55) * warnLevel(p.t, shape.windup)
    }
    if (p.t > 0) return
    this.pendingArt = null
    ring.visible = false
    cone.visible = false
    if (f.faction === 'earth') this.castBulwark(f, p.fx, p.fz)
    else if (f.faction === 'fire') this.castBurst(f, shape.reach, 32, true)
    else if (f.faction === 'air') this.castGale(f, p.fx, p.fz)
    else this.castTide(f)
    if (f.role === 'player') this.feel.addTrauma(0.3)
  }

  private artWarnMesh(): THREE.Mesh {
    if (!this.artWarn) {
      const geo = new THREE.RingGeometry(0.9, 1, 56)
      geo.rotateX(-Math.PI / 2)
      this.artWarn = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
      this.artWarn.renderOrder = 4
      this.artWarn.visible = false
      this.scene.add(this.artWarn)
    }
    return this.artWarn
  }

  private artConeMesh(): THREE.Mesh {
    if (!this.artCone) {
      const half = Math.acos(ART_FX.air.minDot)
      const geo = new THREE.CircleGeometry(1, 32, -Math.PI / 2 - half, half * 2)
      geo.rotateX(-Math.PI / 2)
      this.artCone = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
      this.artCone.renderOrder = 4
      this.artCone.visible = false
      this.scene.add(this.artCone)
    }
    return this.artCone
  }

  // The Art's camera moment (MASTER_PLAN 6.5): the first Art of a match swings the camera round to the
  // front of the caster for about a second, then back. Looking around or striking skips it.
  /** Step 52.2: the core-break camera: low beside the line to the broken core, looking up; 1 s, a look or a
   *  strike skips it, the match's end takes over. */
  private coreCamera(look: { dx: number; dy: number }, dt: number): void {
    const c = this.coreCine
    if (!c) return
    const p = this.player()
    c.t += dt
    if (!p || !p.alive || this.phase !== 'play' || c.t >= CORE_CAM.time || Math.abs(look.dx) + Math.abs(look.dy) > 24 || this.input.attack) {
      this.coreCine = null
      return
    }
    const k = cineBlend(c.t, { ...ART_CINE, time: CORE_CAM.time, ease: CORE_CAM.ease })
    if (k <= 0) return
    const s = coreCamSpot(p.x, p.z, c.x, c.z, c.t)
    this.camera.position.lerp(this.cineAim.set(s.x, heightAt(s.x, s.z) + s.y, s.z), k)
    const fwd = this.cineAim.set(0, 0, -1).applyQuaternion(this.camera.quaternion).multiplyScalar(6).add(this.camera.position)
    fwd.lerp(this.cineLook.set(s.lx, heightAt(s.lx, s.lz) + s.ly, s.lz), k)
    this.camera.lookAt(fwd)
  }

  private artCamera(look: { dx: number; dy: number }): void {
    const c = this.artCine
    if (!c) return
    const p = this.player()
    if (!p || !p.alive || this.phase !== 'play' || Math.abs(look.dx) + Math.abs(look.dy) > 24 || this.input.attack) {
      this.artCine = null
      return
    }
    const k = cineBlend(c.t)
    if (k <= 0) return
    const g = heightAt(p.x, p.z) + p.mv.y
    const spot = cineSpot(c.yaw, c.t)
    const cx = p.x + spot.dx
    const cz = p.z + spot.dz
    const cy = Math.max(g + spot.dy, heightAt(cx, cz) + 0.6)
    this.camera.position.lerp(this.cineAim.set(cx, cy, cz), k)
    // look at the caster's chest, blended with the normal aim
    const fwd = this.cineAim.set(0, 0, -1).applyQuaternion(this.camera.quaternion).multiplyScalar(6).add(this.camera.position)
    fwd.lerp(this.cineLook.set(p.x, g + 1.2, p.z), k)
    this.camera.lookAt(fwd)
  }

  // ---------------- Signature moves (MASTER_PLAN 7.1) ----------------

  /** Swap: the Art button steps through the Art, the signature move and the two techniques (8.5). */
  private swapSlot(back = false): void {
    const p = this.player()
    if (this.harmonist && p) this.useHarmony(p, nextHarmony(this.harmonyI, back))
    else this.slot = nextKit('attack', this.slot, back)
    this.flameOn = false
    this.shotHold = null
    el('btn-art').textContent = this.slotButton(this.slot)
  }

  /** The skill button's own Swap (8.9): Bending Wall → control → utility → Art. */
  private swapSkill(back = false): void {
    this.slotB = nextKit('skill', this.slotB, back)
    if (this.shotHold?.button === 'skill') this.shotHold = null
    el('btn-art2').textContent = this.slotButton(this.slotB)
  }

  /** The move wheel's items (Tim 12 Dec): the attack button's moves (the Harmonist's eight), then the skill button's. */
  private wheelItems(): WheelItem[] {
    const p = this.player()
    const e = p?.bendEl ?? this.element
    const out: WheelItem[] = []
    if (this.harmonist) {
      HARMONY_MOVES.forEach((m, i) => out.push({ key: `h${i}`, button: 'attack', name: this.moveName(m.slot, m.el), on: i === this.harmonyI }))
    } else {
      for (const k of KIT_LISTS.attack) out.push({ key: k, button: 'attack', name: this.moveName(k, e), on: k === this.slot })
    }
    for (const k of KIT_LISTS.skill) out.push({ key: k, button: 'skill', name: this.moveName(k, e), on: k === this.slotB })
    return out
  }

  private moveName(slot: KitSlot, e: ElementId): string {
    const t = techFor(e, slot)
    if (t) return TECH.name[t]
    if (slot === 'sig') return SIGNATURE.name[e]
    if (slot === 'art') return ART[this.element].name
    if (slot === 'tech1' || slot === 'tech2') return slot
    return KIT_NAME[slot][e]
  }

  /** A move picked on the wheel goes on its button, as if Swap had stepped to it. */
  private wheelPick(it: WheelItem): void {
    if (this.phase !== 'play' || this.storm.active) return
    if (it.button === 'skill') {
      this.slotB = it.key as KitSlot
      if (this.shotHold?.button === 'skill') this.shotHold = null
      el('btn-art2').textContent = this.slotButton(this.slotB)
      return
    }
    const p = this.player()
    if (this.harmonist && p && it.key.startsWith('h')) this.useHarmony(p, Number(it.key.slice(1)))
    else this.slot = it.key as KitSlot
    this.flameOn = false
    this.shotHold = null
    el('btn-art').textContent = this.slotButton(this.slot)
  }

  private slotButton(slot: KitSlot): string {
    const e = this.player()?.bendEl ?? this.element
    const t = techFor(e, slot)
    if (t) return TECH.button[t]
    if (slot === 'sig') return SIGNATURE.button[e]
    if (slot === 'art') return ART[this.element].button
    if (slot === 'tech1' || slot === 'tech2') return ''
    return KIT_BUTTON[slot][e]
  }

  /** A button's move goes off (8.9): the older moves as before, the kit's through `kit`. */
  private useSlot(slot: KitSlot, button: KitButton): void {
    if (slot === 'sig') this.startSignature()
    else if (slot === 'art') this.castArt()
    else if (slot === 'tech1' || slot === 'tech2') this.startTechnique(slot)
    else if (slot === 'shot') this.startShot(button)
    else this.startKit(slot)
  }

  /** Is the player's body free (Auto block)? Not attacking, charging, casting, dodging, stunned or in the air. */
  private playerIdle(p: Fighter): boolean {
    return (
      !this.openBend?.casting &&
      !this.input.attack && !this.input.heavy && p.swing <= 0 && p.stunT <= 0 && p.downT < 0 && !p.cast && !isDodging(p.mv) &&
      p.mv.grounded && !this.shotHold && !this.pounding && !heavyBusy(this.heavyOf(p)) && this.kitBusy <= 0
    )
  }

  private kitReady(p: Fighter | undefined): p is Fighter {
    return !!p && p.alive && this.phase === 'play' && !this.pendingArt && p.stunT <= 0 && p.downT < 0 && !this.pounding && !this.storm.active
  }

  /** Element Shot: starts charging; it flies when the button is let go (`stepShot`). */
  private startShot(button: KitButton): void {
    const p = this.player()
    if (!this.kitReady(p) || this.shotHold) return
    if (this.kitBusy > 0 || this.energy < this.moveEnergy(KIT.charge.minCost)) {
      this.audio.deny()
      return
    }
    this.shotHold = { button, t: 0 }
  }

  private stepShot(p: Fighter | undefined, dt: number): void {
    const h = this.shotHold
    if (!h) return
    if (!this.kitReady(p)) {
      this.shotHold = null
      return
    }
    h.t += dt
    p.yaw = this.camYaw
    p.castFaceT = Math.max(p.castFaceT, 0.2)
    const held = h.button === 'attack' ? this.input.ability : this.input.skill
    if (held && h.t < KIT.charge.max) return
    this.shotHold = null
    // as strong as held for, and as the Energy left can pay for
    const per = this.moveEnergy(1)
    const level = affordLevel(chargeLevel(h.t), this.energy / per)
    this.spendMove(chargeCost(level))
    this.kitBusy = 0.3
    p.cast = KATA[p.bendEl].forward
    p.castLead = 0.05
    p.castFaceT = 0.45
    this.kit.jab(p, p.bendEl, this.camYaw, 0.2 + 0.8 * level)
    if (level > 0.6) this.feel.addTrauma(0.15 + 0.2 * level)
    recordEvent({ type: 'art_used', element: this.element })
  }

  /** The kit's moves (8.9): the jab, the Bending Wall, the control and utility moves. */
  private startKit(slot: 'jab' | 'wall' | 'control' | 'utility'): void {
    const p = this.player()
    if (!this.kitReady(p)) return
    // Fortress Siege (10.9): a skill move by a wall or the moat makes your element's siege tool instead
    if (slot !== 'jab' && this.siegePower(p)) return
    const el = p.bendEl
    const cost = kitCost(slot, el)
    // the wall's second stage: with yours still standing, the same button sends it off at them
    if (slot === 'wall' && this.kitBusy <= 0 && this.kit.wallUp(p.id) >= KIT.launch.after) {
      const go = cost * KIT.launch.cost
      if (this.energy < this.moveEnergy(go)) return void this.audio.deny()
      p.yaw = this.camYaw
      p.castFaceT = 0.45
      p.castLead = 0.05
      p.cast = KATA[el].neutral
      this.kit.launchWall(p, this.camYaw)
      this.spendMove(go)
      this.kitBusy = KIT.busy.jab
      this.feel.addTrauma(0.2)
      return
    }
    if (this.kitBusy > 0 || this.energy < this.moveEnergy(cost)) {
      this.audio.deny()
      return
    }
    const yaw = this.camYaw
    p.yaw = yaw
    p.castFaceT = 0.45
    p.castLead = 0.05
    if (slot === 'jab') {
      this.kit.jab(p, el, yaw, 0)
      p.cast = KATA[el].neutral
    } else if (slot === 'wall') {
      this.kit.wall(p, el, yaw)
      p.cast = kitClip('wall', el) ?? p.cast
    } else if (slot === 'control') {
      if (!this.kit.control(p, el, yaw)) {
        // nobody in front to freeze: no Energy spent
        this.audio.deny()
        return
      }
      p.cast = kitClip('control', el) ?? p.cast
      p.castLead = el === 'fire' ? TECH.lead.cannon : 0.1
      p.castFaceT = el === 'fire' ? KIT.lightning.windup + 0.2 : 0.5
    } else {
      this.kit.utility(p, el, yaw)
      p.cast = kitClip('utility', el) ?? p.cast
    }
    this.spendMove(cost)
    this.kitBusy = KIT.busy[slot]
    recordEvent({ type: 'art_used', element: this.element })
  }

  /** The kit's host: hits, heals and pushes reach the game's fighters. */
  // combat-depth 3: what the combat runner may ask of the game
  private fightHost(): CombatHost {
    const unitOf = (f: Fighter, out?: CombatUnit): CombatUnit => {
      const u = out ?? ({} as CombatUnit)
      u.id = f.id
      u.faction = f.faction
      u.x = f.x
      u.z = f.z
      u.yaw = f.yaw
      u.alive = f.alive
      u.hp = f.hp
      u.maxHp = f.maxHp
      u.player = f.role === 'player'
      u.kind = this.balanceKind(f) // combat-depth 5
      u.guarding = f.grd.holding
      u.attacking = f.swing >= 0
      u.staggered = f.stunT > 0
      return u
    }
    const byId = (id: number) => this.fighters.find((f) => f.id === id)
    return {
      units: () => {
        const list = this.fightUnits
        list.length = this.fighters.length
        for (let i = 0; i < this.fighters.length; i++) list[i] = unitOf(this.fighters[i], list[i])
        return list
      },
      player: () => {
        const p = this.player()
        return p ? unitOf(p) : null
      },
      foe: (a, b) => this.foe(a, b),
      camYaw: () => this.camYaw,
      locked: () => -1, // one line to swap for look-and-move's lock-on once it is merged
      hurt: (victim, attacker, strike, o) => {
        const v = byId(victim)
        if (v) this.hurtFighter(v, attacker === null ? null : byId(attacker) ?? null, strike, null, !!o?.unblockable)
      },
      stagger: (id, seconds) => {
        const f = byId(id)
        if (f) f.stunT = Math.max(f.stunT, seconds)
      },
      launch: (id, up) => {
        const f = byId(id)
        if (f) launchUp(f.mv, up)
      },
      push: (id, x, z, k) => {
        const f = byId(id)
        if (!f) return
        const d = Math.hypot(x, z) || 1
        f.kx += (x / d) * k
        f.kz += (z / d) * k
      },
      shake: (k) => this.feel.addTrauma(k),
      hitStop: (sec) => this.feel.hitStop(sec),
      slowMo: (scale, sec) => this.slowFight(scale, sec),
      // floating words and sounds arrive with the steps that use them (19: combat-text, element-sfx)
      text: (_x, _y, _z, word) => this.fight.event('text', -1, -1, word),
      sfx: (cue) => this.fight.event('sfx', -1, -1, cue),
      // combat-depth 5: a full Balance bar: no attack, block or dodge for the break (the stagger pose shows it)
      broken: (id, seconds, by) => {
        const f = byId(id)
        if (!f || !f.alive) return
        if (by !== undefined && by !== id) this.addSurge(byId(by) ?? null, 'breakBalance') // combat-depth 23
        f.stunT = Math.max(f.stunT, seconds)
        this.audio.guardBreak(f.bendEl, f.role === 'player' || this.fight.target === f.id ? undefined : this.soundAt(f))
        f.swing = -1
        cancelCombo(f.combo)
        dropGuard(f.grd)
        f.cooldown = Math.max(f.cooldown, seconds)
        f.staggersN++
        // no stagger chained onto the end of a break (the stagger guard counts from the break's end)
        f.sinceStagger = -seconds
        f.staggerLen = seconds
        if (this.labOn) this.labLog('broken', null, f, { note: seconds.toFixed(2) })
        if (f.role === 'player') this.feel.addTrauma(0.3)
        else if (this.player() && this.fight.target === f.id) {
          const p = this.player()!
          this.guardBroke(f, p, f.x - p.x, f.z - p.z)
        }
      },
    }
  }

  // combat-depth 5: the Balance bars and the Ending marks, every frame on real time
  private updateFightHud(raw: number, me: Fighter | null): void {
    this.evadeVis.update(raw * (this.fightSlowT > 0 ? this.fightSlowK : 1)) // combat-depth 7
    const marks = this.endMarks
    marks.begin(raw)
    if (this.duel) this.updateDuelHud() // combat-depth 35
    if (this.phase === 'play' || this.phase === 'ending') this.bending?.updateHud(raw, padStyle(this.input.padName), this.duel ? this.duel.phase === 'fight' : this.phase === 'play', me ? { left: me.mv.pillarCd, cooldown: PILLAR.cooldown, used: me.mv.pillarUsed && !me.mv.grounded, denied: this.pillarNo.n, why: this.pillarNo.why } : null)
    // combat-depth 30: the attack glints ride the attacker's striking side
    this.tellVis.update(this.matchTime, (id, out) => {
      const f = this.tellF.get(id)
      if (!f || !f.alive || f.stunT > 0) {
        this.tellF.delete(id)
        return false
      }
      const fx = Math.sin(f.yaw)
      const fz = Math.cos(f.yaw)
      out.set(f.x + fx * 0.55 - fz * 0.22, heightAt(f.x, f.z) + f.mv.y + 1.3, f.z + fz * 0.55 + fx * 0.22)
      return true
    })
    if (me && this.fight.bal.size > 0) {
      for (const f of this.fighters) {
        if (f.alive && f !== me && this.fight.isBroken(f.id)) marks.add(f.x, heightAt(f.x, f.z) + f.mv.y, f.z)
      }
    }
    marks.end()
    // combat-depth 18: aura rims round the feet
    const rims = this.auraRims
    rims.begin()
    if (this.auras.size > 0) {
      const cx = this.camera.position.x
      const cz = this.camera.position.z
      for (const { f, s: a } of this.auras.values()) if (f.alive && a.kind) rims.add(f.x, f.z, a.kind, a.left, Math.hypot(f.x - cx, f.z - cz))
    }
    rims.end()
    document.body.classList.toggle('eb-classic', !this.depth)
    this.comboHud ??= new ComboHud(this.hud)
    this.comboHud.draw(this.count, me?.bendEl ?? 'earth', !!me && this.phase === 'play' && !this.paused, this.feel.reduceMotion)
    if (!me || !this.depth) {
      this.fightHud.hide()
      this.surgeTouch?.look('hidden', '')
      return
    }
    const t = this.fight.target >= 0 ? this.fighters.find((f) => f.id === this.fight.target && f.alive) : undefined
    this.fightHud.update(
      raw,
      this.fight.balanceShare(me.id),
      this.fight.isBroken(me.id),
      this.fight.shedPips(me.id),
      t ? { name: `${ELEMENTS[t.faction].name} ${this.balanceKind(t)}`, hp: t.hp / t.maxHp, balance: this.fight.balanceShare(t.id), broken: this.fight.isBroken(t.id), edge: affinity(me.bendEl, t.bendEl, this.advantageOn), grey: (this.grey.get(t.id)?.hp ?? 0) / t.maxHp } : null, // combat-depth 20: edge; 26: grey
      this.surgeView(me), // combat-depth 23
    )
    this.surgeButtonLook(me)
  }

  /** combat-depth 23: the player's Surge row */
  private surgeView(me: Fighter): SurgeView {
    return { value: this.surgeOf(me), awakened: this.awakened(me), lastBreath: this.breathReady(me) }
  }

  /** combat-depth 23: the round phone button: hidden in the Harmony Storm, red with Last Breath ready */
  private surgeButtonLook(me: Fighter): void {
    const b = this.surgeTouch
    if (!b) return
    if (!me.alive || this.storm.active) {
      b.look('hidden', '')
      return
    }
    const sv = this.surgeView(me)
    const segs = segments(sv.value)
    const look: SurgeLook = sv.lastBreath ? 'breath' : sv.awakened ? 'awake' : segs >= 3 && !this.harmonist ? 'full' : segs >= 1 ? 'lit' : 'dim'
    b.look(look, sv.awakened ? 'Release' : sv.lastBreath ? 'Last Breath' : segs >= 3 && !this.harmonist ? 'Ultimate' : 'Surge')
  }

  // combat-depth 7: a dodge started just before a foe's blow lands is PERFECT (D2b): the blow whiffs (the
  // roll's i-frames), the world slows when the player is in it, an after-image stays behind, and the dodger's next
  // attack within 0.8 s is a COUNTER (+50% damage, +30 balance). Bots get the counter too (same rules).
  private checkDodges(): void {
    // combat-depth 8: bots that chose to shed on a hit this tick
    while (this.shedQueue.length) {
      const f = this.shedQueue.pop() as Fighter
      if (f.alive) this.tryShed(f)
    }
    for (const d of this.fighters) {
      if (!d.alive || !(d.mv.dodged || (this.bendDodged && d.role === 'player'))) continue
      for (const a of this.fighters) {
        if (!a.alive || a === d || !this.foe(a.faction, d.faction)) continue
        if (Math.hypot(a.x - d.x, a.z - d.z) > a.reach + 1.5) continue
        const tth = this.timeToBlow(a)
        if (tth < 0 || !perfectDodge(tth, d.bendEl)) continue
        this.fight.grantBonus(d.id, 'counter', EVADE.counterTime, EVADE.counterDmg, EVADE.counterBal, false)
        this.fight.event('perfect-dodge', d.id, a.id, tth.toFixed(3))
        this.addSurge(d, 'perfectDodge') // combat-depth 23
        if (this.labOn) this.labLog('perfect-dodge', d, a, { note: 'COUNTER READY' })
        if (d.role === 'player') {
          this.slowFight(EVADE.slowScale, EVADE.slowTime)
          this.evadeVis.afterImage(d.x, heightAt(d.x, d.z) + d.mv.y, d.z, d.yaw, d.bendEl)
        }
        break
      }
    }
  }

  /** combat-depth 9: the bot's combat numbers for its skill */
  private botCombat(f: Fighter) {
    return BOT_COMBAT[this.skillName(f)]
  }

  /** combat-depth 8: the bot skill's name */
  private skillName(f: Fighter): Difficulty {
    return this.levelOf(f)
  }

  /** combat-depth 8: in hit-stun = staggered (not broken) or hit in the last 0.4 s */
  private hitStunned(f: Fighter): boolean {
    return (f.stunT > 0 && !this.fight.isBroken(f.id)) || (f.hitsN > 0 && f.hitT < 0.4)
  }

  /**
   * combat-depth 8: Shed Step (D2b): out of hit-stun, with a pip, not broken: leave an element husk where you stood
   * and blink 4 m behind (or beside) the last attacker, facing him, with 0.3 s of i-frames. False = nothing happened.
   */
  private tryShed(f: Fighter): boolean {
    if (!this.hitStunned(f)) return false
    const lh = this.lastHit.get(f.id)
    const a = lh ? this.fighters.find((o) => o.id === lh.by && o.alive) : undefined
    if (!a || this.matchTime - (lh?.t ?? -99) > 1.5) return false
    const free = (x: number, z: number) => {
      if (Math.abs(x) > FIELD_LIMIT - 2 || Math.abs(z) > FIELD_LIMIT - 2) return false
      for (const c of this.nearCircles(x, z)) if (Math.hypot(c.x - x, c.z - z) < c.r + f.radius + 0.2) return false
      return true
    }
    const spot = shedSpot(a.x, a.z, a.yaw, free)
    if (!spot || !this.fight.trySpendShed(f.id, true)) return false
    const near = f.role === 'player' || Math.hypot(f.x - this.camera.position.x, f.z - this.camera.position.z) < 40
    const gy = heightAt(f.x, f.z) + f.mv.y
    if (near) {
      if (this.perf.tier === 'low') for (let i = 0; i < 6; i++) this.smokeFx.smoke(f.x, gy + 0.9, f.z, (Math.random() - 0.5) * 2, 0.8, (Math.random() - 0.5) * 2, 0.7, 18, 0.5)
      else this.evadeVis.husk(f.x, gy, f.z, f.yaw, f.bendEl)
    }
    f.x = spot.x
    f.z = spot.z
    f.yaw = Math.atan2(a.x - f.x, a.z - f.z)
    f.kx = 0
    f.kz = 0
    f.stunT = 0
    f.swing = -1
    cancelCombo(f.combo)
    f.guard = Math.max(f.guard, SHED.iframes)
    this.lastHit.delete(f.id)
    this.fight.event('shed', f.id, a.id)
    if (this.labOn) this.labLog('shed', f, a)
    if (f.role === 'player') this.feel.addTrauma(0.12)
    return true
  }

  /** combat-depth 7: seconds until this fighter's blow lands (-1 = no blow on the way) */
  private timeToBlow(a: Fighter): number {
    if (a.role === 'player') {
      const c = a.combo
      if (c.step < 0) return -1
      const h = COMBOS[a.bendEl][c.step]
      return c.t < h.hitAt ? h.hitAt - c.t : -1
    }
    const at = this.swingHit(a)
    return a.swing >= 0 && a.swing < at ? at - a.swing : -1
  }

  // combat-depth 11: heavy attacks ----------------------------------------------------------------------------------
  private heavyOf(f: Fighter): HeavyState {
    let h = this.heavies.get(f.id)
    if (!h) {
      h = makeHeavy(f.bendEl)
      this.heavies.set(f.id, h)
    }
    return h
  }

  /** The player's heavy: start on the press (an ender after lights), step it, play its clip and land it. */
  private stepPlayerHeavy(f: Fighter, pressed: boolean, dt: number): void {
    const hv = this.heavyOf(f)
    // combat-depth 14: jump + heavy just after a Rising, near the airborne foe: the Element Drop
    if (pressed && this.tryDrop(f)) return
    if (pressed && !heavyBusy(hv) && f.role === 'player' && !canStartTac(this.tac, 'heavy')) pressed = false // tactical: committed
    if (pressed && !heavyBusy(hv) && this.tryGroundFinish(f)) return // combat-depth 28
    if (pressed && !heavyBusy(hv)) {
      const c = f.combo
      const hits = COMBOS[f.bendEl]
      // a swipe up on Punch (phones) began a light on the touch: that light is cancelled before it lands
      const fromSwipe = comboActive(c) && c.step === 0 && c.t < hits[0].hitAt && this.matchTime - this.lightStartT < 0.25
      const done = fromSwipe ? 0 : lightsDone(c.step, c.t, c.step >= 0 ? hits[c.step].hitAt : 0, c.graceT, c.last)
      const kind = enderFor(done)
      cancelCombo(c)
      f.swing = -1
      this.assisted.delete(f.id) // combat-depth 16: pressed by hand
      startHeavy(hv, f.bendEl, kind)
      if (f.role === 'player') noteAction(this.tac, 'heavy')
      this.fight.event('heavy', f.id, -1, kind)
      if (this.labOn) this.labLog('heavy-start', f, null, { note: `${kind} ${heavyMove(f.bendEl, kind).name}` })
      if (kind !== 'neutral') {
        this.heavyClip(f, hv)
        this.enderStep(f)
      }
    }
    if (!heavyBusy(hv)) return
    if (f.stunT > 0) {
      cancelHeavy(hv)
      return
    }
    stepHeavy(hv, this.input.heavy, dt)
    if (hv.released) this.heavyClip(f, hv)
    if (hv.phase === 'charge' || hv.phase === 'startup') f.yaw = turnToward(f.yaw, this.camYaw, dt, 16, 14)
    if (hv.phase === 'startup' && hv.kind !== 'neutral') this.enderStep(f) // combat-depth 13: keep closing in
    if (hv.connected) this.landHeavy(f, hv)
  }

  /** combat-depth 13: an ender steps in to the target (lights push it away; Air's most of all), up to 3 m */
  private enderStep(f: Fighter): void {
    const id = f.role === 'player' ? this.fight.target : (this.minds.get(f)?.target?.id ?? -1)
    const t = id >= 0 ? this.fighters.find((o) => o.id === id && o.alive) : null
    if (!t) return
    const dx = t.x - f.x
    const dz = t.z - f.z
    const d = Math.hypot(dx, dz)
    const go = Math.max(0, Math.min(3, d - 1.1))
    if (d > 6) return
    // the knock channel decays at 3.2 a second, so a push of 3.2 x m carries m metres; the foe's own knock is
    // matched so a foe still sliding away is caught
    f.kx = t.kx + (dx / d) * go * 3.2
    f.kz = t.kz + (dz / d) * go * 3.2
  }

  private heavyClip(f: Fighter, hv: HeavyState): void {
    const m = heavyMove(hv.el, hv.kind)
    f.cast = m.clip
    f.castLead = m.startup
    f.castFaceT = Math.max(f.castFaceT, m.startup + 0.3)
  }

  /** The heavy's blow: a wide-ish strike through connectSwing with the heavy's numbers. */
  private landHeavy(f: Fighter, hv: HeavyState): void {
    const hit = heavyHit(hv)
    if (this.assisted.has(f.id)) hit.damage *= ASSIST.damage // combat-depth 16
    const m = hit.move
    const ch: ComboHit = { kind: 'slam', dur: m.active + m.recovery, hitAt: 0, damage: hit.damage, knock: m.knock / 6, limb: 'fist', stop: 0, reach: (m.reach - 1) * f.reach + 0.3, minDot: hv.kind === 'ender' ? -0.2 : 0.2, lunge: 0, move: 0, burn: m.burn > 0 ? 1.5 : 1, slow: 1, launch: 0, shake: 0.2 }
    this.heavyCtx = { by: f, hit, kind: hv.kind }
    this.connectSwing(f, ch)
    this.heavyCtx = null
    this.feel.hitStop(hv.stage === 2 ? HIT_STOP.charged : HIT_STOP.heavy) // combat-depth 16: the D3 table
    if (f.role === 'player') this.feel.addTrauma(hv.stage ? 0.3 : 0.18)
    this.punchBurst(f, COMBO_LAST)
    if (hv.kind === 'surge') this.surgeLook(f) // combat-depth 24
    else if (hv.kind !== 'neutral') this.enderLook(f, hv.kind)
    if (this.labOn) this.labLog('heavy', f, null, { note: `${hv.kind} stage ${hv.stage}` })
  }

  /** combat-depth 12: each ender's look, from the element visuals already in the game (they thin out on Low) */
  private enderLook(f: Fighter, kind: HeavyKind): void {
    const x = f.x + Math.sin(f.yaw) * 1.6
    const z = f.z + Math.cos(f.yaw) * 1.6
    const g = heightAt(x, z)
    const el = f.bendEl
    if (el === 'earth') {
      if (kind === 'rising') this.sig.spike(x, z, 0.8)
      else this.earthShake(x, z, kind === 'ender' ? 0.6 : 0.3)
      if (kind === 'ender') for (let i = 0; i < 3; i++) this.sig.spike(f.x + Math.sin(f.yaw + i * 2.1) * 3, f.z + Math.cos(f.yaw + i * 2.1) * 3, 0.6)
    } else if (el === 'fire') this.fire.ring(kind === 'breaker' ? x : f.x, kind === 'breaker' ? z : f.z, g, kind === 'breaker' ? 'ground' : 'spin', kind === 'ender' ? 3.5 : 1.5)
    else if (el === 'air') this.airBurst(x, z, kind === 'ender' ? 'slam' : 'gust', kind === 'ender' ? 1 : 0.7)
    else if (kind === 'breaker') this.water.wave(f.x, f.z, f.yaw, 'sweep', 2)
    else this.water.splash(x, g + 0.5, z, kind === 'ender' ? 1.4 : 1.1, g, false)
  }

  /** combat-depth 13: a fighter's juggle state (made on its first combo hit). */
  private juggleOf(f: Fighter): JuggleState {
    let e = this.juggles.get(f.id)
    if (!e || e.f !== f) {
      e = { f, s: makeJuggle() }
      this.juggles.set(f.id, e)
    }
    return e.s
  }

  /** combat-depth 13: after a clean hit: an airborne foe is kept up (and pushed less, so the lights still reach);
   * an Earth or Water finisher on a juggled foe is the Bound (once a combo): it bounces off the ground, up again. */
  private juggleAfter(by: Fighter, v: Fighter, jg: JuggleState, share: number): void {
    if (!v.mv.grounded && v.mv.y > 0.3) juggleLaunch(jg)
    if (!jg.airborne) return
    if (this.labOn) this.labLog('juggle', by, v, { note: `hit ${jg.hits} x${share.toFixed(1)}` })
    v.mv.vy = Math.max(v.mv.vy, 26 * JUGGLE.lowGravity * JUGGLE.keepUp)
    v.stunT = Math.max(v.stunT, 0.3)
    if (this.blowFinisher && (by.bendEl === 'earth' || by.bendEl === 'water') && useBound(jg)) {
      v.mv.vy = Math.sqrt(2 * 26 * JUGGLE.boundUp)
      v.mv.grounded = false
      this.fight.event('bound', by.id, v.id)
      if (this.labOn) this.labLog('bound', by, v)
    }
  }

  /** combat-depth 13: juggles tick: low gravity just after a hit, and the flip-out after 1.6 s or 8 hits. */
  private stepJuggles(dt: number): void {
    for (const [id, e] of this.juggles) {
      const { f, s: jg } = e
      if (!f.alive) {
        this.juggles.delete(id)
        continue
      }
      stepJuggle(jg, dt, f.mv.grounded)
      if (jg.airborne) {
        // can't act while juggled; gravity is eased (move.ts pulls at 26 m/s2; this gives some back)
        f.stunT = Math.max(f.stunT, 0.1)
        const k = juggleGravity(jg)
        if (k < 1 && !f.mv.grounded) f.mv.vy += 26 * (1 - k) * dt
      }
      if (jg.flipped) {
        // a back flip out of the juggle, with a moment of i-frames
        f.mv.vy = Math.max(f.mv.vy, 5)
        f.mv.grounded = false
        f.stunT = Math.min(f.stunT, 0.3)
        f.kx -= Math.sin(f.yaw) * 3
        f.kz -= Math.cos(f.yaw) * 3
        this.fight.event('flip-out', f.id, -1)
        if (this.labOn) this.labLog('flip-out', null, f)
      }
      if (!jg.airborne && jg.flipT <= 0 && jg.since > JUGGLE.comboGap) this.juggles.delete(id)
    }
  }

  /** combat-depth 18: a fighter's aura (made on its first one). */
  private auraOf(f: Fighter): AuraState {
    let e = this.auras.get(f.id)
    if (!e || e.f !== f) {
      e = { f, s: makeAura() }
      this.auras.set(f.id, e)
    }
    return e.s
  }

  /** combat-depth 18: a clean hit leaves the attacker's element aura (Water's ice moves Chill: `iceHit`). */
  private auraHit(by: Fighter, v: Fighter): void {
    const kind = auraFor(by.bendEl, this.iceHit)
    if (!kind) return
    if (!applyAura(this.auraOf(v), kind, by.id, this.matchTime)) return
    if (kind === 'dusted') v.dustT = AURA.time.dusted
    if (this.labOn) this.labLog('aura', by, v, { note: kind })
  }

  /** combat-depth 18: auras run down; water and rain Soak (checked 4 times a second). */
  private stepAuras(dt: number): void {
    for (const [id, e] of this.auras) {
      stepAura(e.s, dt)
      if (!e.f.alive || (!e.s.kind && e.s.by.length === 0)) this.auras.delete(id)
      else if (!e.s.kind && this.matchTime - e.s.by[e.s.by.length - 1].t > 2) this.auras.delete(id)
    }
    this.auraWorldT -= dt
    if (this.auraWorldT > 0) return
    this.auraWorldT = 0.25
    const rain = this.weather === 'rain'
    for (const f of this.fighters) {
      if (!f.alive || f.mv.y > 0.25) continue
      if (!rain && !this.world.wetAt(f.x, f.z)) continue
      applyWorld(this.auraOf(f), 'soaked', this.matchTime)
    }
  }

  /** combat-depth 19: the reaction this hit sets off, if any (and the target's cooldown allows it). */
  private reactionFor(by: Fighter, v: Fighter, heavy: boolean): Reaction | null {
    const aura = this.auras.get(v.id)?.s.kind ?? null
    const rs = this.reacts.get(v.id)
    const r = react(aura, (rs?.frozenLeft ?? 0) > 0, { el: by.bendEl, ice: this.iceHit, heavy })
    if (!r) return null
    if (rs && !canReact(rs, r, this.matchTime)) return null
    return r
  }

  /** combat-depth 19: what a reaction does after its hit landed (D6), and how it reads (word, sound). */
  private reactionAfter(r: Reaction, by: Fighter, v: Fighter, damage: number): void {
    let rs = this.reacts.get(v.id)
    if (!rs) {
      rs = makeReact()
      this.reacts.set(v.id, rs)
    }
    const bk = this.balanceKind(v)
    const held = reacted(rs, r, this.matchTime, bk === 'rival' ? 'rival' : bk === 'captain' || bk === 'hero' || bk === 'warlord' ? 'captain' : 'soldier')
    const a = this.auraOf(v)
    const was = a.kind
    clearAura(a)
    const g = heightAt(v.x, v.z)
    const near = !this.airFar(v.x, v.z)
    if (r === 'steam' || r === 'melt') {
      if (r === 'steam') this.rzones.push({ kind: 'steam', x: v.x, z: v.z, until: this.matchTime + REACTION.steam.time, by, puffT: 0 })
      if (r === 'melt') v.frostT = 0
      if (near) for (let i = 0; i < 8; i++) this.smokeFx.smoke(v.x + (Math.random() - 0.5) * 2, g + 0.6 + Math.random(), v.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.2, 1.2, (Math.random() - 0.5) * 1.2, 2, 2.6, 0.92)
    } else if (r === 'quench') {
      v.burnT = 0
      if (near) this.water.splash(v.x, g + 1, v.z, 0.8, g, false)
    } else if (r === 'freeze') {
      v.stunT = Math.max(v.stunT, held)
      v.frostT = Math.max(v.frostT, held + 0.6)
      v.swing = -1
      cancelCombo(v.combo)
      const hv = this.heavies.get(v.id)
      if (hv) cancelHeavy(hv)
    } else if (r === 'shatter') {
      v.frostT = 0
      if (near) this.water.shatter(v.x, g + 1, v.z, 1.2, g)
    } else if (r === 'magma') {
      this.rzones.push({ kind: 'magma', x: v.x, z: v.z, until: this.matchTime + REACTION.magma.time, by, puffT: 0 })
      this.fire.crater(v.x, v.z, REACTION.magma.radius)
      this.fire.ring(v.x, v.z, g, 'ground', REACTION.magma.radius)
    } else if (r === 'mire') {
      v.slowT = Math.max(v.slowT, REACTION.mire.time)
      this.water.wetAt(v.x, v.z, 2.4)
      this.earth.crater(v.x, v.z, 1.6)
    } else if (r === 'swirl' && was) {
      // the aura spreads to every foe within 4 m, with a quarter of the hit as that element
      if (near) this.air.spiral(v.x, v.z)
      this.swirling = true
      for (const o of this.fighters) {
        if (o === v || !o.alive || !this.foe(o.faction, by.faction) || Math.hypot(o.x - v.x, o.z - v.z) > REACTION.swirl.radius) continue
        applyAura(this.auraOf(o), was, by.id, this.matchTime)
        if (was === 'dusted') o.dustT = AURA.time.dusted
        const el = was === 'scorched' ? 'fire' : was === 'dusted' ? 'earth' : 'water'
        this.hurtFighter(o, by, resist(o.faction, { ...strikeFor(el, damage * REACTION.swirl.extra, false), knock: 2 }))
      }
      this.swirling = false
    } else if (r === 'sandblast') {
      // blinded: a bot cannot start a blow for a moment; on the player the dust edge
      v.dustT = Math.max(v.dustT, REACTION.sandblast.blind)
      if (v.role !== 'player') v.cooldown = Math.max(v.cooldown, REACTION.sandblast.blind)
      else this.hurtFx.touch(0.3)
    } else if (r === 'mudlock') {
      v.stunT = Math.max(v.stunT, REACTION.mudlock.root)
      this.earth.crater(v.x, v.z, 1.2)
    }
    this.words.show(r.toUpperCase(), REACTION.colour[r], v.x, g + v.mv.y + 2.5, v.z)
    if (near) this.audio.elementCues(REACTION.sfx[r].map((cue) => ({ cue, size: 1 })), 1, by.role === 'player' ? undefined : this.soundAt(v))
    this.addSurge(by, 'reaction') // combat-depth 23 (REACTION.surge)
    this.fight.event('reaction', by.id, v.id, r)
    if (this.labOn) this.labLog('reaction', by, v, { note: r.toUpperCase() })
  }

  /** combat-depth 19: freezes thaw; steam clouds puff; magma pools burn and slow the foes of whoever made them. */
  private stepReactions(dt: number): void {
    for (const rs of this.reacts.values()) stepReact(rs, dt)
    for (let i = this.rzones.length - 1; i >= 0; i--) {
      const z = this.rzones[i]
      if (this.matchTime >= z.until) {
        this.rzones.splice(i, 1)
        continue
      }
      z.puffT -= dt
      const g = heightAt(z.x, z.z)
      if (z.kind === 'steam') {
        if (z.puffT <= 0 && !this.airFar(z.x, z.z)) {
          z.puffT = 0.3
          this.smokeFx.smoke(z.x + (Math.random() - 0.5) * 3, g + 0.4, z.z + (Math.random() - 0.5) * 3, 0, 0.8, 0, 1.6, 2.8, 0.92)
        }
        continue
      }
      if (z.puffT <= 0) {
        z.puffT = 0.25
        if (!this.airFar(z.x, z.z)) this.fx.emberFall(z.x + (Math.random() - 0.5) * 2, g + 0.2, z.z + (Math.random() - 0.5) * 2, 0, 1.5, 0, g)
      }
      for (const f of this.fighters) {
        if (!f.alive || f.mv.y > 0.25 || !this.foe(f.faction, z.by.faction) || Math.hypot(f.x - z.x, f.z - z.z) > REACTION.magma.radius) continue
        f.hp -= REACTION.magma.share * Math.min(f.maxHp, 100) * dt
        f.hurt = Math.max(f.hurt, 0.05)
        f.slowT = Math.max(f.slowT, 0.2)
        if (f.hp <= 0) this.fell(f, z.by.alive ? z.by : null)
      }
    }
  }

  /** combat-depth 17: the bot captains (not crowd soldiers): they use heavies, enders and charged heavies. */
  private isBotCaptain(f: Fighter): boolean {
    const k = this.balanceKind(f)
    return k === 'captain' || k === 'hero' || k === 'warlord' || k === 'rival'
  }

  private botStartHeavy(f: Fighter, kind: BotHeavyKind, hold: number, tgt: Fighter | null): void {
    const hv = this.heavyOf(f)
    this.assisted.delete(f.id)
    startHeavy(hv, f.bendEl, kind)
    this.paceBegan(f, 'heavy')
    this.botHold.set(f.id, hold)
    this.botHeavyFs.add(f)
    if (tgt) f.yaw = Math.atan2(tgt.x - f.x, tgt.z - f.z)
    if (kind !== 'neutral') {
      this.heavyClip(f, hv)
      this.enderStep(f)
    }
    const m = heavyMove(f.bendEl, kind)
    this.warnSwing(f, m.startup + hold)
    if (hold >= HEAVY.stage2) this.addTell(f, m.startup + hold, 'unblockable') // combat-depth 30: a stage 2 charge glints gold
    this.fight.event('heavy', f.id, -1, kind)
    if (this.labOn) this.labLog('bot-heavy', f, tgt, { note: `${kind} ${m.name}${hold > 0 ? ' charged' : ''}` })
  }

  /** combat-depth 17: bot captains' heavies tick (the player's run in stepPlayerHeavy). */
  private stepBotHeavies(dt: number): void {
    for (const f of this.botHeavyFs) {
      const hv = this.heavyOf(f)
      if (!f.alive || !heavyBusy(hv)) {
        this.botHeavyFs.delete(f)
        continue
      }
      if (f.stunT > 0) {
        cancelHeavy(hv)
        this.botHeavyFs.delete(f)
        continue
      }
      const tgt = this.minds.get(f)?.target
      if (tgt && (hv.phase === 'charge' || hv.phase === 'startup')) f.yaw = turnToward(f.yaw, Math.atan2(tgt.x - f.x, tgt.z - f.z), dt, 12, 10)
      if (hv.phase === 'startup' && hv.kind !== 'neutral') this.enderStep(f)
      stepHeavy(hv, hv.held < (this.botHold.get(f.id) ?? 0), dt)
      if (hv.released) this.heavyClip(f, hv)
      if (hv.connected) this.landHeavy(f, hv)
    }
  }

  /** combat-depth 16: Combo assist (D3): picks the ender for the target in place of the 4th light. */
  private assistEnder(f: Fighter): boolean {
    const t = this.fight.target >= 0 ? this.fighters.find((o) => o.id === this.fight.target && o.alive) : null
    const kind = pickEnder(t ? {
      blocking: t.grd.holding,
      shield: t.cls === 'vanguard' && t.role !== 'player' && (this.shieldOpen.get(t.id) ?? -1) < this.matchTime,
      shinobi: t.cls === 'shinobi',
      airborne: !t.mv.grounded,
      brute: t.legion === 'brute',
    } : null)
    if (!kind) return false
    const hv = this.heavyOf(f)
    if (heavyBusy(hv)) return false
    cancelCombo(f.combo)
    f.swing = -1
    startHeavy(hv, f.bendEl, kind)
    this.assisted.add(f.id)
    this.fight.event('heavy', f.id, -1, kind)
    if (this.labOn) this.labLog('heavy-start', f, null, { note: `${kind} ${heavyMove(f.bendEl, kind).name} (assist)` })
    this.heavyClip(f, hv)
    this.enderStep(f)
    return true
  }

  /** combat-depth 15: Earth's Stone Root: held block, still and not hit for 1 s (guard.ts stepRoot). */
  private rootStep(f: Fighter, dt: number): void {
    if (f.bendEl !== 'earth') {
      f.grd.rooted = false
      return
    }
    const was = f.grd.rooted
    stepRoot(f.grd, Math.hypot(f.mv.vx, f.mv.vz), dt)
    if (f.grd.rooted && !was) {
      this.fight.event('rooted', f.id, -1)
      if (this.labOn) this.labLog('rooted', f, null)
      // a ring of grit kicked up round the boots
      if (!this.airFar(f.x, f.z)) for (let i = 0; i < this.air.count(6); i++) this.air.dust(f.x + Math.sin(i) * 0.5, f.z + Math.cos(i) * 0.5, Math.sin(i) * 1.5, Math.cos(i) * 1.5, 0.6)
    }
  }

  /** combat-depth 14: start the Element Drop if the player may (once per combo). */
  private tryDrop(f: Fighter): boolean {
    if (this.drop || f.role !== 'player') return false
    const v = this.fighters.find((o) => o.id === this.risingOn && o.alive)
    if (!v) return false
    const flat = Math.hypot(v.x - f.x, v.z - f.z)
    const up = heightAt(v.x, v.z) + v.mv.y - heightAt(f.x, f.z) - f.mv.y
    if (!canDrop(this.matchTime - this.risingAt, !f.mv.grounded, !v.mv.grounded, flat, up)) return false
    if (!useDrop(this.juggleOf(v))) return false
    cancelHeavy(this.heavyOf(f))
    cancelCombo(f.combo)
    f.swing = -1
    f.yaw = Math.atan2(v.x - f.x, v.z - f.z)
    this.drop = { by: f, v, t: 0, startY: Math.max(f.mv.y, v.mv.y), yaw0: f.yaw }
    f.cast = 'Kata_StompPunch'
    f.castLead = dropTime()
    f.castFaceT = Math.max(f.castFaceT, dropTime() + 0.2)
    this.fight.event('drop-start', f.id, v.id)
    if (this.labOn) this.labLog('drop-grab', f, v)
    return true
  }

  /** combat-depth 14: the Drop: the pair is held together, spun up, then slammed to the ground. */
  private stepDrop(dt: number): void {
    const d = this.drop
    if (!d) return
    const { by: f, v } = d
    if (!f.alive || !v.alive) {
      this.drop = null
      return
    }
    d.t += dt
    const h = dropHeight(d.t, d.startY)
    f.yaw = d.yaw0 + dropSpin(d.t)
    for (const o of [f, v]) {
      o.mv.y = h
      o.mv.vy = 0
      o.mv.vx = 0
      o.mv.vz = 0
      o.mv.grounded = false
      o.kx = 0
      o.kz = 0
    }
    v.x = f.x + Math.sin(f.yaw) * DROP.hold
    v.z = f.z + Math.cos(f.yaw) * DROP.hold
    v.stunT = Math.max(v.stunT, 0.3)
    if (dropPhase(d.t) !== 'done') return
    this.drop = null
    for (const o of [f, v]) {
      o.mv.y = 0
      o.mv.grounded = true
    }
    const jg = this.juggleOf(v)
    jg.airborne = false
    const el = f.bendEl
    this.hurtFighter(v, f, { damage: f.damage * DROP.damage, burn: el === 'fire' ? 3 : 0, burnDps: 4, slow: 0, knock: 0 }, null, true)
    if (v.alive) {
      this.fight.balanceAdd(this.balUnit(v), f.id, DROP.balance)
      // a knockdown (Earth: held in the ground a little longer)
      v.downT = 0
      v.sinceDown = 0
      v.stunT = Math.max(v.stunT, downTime() + (el === 'earth' ? DROP.earthBury : 0))
      if (el === 'air') {
        v.kx += Math.sin(f.yaw) * DROP.airThrow * 3.2
        v.kz += Math.cos(f.yaw) * DROP.airThrow * 3.2
      }
    }
    this.dropLook(f, v)
    this.feel.hitStop(HIT_STOP.drop) // combat-depth 16
    this.feel.addTrauma(0.4)
    this.fight.event('drop', f.id, v.id, el)
    if (this.labOn) {
      this.labLog('ELEMENT DROP', f, v, { note: el })
      if (v.alive) this.labLog('knockdown', f, v)
    }
  }

  /** combat-depth 14: the Drop's landing per element (Low tier: the effects' own tier shares make it simpler). */
  private dropLook(f: Fighter, v: Fighter): void {
    const g = heightAt(v.x, v.z)
    const el = f.bendEl
    if (el === 'earth') {
      this.earthShake(v.x, v.z, 0.7)
      this.earth.crater(v.x, v.z, 2.2)
      if (this.perf.tier !== 'low') for (let i = 0; i < 4; i++) this.sig.spike(v.x + Math.sin(i * 1.57) * 1.4, v.z + Math.cos(i * 1.57) * 1.4, 0.7)
    } else if (el === 'fire') {
      this.fire.ring(v.x, v.z, g, 'ground', 3)
      this.fire.crater(v.x, v.z, 1.8)
    } else if (el === 'air') {
      this.airBurst(v.x, v.z, 'slam', 1)
    } else {
      this.water.wave(v.x, v.z, f.yaw, 'sweep', 2.5)
      this.water.splash(v.x, g + 0.5, v.z, 1.6, g, false)
    }
  }

  /** A clean heavy hit's extras: launch (Rising), burn, soak, push / pull. */
  private heavyAfter(by: Fighter, v: Fighter, m: ReturnType<typeof heavyMove>, kind: HeavyKind): void {
    if (kind === 'surge') this.surgeAfter(by, v) // combat-depth 24
    // combat-depth 12: the Element ender staggers anything but a rival
    if (kind === 'ender' && this.balanceKind(v) !== 'rival') {
      v.stunT = Math.max(v.stunT, SOLDIER_TYPES.enderStagger)
      v.swing = -1
    }
    if (m.launch > 0) {
      const up = this.balanceKind(v) === 'soldier' || v.cls === 'shinobi' ? HEAVY.risingLaunchSoldier : m.launch
      launchUp(v.mv, Math.sqrt(2 * 26 * up))
      juggleLaunch(this.juggleOf(v)) // combat-depth 13
      if (by.role === 'player') {
        this.risingAt = this.matchTime
        this.risingOn = v.id
      }
      this.fight.event('launch', by.id, v.id, up.toFixed(1))
      if (this.labOn) this.labLog('launch', by, v, { note: up.toFixed(1) + ' m' })
    }
    if (m.burn > 0) {
      v.burnT = Math.max(v.burnT, m.burn)
      v.burnDps = Math.max(v.burnDps, 4)
    }
    if (m.soak) v.soakT = Math.max(v.soakT, 4)
    if (m.push !== 0) {
      const dx = v.x - by.x
      const dz = v.z - by.z
      const d = Math.hypot(dx, dz) || 1
      // a push away (Air) or a pull toward (Water), as a knock that the slide carries
      v.kx += (dx / d) * m.push * 3
      v.kz += (dz / d) * m.push * 3
    }
  }

  /** combat-depth 6: world slow motion for `sec` s of real time (Reduce motion: never below 0.6x) */
  private slowFight(scale: number, sec: number): void {
    this.fightSlowK = this.reduceMotion ? Math.max(0.6, scale) : scale
    this.fightSlowT = sec
  }

  // combat-depth 5: which Balance bar a fighter has
  private balanceKind(f: Fighter): BalanceKind {
    if (f.role === 'player') return this.mode.id === 'stand' ? 'hero' : 'captain'
    if (this.rival && this.rival.f === f) return 'rival' // combat-depth 32
    if (this.duelFoe === f) return 'captain' // combat-depth 35
    if ((this.labDummy && f.id === this.labDummy.id) || this.labDuel.has(f.id)) return 'captain'
    if (f.hero) return 'hero'
    if (f.legion === 'warlord') return 'warlord'
    if (f.legion === 'brute') return 'brute'
    if (f.cls === 'vanguard') return 'vanguard'
    return 'soldier'
  }

  /** combat-depth 5: the snapshot the runner's balance calls take */
  private balUnit(f: Fighter): { id: number; kind: BalanceKind; player: boolean } {
    return { id: f.id, kind: this.balanceKind(f), player: f.role === 'player' }
  }

  private kitHost(): KitHost {
    return {
      units: () => this.unitsNow(),
      foe: (a, b) => this.foe(a, b),
      hit: (victim, caster, damage, o) => {
        this.lastGuard = 'none'
        if (this.hitHordeUnit(victim, caster as Fighter, damage * this.mightFor(caster as Fighter, null, true), o.knock ?? 4, o.from ?? null, o.stun ?? 0)) return
        const v = victim as Fighter
        const c = caster as Fighter
        const strike = resist(v.faction, strikeFor(c.bendEl, damage, false))
        strike.knock = o.knock ?? 0
        strike.burn = o.burn ? Math.max(strike.burn, 1) * o.burn : 0
        strike.slow = o.slow && v.faction !== 'water' ? Math.max(strike.slow, 2.3) * o.slow : 0
        const wasIce = this.iceHit // combat-depth 18: Water's ice moves Chill
        if (o.ice) this.iceHit = true
        this.mightOn++
        this.hurtFighter(v, c, strike, o.from ?? null, !!o.unblockable)
        this.mightOn--
        this.iceHit = wasIce
        if (!v.alive) return
        if (o.stun) v.stunT = Math.max(v.stunT, o.stun * this.kitStunK(v, c))
        if (o.launch) launchUp(v.mv, o.launch)
      },
      heal: (c, n) => {
        const f = c as Fighter
        f.hp = Math.min(f.maxHp, f.hp + n)
      },
      push: (c, vx, vz) => {
        const f = c as Fighter
        f.kx += vx
        f.kz += vz
      },
      shake: (x, z, k) => this.earthShake(x, z, k),
      far: (x, z) => this.airFar(x, z),
      glance: (obj, el, x, y, z, vx, vz, victim, done) => this.glanceOff(obj, el, x, y, z, vx, vz, victim, done),
      pressGrass: (x, z, k) => this.world.pressGrass(x, z, k),
      spike: (x, z, size) => this.sig.spike(x, z, size),
      stunK: (v, c) => this.kitStunK(v as Fighter, c as Fighter),
      redirect: (v, c) => this.lightningRedirect(v as Fighter, c as Fighter), // combat-depth 21
    }
  }

  /** combat-depth 21: a Lightning reaching `v` (D7): caught in the air by anyone; on the ground by a Fire fighter who
   * pressed heavy as it struck (the player; a Fire bot captain at its skill's chance), or a shogun bot sometimes. */
  private lightningRedirect(v: Fighter, c: Fighter): { to: Fighter | null; damage: number } | undefined {
    if (!this.depth || !v.alive || 'hordeI' in v || !this.foe(v.faction, c.faction)) return undefined
    const airborne = !v.mv.grounded && v.mv.y > 0.3
    const sinceHeavy = v.role === 'player' ? this.matchTime - this.heavyPressAt : (this.isBotCaptain(v) && v.bendEl === 'fire' && Math.random() < BOT_COMBAT[this.skillName(v)].perfectParry ? 0 : 99)
    const shogun = v.role !== 'player' && isExpert(this.levelOf(v))
    if (!canRedirect(airborne, sinceHeavy, v.bendEl, shogun, Math.random())) return undefined
    const foes = this.fighters.filter((o) => o.alive && this.foe(o.faction, v.faction))
    // the bolt goes back the way it came: aim along catcher -> caster (the catcher may be facing anywhere mid-jump)
    const back = Math.hypot(c.x - v.x, c.z - v.z) || 1
    const i = redirectTarget((c.x - v.x) / back, (c.z - v.z) / back, foes.map((o) => ({ dx: o.x - v.x, dz: o.z - v.z })))
    const to = i >= 0 ? foes[i] : null
    this.fight.event('redirect', v.id, to?.id ?? -1)
    if (this.labOn) this.labLog('redirect', v, to, { note: to ? 'bolt back' : 'thrown off' })
    if (!this.airFar(v.x, v.z)) this.words.show('REDIRECT', 0xcfe8ff, v.x, heightAt(v.x, v.z) + v.mv.y + 2.5, v.z)
    return { to, damage: KIT.lightning.damage * REDIRECT.damage }
  }

  /** A bot's stun or freeze on the player is shorter (BOT_KIT.onPlayer); everything else in full. */
  private kitStunK(v: Fighter, c: Fighter): number {
    return v.role === 'player' && c.role !== 'player' ? BOT_KIT.onPlayer : 1
  }

  /** Double jump, then Punch: dive to the ground (8.9). The burst comes when you land (`stepPlayerMove`). */
  private startPound(f: Fighter): void {
    if (f.role === 'player') this.jumpMade.pounds++
    this.pounding = true
    this.poundT = 0
    this.shotHold = null
    f.combo = makeCombo()
    f.mv.vx = 0
    f.mv.vz = 0
    f.mv.vy = poundSpeed(0, KIT.pound.dive)
    f.yaw = this.camYaw
    f.cast = TECH.clip.quake
    f.castLead = TECH.lead.quake
    f.castFaceT = 0.7
    this.audio.elementCues(ELEMENT_SFX[f.bendEl].air.cast, 0.8)
  }

  /** The Harmonist takes move `i` of the Swap cycle: its element becomes the one the captain bends with. */
  private useHarmony(p: Fighter, i: number): void {
    const m = harmonyMove(i)
    this.harmonyI = i
    if (m.el !== p.bendEl) {
      this.harmonySince = 0
      this.harmonyUsed = false
      // a combo started in one element does not finish in another
      if (p.role === 'player') p.combo = makeCombo()
    }
    p.bendEl = m.el
    this.slot = m.slot
  }

  /** Energy for a move: more for the Harmonist, except the first move in flow after a switch. */
  private moveEnergy(base: number): number {
    if (this.empowerArm) return 0 // combat-depth 24: an Empowered move is free
    const pa = this.awaken.size > 0 ? this.player() : undefined
    // Tim 13 Dec: the element bar lasts longer (element-might.ts)
    if (pa && this.awakened(pa)) return moveCost(base, this.harmonist, inFlow(this.harmonySince, this.harmonyUsed)) * AWAKEN.energy * MIGHT.energy.cost // combat-depth 26
    return moveCost(base, this.harmonist, inFlow(this.harmonySince, this.harmonyUsed)) * MIGHT.energy.cost
  }

  private spendMove(base: number): void {
    if (this.empowerArm) {
      // combat-depth 24: the move started: it is Empowered (one Surge segment, no Energy)
      this.empowerArm = false
      this.useEmpower()
      return
    }
    this.spendEnergy(this.moveEnergy(base))
    this.harmonyUsed = true
  }

  // ---------------- Element techniques (MASTER_PLAN 8.5) ----------------

  /** The game side of the techniques: who is there, who is a foe, and how a blow lands. */
  private techHost(): ConstructorParameters<typeof TechniqueRunner>[1] {
    return {
      units: () => this.unitsNow(),
      foe: (a, b) => this.foe(a, b),
      hit: (victim, caster, damage, o) => {
        this.lastGuard = 'none'
        if (this.hitHordeUnit(victim, caster as Fighter, damage * this.mightFor(caster as Fighter, null, true), o.knock ?? 4, o.from ?? null, 0)) return
        const v = victim as Fighter
        const c = caster as Fighter
        const strike = resist(v.faction, strikeFor(c.bendEl, damage, false))
        if (o.knock !== undefined) strike.knock = o.knock
        strike.burn = Math.max(c.bendEl === 'fire' ? strike.burn : 0, o.burn ?? 0)
        if (o.slow !== undefined) strike.slow = Math.max(v.faction === 'water' ? 0 : o.slow, 0)
        const wasIce = this.iceHit // combat-depth 18: Water's ice moves Chill
        if (o.ice) this.iceHit = true
        this.mightOn++
        this.hurtFighter(v, c, strike, o.from ?? null, !!o.unblockable)
        this.mightOn--
        this.iceHit = wasIce
      },
      hitStructures: (caster, x, z, r, damage) => {
        const c = caster as Fighter
        let any = false
        for (const st of this.structures) {
          if (!st.alive || !this.foe(st.faction, c.faction)) continue
          const sp = this.structSpot(st, x, z)
          if (Math.hypot(sp.x - x, sp.z - z) > st.radius + r) continue
          this.withDamage(c, damage / Math.max(1, c.damage), () => this.hurtStructure(st, c))
          any = true
        }
        return any
      },
      launch: (victim, speed) => {
        if (!('hordeI' in victim)) launchUp((victim as Fighter).mv, speed)
      },
      shake: (x, z, k) => this.earthShake(x, z, k),
      far: (x, z) => this.airFar(x, z),
      glance: (obj, el, x, y, z, vx, vz, victim, done) => this.glanceOff(obj, el, x, y, z, vx, vz, victim, done),
      pressGrass: (x, z, k) => this.world.pressGrass(x, z, k),
    }
  }

  /**
   * A move kit / technique / Storm blow on a horde stand-in (10.7): it lands on the horde soldier. Returns false
   * for a real fighter.
   */
  private hitHordeUnit(victim: object, by: Fighter, damage: number, knock: number, from: { x: number; z: number } | null, stun: number): boolean {
    if (!('hordeI' in victim)) return false
    const h = this.horde
    const u = victim as HordeUnit
    if (!h || h.state[u.hordeI] >= H_DEAD) return true
    const src = from ?? by
    if (hurtHorde(h, u.hordeI, damage, src.x, src.z, Math.max(2, knock * 0.5))) {
      u.alive = false
      this.hordeFell(by, 1)
    } else {
      u.hp = h.hp[u.hordeI]
      if (stun > 0) h.stagger[u.hordeI] = Math.max(h.stagger[u.hordeI], stun)
    }
    return true
  }

  private startTechnique(slot: KitSlot): void {
    const p = this.player()
    if (!p) return
    const id: TechId | null = techFor(p.bendEl, slot)
    if (!id || !p.alive || this.phase !== 'play' || this.pendingArt || p.stunT > 0 || p.downT >= 0) return
    if (this.techBusy > 0 || this.energy < this.moveEnergy(TECH.cost[id])) {
      this.audio.deny()
      return
    }
    this.spendMove(TECH.cost[id])
    this.techBusy = TECH.busy[id]
    const yaw = this.camYaw
    p.yaw = yaw
    // the karate clip plays at its own pace, so the move goes off as the blow lands
    p.cast = TECH.clip[id]
    p.castLead = TECH.lead[id]
    p.castFaceT = TECH.busy[id] + 0.15
    recordEvent({ type: 'art_used', element: this.element })
    this.tech.start(p as TechUnit, id, yaw)
    this.warnSwing(p, TECH.lead[id] + 0.15, 14, 0.5)
  }

  private spendEnergy(n: number): void {
    this.energy = Math.max(0, this.energy - n)
    this.energyIdle = 0
  }

  private startSignature(): void {
    const p = this.player()
    if (!p?.alive || this.phase !== 'play' || this.pendingArt || p.stunT > 0) return
    const id = p.bendEl
    if (this.energy < this.moveEnergy(sigCost(id)) || (id === 'water' && this.whipRun)) {
      this.audio.deny()
      return
    }
    const yaw = this.camYaw
    p.yaw = yaw
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    recordEvent({ type: 'art_used', element: this.element })
    if (id === 'fire') {
      this.flameOn = true
      this.harmonyUsed = true
      this.flameAcc = 0
      this.flameSfx = 0
      this.warnSwing(p, 0.25, SIGNATURE.flame.reach, SIGNATURE.flame.minDot - 0.1)
      return
    }
    this.spendMove(sigCost(id))
    p.castFaceT = 0.6
    if (id === 'water') {
      p.cast = SIG_CLIP.water
      p.castLead = SIGNATURE.whip.windup
      this.whipRun = { t: -SIGNATURE.whip.windup, hit: new Set(), prevTip: new THREE.Vector3(), has: false }
      this.audio.elementCues(ELEMENT_SFX.water.forward.cast)
      const g = heightAt(p.x, p.z)
      this.water.gather(p.x + fx * 0.6, g + p.mv.y + 1.3, p.z + fz * 0.6, SIGNATURE.whip.windup)
      this.warnSwing(p, SIGNATURE.whip.windup + 0.15, SIGNATURE.whip.reach, -0.2)
    } else if (id === 'earth') {
      p.cast = SIG_CLIP.earth
      p.castLead = SIGNATURE.fissure.stomp
      const foes = this.fighters.filter((o) => o.alive && this.foe(o.faction, p.faction))
      const aim = fissureAim(fx, fz, foes.map((o) => ({ dx: o.x - p.x, dz: o.z - p.z })))
      const target = aim.index >= 0 ? foes[aim.index] : null
      this.fissures.push({ x: p.x + aim.dirX * 0.8, z: p.z + aim.dirZ * 0.8, dirX: aim.dirX, dirZ: aim.dirZ, len: aim.len, t: -SIGNATURE.fissure.stomp, went: 0, laid: 0, target })
      this.audio.elementCues(ELEMENT_SFX.earth.neutral.cast)
    } else {
      p.cast = SIG_CLIP.air
      p.castLead = 0.15
      const g = heightAt(p.x, p.z)
      this.sig.tornado(p.x + fx * 2.6, p.z + fz * 2.6, yaw)
      this.air.ripple(p.x + fx * 2.6, g + 1.5, p.z + fz * 2.6, 'gust', 1)
      this.air.wave(p.x + fx * 2.6, p.z + fz * 2.6, 0.8)
      this.audio.element('air-cyclone', 1.2)
      this.audio.elementCues(ELEMENT_SFX.air.back.cast)
    }
  }

  private stepSignature(dt: number): void {
    this.energy = stepEnergy(this.energy, dt * MIGHT.energy.regen, this.energyIdle) // Tim 13 Dec: refills faster
    this.energyIdle += dt
    const p = this.player()
    this.stepFlame(p, dt)
    this.stepWhip(p, dt)
    this.stepFissures(dt)
    this.stepTornadoes(dt)
    this.techBusy = Math.max(0, this.techBusy - dt)
    this.harmonySince += dt
    this.tech.update(dt)
    this.kitBusy = Math.max(0, this.kitBusy - dt)
    this.stepShot(p, dt)
    this.kit.update(dt)
    if (this.depth) this.checkDodges() // combat-depth 7
    this.stepJuggles(dt) // combat-depth 13
    this.stepDrop(dt) // combat-depth 14
    this.stepBotHeavies(dt) // combat-depth 17
    this.stepUlt(dt) // combat-depth 25
    if (this.ends.length) this.stepEndings(dt) // combat-depth 28
    if (this.perils.length) this.stepPerils(dt) // combat-depth 31
    if (this.depth) this.stepRival(dt) // combat-depth 32
    if (this.sOff || this.sOffAfter) this.stepStandoff(dt) // combat-depth 34
    if (this.awaken.size || this.grey.size) this.stepAwakenings(dt) // combat-depth 26
    this.stepAwakenLooks(dt)
    this.stepGuardWalls(dt)
    this.charge.update(dt, (c) => isCharging((c as Fighter).mv))
    this.stepAuras(dt) // combat-depth 18
    this.stepReactions(dt) // combat-depth 19
    this.fight.depth = this.depth
    this.input.depthControls = this.depth
    this.fight.update(dt) // combat-depth 3
    // Harmony Storm (9.6): the orbit fires at the foe nearest the camera's line
    const was = this.storm.active
    this.camera.getWorldDirection(this.stormAim)
    const pitch = Math.asin(Math.max(-1, Math.min(1, this.stormAim.y)))
    const o = this.stormOwner
    const bot = !!o && o.role !== 'player'
    const sp = o ? Math.hypot(o.mv.vx, o.mv.vz) : 0
    const before = this.storm.phase
    const fire = (bot ? this.botStormFire : this.stormFire) && this.phase === 'play'
    this.storm.update(dt, fire, bot ? this.botStormYaw : this.camYaw, bot ? this.botStormPitch : pitch, sp)
    if (o && before === 'storm' && this.storm.phase === 'slam') this.stormSlamY = o.mv.y
    if (was && !this.storm.active) {
      if (o) this.stormLanded(o)
      this.stormOwner = null
    }
    this.stormZoom += ((this.storm.active && !bot ? 2.4 : 0) - this.stormZoom) * (1 - Math.exp(-2 * dt))
  }

  /** The camera's pitch (for aiming the storm's moves). */
  private stormPitch(): number {
    this.camera.getWorldDirection(this.stormAim)
    return Math.asin(Math.max(-1, Math.min(1, this.stormAim.y)))
  }

  // Harmony Storm (9.6): G / right stick click / the phone's Storm button. Calls the storm with a full
  // meter; in the storm it lands early.
  private toggleStorm(): void {
    const p = this.player()
    if (!this.harmonist || !p?.alive || this.phase !== 'play') return
    if (this.storm.active) {
      if (this.stormOwner === p) this.storm.end()
      return
    }
    if (!canStart(this.stormMeter, false) || p.downT >= 0) {
      this.audio.deny()
      this.hint(`Harmony Storm charges with kills · ${Math.floor(this.stormMeter * 100)}%`)
      this.hintT = 1.6
      return
    }
    this.stormMeter = 0
    this.pounding = false
    this.flameOn = false
    this.shotHold = null
    stopFlight(p.mv)
    cancelCharge(p.strike)
    cancelCombo(p.combo)
    p.swing = -1
    p.stunT = 0
    p.slam = null
    this.openBend?.rest(true) // the storm has moves of its own
    this.storm.start(p)
    this.stormOwner = p
    this.stormSlamY = 0
    this.music.stinger('storm')
    // both element buttons throw the air blast while it lasts
    el('btn-art').textContent = 'Volley'
    el('btn-art2').textContent = 'Air blast'
    el('btn-attack').textContent = 'Fire'
    document.body.classList.add('ebz-storm')
    if (!this.reduceMotion) this.stormSlowT = STORM.slowMo.time
    this.feel.addTrauma(0.55)
    this.audio.duck(0.9)
    this.audio.finisher(1.2)
    this.hint(window.matchMedia('(pointer: coarse)').matches
      ? 'Harmony Storm! Punch streams, Volley fires all, swipe up on Punch to dive, swipe up on Jump to rush.'
      : 'Harmony Storm! Punch streams · E volley · F blast · L comet dive · Q rush · K ward · G lands.')
    this.hintT = 3
  }

  // The hover in the storm: rise off the ground, fly where the stick points (x1.4), Jump climbs, and drop
  // with the landing slam at the end.
  private stormMove(f: Fighter, dt: number): void {
    const mv = f.mv
    f.stunT = 0
    f.downT = -1
    f.kx = 0
    f.kz = 0
    f.swing = -1
    f.slowT = 0
    cancelCharge(f.strike)
    dropGuard(f.grd)
    const ph = this.storm.phase
    const player = f.role === 'player'
    let wantX: number
    let wantZ: number
    let mag: number
    let str = 0
    let aimYaw: number
    if (player) {
      const fwd = this.input.forward
      str = this.input.strafe
      mag = Math.min(1, Math.hypot(fwd, str))
      const fx = Math.sin(this.camYaw)
      const fz = Math.cos(this.camYaw)
      const rx = -Math.cos(this.camYaw)
      const rz = Math.sin(this.camYaw)
      const top = ph === 'storm' ? f.speed * STORM.speedK * (this.input.sprint ? 1.25 : 1) : ph === 'rise' ? f.speed * 0.3 : 0
      wantX = (fx * fwd + rx * str) * top
      wantZ = (fz * fwd + rz * str) * top
      aimYaw = this.camYaw
    } else {
      // Kanade (9.7): hold 7-13 m off his target, stay near the Heartstone, fire at it, blast a crowd
      const dir = this.botStormAim(f, ph, dt)
      mag = Math.min(1, Math.hypot(dir.x, dir.z))
      const top = ph === 'storm' ? f.speed * STORM.speedK : ph === 'rise' ? f.speed * 0.3 : 0
      wantX = dir.x * top
      wantZ = dir.z * top
      aimYaw = this.botStormYaw
    }
    // the moves inside the storm (Tim 14 Dec): Gale Rush (dash), Comet Dive (heavy), Element Ward (block held)
    if (player && ph === 'storm') {
      if (this.edge.dash) {
        // along the stick, or straight ahead along the look
        const fx = Math.sin(this.camYaw)
        const fz = Math.cos(this.camYaw)
        const dx = mag > 0.2 ? wantX : fx
        const dz = mag > 0.2 ? wantZ : fz
        this.storm.rush(dx, dz)
      }
      const heavyEdge = this.input.heavy && !this.stormHeavyWas
      if (heavyEdge) this.storm.dive(this.camYaw, this.stormPitch())
      this.storm.ward(this.input.block)
    }
    this.stormHeavyWas = this.input.heavy
    const k = 1 - Math.exp(-5 * dt)
    mv.vx += (wantX - mv.vx) * k
    mv.vz += (wantZ - mv.vz) * k
    const rush = this.storm.rushing()
    const dive = this.storm.diving()
    if (dive) {
      // the Comet Dive carries him: down onto the spot, a beat on the ground, back up
      const slid = slideVelocity(f.x, f.z, (dive.x - f.x) / Math.max(dt, 1e-3), (dive.z - f.z) / Math.max(dt, 1e-3), f.radius, this.nearCircles(f.x, f.z))
      f.x += slid.vx * dt
      f.z += slid.vz * dt
      mv.vx = 0
      mv.vz = 0
    } else {
      const vx = mv.vx + (rush ? rush.vx : 0)
      const vz = mv.vz + (rush ? rush.vz : 0)
      const slid = slideVelocity(f.x, f.z, vx, vz, f.radius, this.nearCircles(f.x, f.z))
      f.x += slid.vx * dt
      f.z += slid.vz * dt
    }
    if (dive) mv.y = dive.h
    else if (ph === 'rise') mv.y = Math.max(mv.y, riseHeight(this.storm.t))
    else if (ph === 'storm') mv.y = hoverStep(mv.y, player && this.input.jumpHeld, dt)
    else if (ph === 'slam') {
      const u = Math.min(1, (this.storm.t - STORM.rise - STORM.time) / STORM.slam)
      mv.y = Math.max(0.02, this.stormSlamY * (1 - u * u))
    }
    mv.vy = 0
    mv.grounded = false
    mv.flying = false
    f.moving = mag
    f.lean = -str
    f.bob += dt * (2 + mag * 4)
    // he faces where he aims
    f.yaw = turnToward(f.yaw, aimYaw, dt, 10, 10)
    f.castFaceT = 0.2
    if (!player) return
    this.stormFire = this.input.attack && ph === 'storm'
    this.edge.jump = false
    this.edge.dodge = false
    this.edge.dash = false
    if (f.hp < f.maxHp && this.regenWait <= 0) f.hp = Math.min(f.maxHp, f.hp + STAT.regenPerSec * dt)
  }

  // The storm is over: he comes down on his feet in the slam's crater.
  private stormLanded(p: Fighter): void {
    p.mv.vy = -4
    p.mv.grounded = false
    // one who fell in the storm does not hang in the air
    if (!p.alive) p.mv.y = 0
    p.guard = Math.max(p.guard, 0.6)
    if (p.alive) this.music.stinger('slam')
    if (p.role !== 'player') {
      this.botStormFire = false
      this.botStormTarget = null
      return
    }
    this.openBend?.rest(false)
    this.stormFire = false
    el('btn-art').textContent = this.slotButton(this.slot)
    el('btn-art2').textContent = this.slotButton(this.slotB)
    el('btn-attack').textContent = 'Punch'
    document.body.classList.remove('ebz-storm')
    if (p.alive) this.feel.addTrauma(0.6)
    this.audio.finisher(1.4)
    this.audio.duck(0.8)
  }

  // Kanade (9.7): a full meter and a big fight round him (or the Heartstone low) and he calls the storm.
  private botStormThink(f: Fighter, dt: number): boolean {
    if (this.storm.active || !canStart(f.stormM, false) || f.downT >= 0 || this.phase !== 'play') return false
    this.botStormThinkT -= dt
    if (this.botStormThinkT > 0) return false
    this.botStormThinkT = STORM.bot.think
    let near = 0
    for (const o of this.fighters) if (o.alive && this.foe(o.faction, f.faction) && Math.hypot(o.x - f.x, o.z - f.z) < STORM.bot.near) near++
    const heart = this.stand ? this.coreState[this.element].hp / this.coreMax : 1
    if (!botWantsStorm(f.stormM, near, heart)) return false
    f.stormM = 0
    stopFlight(f.mv)
    cancelCharge(f.strike)
    cancelCombo(f.combo)
    f.swing = -1
    f.stunT = 0
    f.slam = null
    this.storm.start(f)
    this.stormOwner = f
    this.stormSlamY = 0
    this.botStormT = 0
    this.botStormTarget = null
    this.botStormFire = false
    this.botStormYaw = f.yaw
    this.botStormPitch = 0
    this.music.stinger('storm')
    this.announce(`${HEROES.harmonist.name} calls the Harmony Storm!`)
    return true
  }

  // Kanade in the storm (9.7): picks the nearest foe in reach, aims at it, says whether to fire and where to fly.
  private botStormAim(f: Fighter, ph: string | null, dt: number): { x: number; z: number } {
    this.botStormT -= dt
    const t0 = this.botStormTarget
    if (this.botStormT <= 0 || !t0?.alive) {
      this.botStormT = STORM.bot.retarget
      let best = STORM.range + 10
      let pick: Fighter | null = null
      let close = 0
      for (const o of this.fighters) {
        if (!o.alive || !this.foe(o.faction, f.faction)) continue
        const d = Math.hypot(o.x - f.x, o.z - f.z)
        if (d < STORM.bot.blastR) close++
        if (d < best) {
          best = d
          pick = o
        }
      }
      this.botStormTarget = pick
      if (ph === 'storm' && botStormBlasts(close)) this.storm.blast()
    }
    const t = this.botStormTarget
    const home = LAYOUTS[this.element]
    const hx = this.stand ? home.x : f.x
    const hz = this.stand ? home.z : f.z
    if (!t) {
      this.botStormFire = false
      return botStormSteer(f.x, f.z, null, null, hx, hz)
    }
    const dx = t.x - f.x
    const dz = t.z - f.z
    const d = Math.hypot(dx, dz)
    this.botStormYaw = Math.atan2(dx, dz)
    const my = heightAt(f.x, f.z) + f.mv.y + CHEST
    const ty = heightAt(t.x, t.z) + t.mv.y + 1
    this.botStormPitch = Math.atan2(ty - my, Math.max(0.5, d))
    this.botStormFire = ph === 'storm' && botStormFires(d)
    if (ph === 'storm' && this.botStormT === STORM.bot.retarget) {
      // Kanade uses the storm's moves too: a volley at a far target, a comet dive onto a crowd
      if (d < STORM.range * 0.7 && Math.random() < 0.5) this.storm.volley(this.botStormYaw, this.botStormPitch)
      let crowd = 0
      for (const o of this.fighters) if (o.alive && this.foe(o.faction, f.faction) && Math.hypot(o.x - t.x, o.z - t.z) < STORM.dive.r) crowd++
      if (crowd >= 4 && d < STORM.dive.reach) this.storm.dive(this.botStormYaw, this.botStormPitch)
    }
    return botStormSteer(f.x, f.z, t.x, t.z, hx, hz)
  }

  // Fire: a roaring cone of flame from both hands while the button is held.
  private stepFlame(p: Fighter | undefined, dt: number): void {
    if (!this.flameOn) return
    const f = SIGNATURE.flame
    if (!p || !p.alive || !this.input.ability || this.energy <= 0 || p.downT >= 0 || this.slot !== 'sig' || this.phase !== 'play') {
      this.flameOn = false
      return
    }
    this.spendEnergy(f.drain * dt * (this.harmonist ? HARMONY.costMul : 1) * MIGHT.energy.cost)
    p.yaw = this.camYaw
    p.castFaceT = 0.2
    const fx = Math.sin(p.yaw)
    const fz = Math.cos(p.yaw)
    const rx = -fz
    const rz = fx
    const g = heightAt(p.x, p.z)
    const nx = p.x + fx * 0.75
    const ny = g + p.mv.y + 1.3
    const nz = p.z + fz * 0.75
    // the flame: fast, spreading, cooling from white-yellow at the hands to red and smoke at its end
    const n = this.fire.count(f.perSec * dt)
    for (let i = 0; i < n; i++) {
      const sp = f.speed * (0.75 + Math.random() * 0.4)
      const side = (Math.random() - 0.5) * 2 * 0.42
      const up = (Math.random() - 0.35) * 0.3
      const life = (f.reach / sp) * (0.95 + Math.random() * 0.4)
      this.fx.jet(nx + rx * (Math.random() - 0.5) * 0.3, ny + (Math.random() - 0.5) * 0.2, nz + rz * (Math.random() - 0.5) * 0.3,
        (fx + rx * side) * sp, up * sp + 0.6, (fz + rz * side) * sp, life, 15 + Math.random() * 18, 0.06 + Math.random() * 0.14)
    }
    // a white-hot core right at the hands
    for (let i = 0; i < this.fire.count(30 * dt + 0.5); i++) this.fx.flame(nx, ny, nz, fx * 6, 0.3, fz * 6, 0.12, 10 + Math.random() * 4, 0)
    // smoke rolling off the end, embers falling out of it
    const ex = nx + fx * f.reach * 0.8
    const ez = nz + fz * f.reach * 0.8
    if (Math.random() < 14 * dt) this.smokeFx.smoke(ex + (Math.random() - 0.5) * 2, ny + 0.4, ez + (Math.random() - 0.5) * 2, fx * 2, 1.4, fz * 2, 1.6, 34, 0.45)
    if (Math.random() < 10 * dt) this.fx.emberFall(ex, ny, ez, fx * 3 + (Math.random() - 0.5) * 3, 1.5, fz * 3 + (Math.random() - 0.5) * 3, heightAt(ex, ez))
    // light, heat shimmer, scorched ground where it licks the grass
    this.fire.carry(this.flameKey, nx + fx * 3, ny, nz + fz * 3)
    this.fire.heat(nx + fx * 4.5, ny - 0.3, nz + fz * 4.5, 2.2, 2.2)
    if (Math.random() < 5 * dt) {
      const d = 3 + Math.random() * (f.reach - 3)
      const sx = nx + fx * d + rx * (Math.random() - 0.5) * d * 0.5
      const sz = nz + fz * d + rz * (Math.random() - 0.5) * d * 0.5
      if (ny - heightAt(sx, sz) < 2.2) this.fire.scorchAt(sx, sz, 0.9 + Math.random() * 0.6)
    }
    this.flameSfx -= dt
    if (this.flameSfx <= 0) {
      this.flameSfx = 0.3
      this.audio.elementCues(ELEMENT_SFX.fire.forward.cast, 0.7)
    }
    // damage in ticks to everyone in the cone (blockable from the front: the block stops the burn)
    this.flameAcc += dt
    const t = flameTicks(this.flameAcc)
    this.flameAcc = t.acc
    for (let k = 0; k < t.n; k++) {
      for (const o of this.fighters) {
        if (!o.alive || !this.foe(o.faction, p.faction)) continue
        if (Math.abs(heightAt(o.x, o.z) + o.mv.y + 1 - ny) > 2.2) continue
        if (!inFlame(o.x - nx, o.z - nz, fx, fz, o.radius)) continue
        const strike = resist(o.faction, strikeFor('fire', f.dps * f.tick, false))
        strike.burn = Math.max(strike.burn, f.burn)
        strike.knock = 1.5
        this.hurtFighter(o, p, strike)
      }
      for (const st of this.structures) {
        if (!st.alive || !this.foe(st.faction, p.faction)) continue
        const sp = this.structSpot(st, nx, nz)
        if (!inFlame(sp.x - nx, sp.z - nz, fx, fz, st.radius)) continue
        this.withDamage(p, (f.dps * f.tick) / Math.max(1, p.damage), () => this.hurtStructure(st, p))
      }
    }
  }

  // Water: a whip of water lashing right to left, pulling in and soaking whoever it catches.
  private stepWhip(p: Fighter | undefined, dt: number): void {
    const w = this.whipRun
    if (!w) return
    const W = SIGNATURE.whip
    if (!p || !p.alive) {
      this.whipRun = null
      this.sig.whipAt(0, 0, 0, 0, -1, this.whipTip)
      return
    }
    w.t += dt
    const g = heightAt(p.x, p.z)
    const fx = Math.sin(p.yaw)
    const fz = Math.cos(p.yaw)
    const hx = p.x + fx * 0.45 - fz * 0.25
    const hy = g + p.mv.y + 1.35
    const hz = p.z + fz * 0.45 + fx * 0.25
    if (w.t < 0) return
    this.sig.whipAt(hx, hy, hz, p.yaw, w.t, this.whipTip)
    if (w.t > W.time + 0.12) {
      this.whipRun = null
      this.sig.whipAt(0, 0, 0, 0, -1, this.whipTip)
      return
    }
    const tip = this.whipTip
    const inv = dt > 0 ? 1 / dt : 0
    const vx = w.has ? (tip.x - w.prevTip.x) * inv : 0
    const vy = w.has ? (tip.y - w.prevTip.y) * inv : 0
    const vz = w.has ? (tip.z - w.prevTip.z) * inv : 0
    w.prevTip.copy(tip)
    w.has = true
    // drops flung off the lashing tip, spray along the length, a wet line where it skims the ground
    const tg = heightAt(tip.x, tip.z)
    for (let i = 0; i < this.water.count(5); i++) {
      this.fx.droplet(tip.x, tip.y, tip.z, vx * 0.35 + (Math.random() - 0.5) * 2, vy * 0.35 + 1 + Math.random() * 2, vz * 0.35 + (Math.random() - 0.5) * 2, tg)
    }
    if (Math.random() < 30 * dt) {
      const q = this.sig.whipPointAt(0.3 + Math.random() * 0.7, this.cineAim)
      this.fx.spray(q.x, q.y, q.z, (Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2, 0.35, 8 + Math.random() * 6)
    }
    if (tip.y - tg < 0.9 && Math.random() < 12 * dt) this.water.wetAt(tip.x, tip.z, 1.1)
    const ang = whipAngle(w.t)
    if (ang === null) return
    for (const o of this.fighters) {
      if (!o.alive || !this.foe(o.faction, p.faction) || w.hit.has(o.id)) continue
      const dx = o.x - p.x
      const dz = o.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > W.reach + o.radius || d < 0.3) continue
      if (Math.abs(heightAt(o.x, o.z) + o.mv.y + 1 - hy) > 2) continue
      const foeAng = angleDiff(p.yaw, Math.atan2(dx, dz))
      if (Math.abs(angleDiff(foeAng, ang)) > W.width + o.radius / d) continue
      w.hit.add(o.id)
      const strike = resist(o.faction, strikeFor('water', W.damage, false))
      strike.knock = 0
      strike.slow = Math.max(strike.slow, W.slow)
      this.hurtFighter(o, p, strike)
      // the whip wraps and yanks them toward you
      o.kx -= (dx / d) * W.pull
      o.kz -= (dz / d) * W.pull
      const og = heightAt(o.x, o.z)
      this.water.splash(o.x, og + o.mv.y + 1.1, o.z, 0.8, og, false)
      this.feel.addTrauma(0.12)
    }
  }

  // Earth: the stomp, the crack racing along the ground, the spike bursting up under the foe.
  private stepFissures(dt: number): void {
    const F = SIGNATURE.fissure
    for (let i = this.fissures.length - 1; i >= 0; i--) {
      const c = this.fissures[i]
      const was = c.t
      c.t += dt
      if (c.t < 0) continue
      if (was < 0) {
        // the stomp
        const g = heightAt(c.x, c.z)
        this.earth.crater(c.x, c.z, 1.6)
        this.earth.dustBurst(c.x, c.z, EARTH.dust.small, 0.9, 0.9)
        this.earth.grit(c.x, g + 0.1, c.z, 8, 2.5, 3)
        this.earthShake(c.x, c.z, 0.25)
        this.audio.elementCues(ELEMENT_SFX.earth.back.cast, 0.8, { x: c.x, y: g, z: c.z })
      }
      // the crack's front runs on and bends after its foe if they move, splitting the ground,
      // throwing up dust and chips as it goes
      const tg = c.target?.alive ? c.target : null
      if (tg) {
        const want = Math.atan2(tg.x - c.x, tg.z - c.z)
        const h = steerTo(Math.atan2(c.dirX, c.dirZ), want, F.turn * dt)
        c.dirX = Math.sin(h)
        c.dirZ = Math.cos(h)
      }
      const yaw = Math.atan2(c.dirX, c.dirZ)
      const run = Math.min(F.speed * dt, F.range * 1.4 - c.went)
      c.x += c.dirX * run
      c.z += c.dirZ * run
      c.went += run
      while ((c.laid + 1) * F.step <= c.went) {
        c.laid++
        const back = c.went - c.laid * F.step
        const wob = Math.sin(c.laid * F.step * 1.7) * 0.25
        const x = c.x - c.dirX * back - c.dirZ * wob
        const z = c.z - c.dirZ * back + c.dirX * wob
        const g = heightAt(x, z)
        this.earth.crack(x, z, 1.5 + Math.random() * 0.5, yaw + (Math.random() - 0.5) * 0.5)
        this.earth.grit(x, g + 0.1, z, 2, 2, 3.5)
        if (c.laid % 2 === 0) this.earth.puff(x, g + 0.2, z, (Math.random() - 0.5) * 1.5, 0.8 + Math.random(), (Math.random() - 0.5) * 1.5, 0.8)
        if (c.laid % 3 === 0) this.earth.chunksAt(x, g + 0.1, z, 1, 0.1, 1.2, 3)
        this.world.pressGrass(x, z, 0.8)
      }
      const reached = tg ? Math.hypot(tg.x - c.x, tg.z - c.z) < 0.6 + tg.radius : c.went >= c.len
      if (!reached && c.went < F.range * 1.4) continue
      // the spike bursts up under the foe
      const x = c.x
      const z = c.z
      const g = heightAt(x, z)
      this.sig.spike(x, z)
      // a one-on-one: small spikes round the big one, out to where it really hits (F.radius), so the standing
      // shape shows the true danger area
      if (constructOn()) this.earth.spikes(x, z, 0.5, F.radius - 0.4, 4)
      this.earth.crater(x, z, 2.6)
      this.earth.chunksAt(x, g + 0.4, z, 10, 0.24, 4.5, 7)
      this.earth.dustBurst(x, z, EARTH.dust.big, 1.4, 1.2)
      this.earth.grit(x, g + 0.3, z, 16, 4, 6)
      this.earthShake(x, z, 0.4)
      this.audio.elementCues(ELEMENT_SFX.earth.air.land ?? ELEMENT_SFX.earth.neutral.cast, 1.2, { x, y: g, z })
      const p = this.player()
      if (p) {
        for (const o of this.fighters) {
          if (!o.alive || !this.foe(o.faction, p.faction)) continue
          if (Math.hypot(o.x - x, o.z - z) > F.radius + o.radius) continue
          const strike = resist(o.faction, strikeFor('earth', F.damage, false))
          strike.knock = 4
          this.hurtFighter(o, p, strike, null, true)
          if (o.alive) launchUp(o.mv, F.launch)
        }
      }
      this.fissures.splice(i, 1)
    }
  }

  // Air: tornadoes wander toward the nearest foe, pulling in, lifting and battering anyone caught.
  private stepTornadoes(dt: number): void {
    const T = SIGNATURE.tornado
    const list = this.sig.twisters
    const p = this.player()
    for (let i = list.length - 1; i >= 0; i--) {
      const tw: Twister = list[i]
      tw.age += dt
      if (tw.age >= T.life || !p) {
        list.splice(i, 1)
        continue
      }
      const level = tornadoLevel(tw.age)
      // chase the nearest foe in range
      let best: Fighter | null = null
      let bd: number = T.seek
      for (const o of this.fighters) {
        if (!o.alive || !this.foe(o.faction, p.faction)) continue
        const d = Math.hypot(o.x - tw.x, o.z - tw.z)
        if (d < bd) {
          bd = d
          best = o
        }
      }
      if (best) tw.heading = steerTo(tw.heading, Math.atan2(best.x - tw.x, best.z - tw.z), T.turn * dt)
      tw.x += Math.sin(tw.heading) * T.speed * dt
      tw.z += Math.cos(tw.heading) * T.speed * dt
      const g = heightAt(tw.x, tw.z)
      // pull, lift and damage below run wherever the camera is; only the looks are skipped far away
      if (!this.airFar(tw.x, tw.z)) this.twisterLooks(tw, g, level, dt)
      // pull and lift
      tw.acc += dt
      const tick = tw.acc >= T.tick
      if (tick) tw.acc -= T.tick
      for (const o of this.fighters) {
        if (!o.alive || !this.foe(o.faction, p.faction)) continue
        const dx = o.x - tw.x
        const dz = o.z - tw.z
        const d = Math.hypot(dx, dz) || 0.01
        const pull = tornadoPull(d) * level
        if (pull <= 0) continue
        // drawn inward and swung round
        o.kx += (-dx / d * T.pull + (dz / d) * T.pull * 0.6) * pull * dt * 4
        o.kz += (-dz / d * T.pull - (dx / d) * T.pull * 0.6) * pull * dt * 4
        if (d < T.radius + o.radius) {
          if (o.mv.grounded) launchUp(o.mv, T.lift * level)
          if (tick) {
            const strike = resist(o.faction, strikeFor('air', T.dps * T.tick, false))
            strike.knock = 1
            this.hurtFighter(o, p, strike, null, true)
          }
        }
      }
    }
  }

  // The tornado's looks: bent air, flattened grass, whirled dust and leaves, gust waves and sound.
  private twisterLooks(tw: Twister, g: number, level: number, dt: number): void {
    {
      // bent air round it, grass flattened under it, dust and leaves whirled up
      this.air.pocket(tw.x, g + 2.2, tw.z, 2.6, 0.9 * level)
      this.world.pressGrass(tw.x, tw.z, 1)
      for (let k = 0; k < this.air.count(3); k++) {
        const a = Math.random() * Math.PI * 2
        const r = 0.6 + Math.random() * 1.6
        const x = tw.x + Math.sin(a) * r
        const z = tw.z + Math.cos(a) * r
        // round the funnel (tangent) and a little inward
        const tx = Math.cos(a) * 7 - Math.sin(a) * 1.5
        const tz = -Math.sin(a) * 7 - Math.cos(a) * 1.5
        if (k % 2 === 0) this.air.dust(x, z, tx, tz, 1.2)
        else this.air.leaf(x, g + 0.3, z, tx, 4 + Math.random() * 4, tz)
      }
      if (Math.floor(tw.age / 0.6) !== Math.floor((tw.age - dt) / 0.6)) {
        this.air.wave(tw.x, tw.z, 0.5 * level)
        this.audio.elementCues(ELEMENT_SFX.air.neutral.cast, 0.6, { x: tw.x, y: g + 1, z: tw.z })
      }
    }
  }

  // The winning blow's close-up: the camera eases in toward where it happened, from the side it was
  // already on, and back out as the slow motion ends.
  private finishCamera(): void {
    if (this.finishT < 0) return
    const k = finishBlend(this.finishT, this.reduceMotion)
    if (k <= 0) return
    const b = this.lastBlow
    const f = REACT.finish
    const ox = this.camera.position.x - b.x
    const oz = this.camera.position.z - b.z
    const a = Math.atan2(ox, oz) + 0.5
    const cx = b.x + Math.sin(a) * f.dist
    const cz = b.z + Math.cos(a) * f.dist
    const cy = Math.max(b.y + f.height * 0.5, heightAt(cx, cz) + 0.8)
    const aim = this.cineAim.set(0, 0, -1).applyQuaternion(this.camera.quaternion).multiplyScalar(6).add(this.camera.position)
    aim.lerp(this.cineLook.set(b.x, b.y, b.z), k)
    this.camera.position.lerp(this.finishPos.set(cx, cy, cz), k)
    this.camera.lookAt(aim)
  }

  // The warlord's War Slam (9.4 extra): a slow wind-up under a violet ring, then his element's ground pound
  // and his element's Art. One slam at a time on the field.
  private startWarSlam(f: Fighter, dist: number): boolean {
    if (this.warSlam || this.phase !== 'play' || f.stunT > 0 || f.downT >= 0) return false
    let at = this.warSlamAt.get(f)
    if (at === undefined) {
      at = this.matchTime + WARLORD.slam.first
      this.warSlamAt.set(f, at)
    }
    if (!warlordSlams(this.matchTime >= at, dist)) return false
    this.warSlamAt.set(f, this.matchTime + WARLORD.slam.windup + warlordSlamWait(Math.random()))
    const W = WARLORD.slam
    this.warSlam = { f, t: W.windup }
    f.cast = this.motion.finisher(f.figure.anim, f.bendEl) ?? ART_CLIP[f.bendEl]
    f.castFaceT = W.windup + 0.2
    f.castLead = W.windup
    f.bendCd = W.windup + 0.4
    this.warnSwing(f, W.windup, W.reach, -1)
    this.artWindup(f, Math.sin(f.yaw), Math.cos(f.yaw))
    if (!this.airFar(f.x, f.z)) this.audio.elementCues(ART_SFX[f.bendEl], 1, { x: f.x, y: heightAt(f.x, f.z), z: f.z })
    return true
  }

  private stepWarSlam(dt: number): void {
    const p = this.warSlam
    const ring = this.warSlamMesh()
    if (!p) {
      ring.visible = false
      return
    }
    const f = p.f
    if (!f.alive || f.stunT > 0 || f.downT >= 0) {
      // knocked out of it: the slam is lost
      this.warSlam = null
      ring.visible = false
      return
    }
    p.t -= dt
    const W = WARLORD.slam
    ring.visible = true
    ring.position.set(f.x, heightAt(f.x, f.z) + 0.15, f.z)
    ring.scale.setScalar(W.reach)
    const mat = ring.material as THREE.MeshBasicMaterial
    mat.opacity = 0.65 * warnLevel(p.t, W.windup)
    if (p.t > 0) return
    this.warSlam = null
    ring.visible = false
    this.warSlams++
    const el = f.bendEl
    this.kit.pound(f, el, f.x, f.z)
    if (el === 'fire') this.castBurst(f, W.reach, 18, true)
    else if (el === 'water') this.castTide(f)
    else if (el === 'air') this.castGale(f, Math.sin(f.yaw), Math.cos(f.yaw))
    const p0 = this.player()
    if (p0?.alive && Math.hypot(p0.x - f.x, p0.z - f.z) < W.reach * 2) this.feel.addTrauma(0.35)
  }

  private warSlamMesh(): THREE.Mesh {
    if (!this.warSlamRing) {
      const geo = new THREE.RingGeometry(0.86, 1, 64)
      geo.rotateX(-Math.PI / 2)
      const mat = new THREE.MeshBasicMaterial({ color: LEGION.violet, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
      this.warSlamRing = new THREE.Mesh(geo, mat)
      this.warSlamRing.renderOrder = 4
      this.warSlamRing.visible = false
      this.scene.add(this.warSlamRing)
    }
    return this.warSlamRing
  }

  private castBulwark(player: Fighter, fx: number, fz: number): void {
    const standing = this.structures.filter((s) => s.art && s.alive && s.faction === player.faction)
    if (standing.length >= 2) standing[0].ttl = 0
    const x = player.x + fx * 2.5
    const z = player.z + fz * 2.5
    this.addStructure(player.faction, 'wall', x, z, false, true, player.yaw)
    if (player.faction === 'earth') {
      // the stone wall rises out of the ground in segments, middle first, with dust (MASTER_PLAN 6.3)
      const st = this.structures[this.structures.length - 1]
      const wall = stoneWall()
      // a one-on-one (construct-look.ts): the wall towers, 5.4 m long, and blocks along its whole length
      const kw = wide('bulwark')
      wall.scale.set(kw, tall('bulwark'), kw)
      const col = bulwarkCollider()
      st.radius = col.radius
      st.span = col.span
      wall.position.copy(st.mesh.position)
      wall.rotation.copy(st.mesh.rotation)
      this.disposeObject(st.mesh)
      this.scene.add(wall)
      st.mesh = wall
      this.risingWalls.push({ mesh: wall, t: 0 })
      this.updateRisingWalls(0)
      for (let i = 0; i < EARTH.wall.segments; i++) {
        const u = (i + 0.5) / EARTH.wall.segments - 0.5
        const wx = x + Math.cos(player.yaw) * u * 3.2 * kw
        const wz = z - Math.sin(player.yaw) * u * 3.2 * kw
        this.earth.dustBurst(wx, wz, 3, 0.6, 0.8)
        this.earth.grit(wx, heightAt(wx, wz) + 0.2, wz, 3, 2, 3)
      }
      this.earth.crack(x, z, 3.4 * kw, player.yaw + Math.PI / 2)
      this.earthShake(x, z, 0.18)
    } else {
      this.spawnPulse(x, z, player.faction, 2.2, 0.35)
      this.fx.cast('earth', x, z, player.yaw)
    }
  }

  private castBurst(player: Fighter, radius: number, damage: number, burn: boolean): void {
    this.spawnPulse(player.x, player.z, player.faction, radius, 0.45)
    this.fx.cast('fire', player.x, player.z, player.yaw)
    // the showpiece (MASTER_PLAN 6.5): a flame ring rolls out, a flash, a scorched ring and smoke
    const g = heightAt(player.x, player.z)
    this.fire.ring(player.x, player.z, g, 'ground', radius)
    this.fire.flash(player.x, g + 1, player.z, FIRE.light.flash)
    this.fire.scorchAt(player.x, player.z, radius * 0.5, true)
    for (let i = 0; i < this.fire.count(16); i++) {
      const a = Math.random() * Math.PI * 2
      this.smokeFx.smoke(player.x + Math.sin(a), g + 0.3, player.z + Math.cos(a), Math.sin(a) * 3.5, 0.8, Math.cos(a) * 3.5, 1.4, 30, 0.5)
    }
    for (const other of this.fighters) {
      if (!other.alive || !this.foe(other.faction, player.faction)) continue
      if (Math.hypot(other.x - player.x, other.z - player.z) > radius + other.radius) continue
      const strike = resist(other.faction, strikeFor('fire', damage, false))
      if (!burn) strike.burn = 0
      this.hurtFighter(other, player, strike)
    }
    this.hordeArea(player, player.x, player.z, radius, damage, 10)
    if (burn) this.audio.burn()
  }

  private castGale(player: Fighter, fx: number, fz: number): void {
    this.fx.cast('air', player.x, player.z, player.yaw)
    // the showpiece (MASTER_PLAN 6.5): a wall of bent air rolls forward, flattening the grass, with dust
    // and leaves blown ahead of it
    const g = heightAt(player.x, player.z)
    for (let i = 1; i <= 3; i++) {
      const x = player.x + fx * i * 2.2
      const z = player.z + fz * i * 2.2
      this.air.ripple(x, heightAt(x, z) + 1, z, 'gust', 1 - i * 0.2)
      this.air.wave(x, z, 0.8)
    }
    for (let i = 0; i < this.air.count(24); i++) {
      const side = (Math.random() - 0.5) * 4
      const x = player.x + fx * (1 + Math.random() * 3) - fz * side
      const z = player.z + fz * (1 + Math.random() * 3) + fx * side
      if (i % 2) this.air.dust(x, z, fx * 9, fz * 9, 1.2)
      else this.air.leaf(x, g + 0.4, z, fx * 10, 2 + Math.random() * 2, fz * 10)
    }
    const shape = ART_FX.air
    for (const other of this.fighters) {
      if (!other.alive || !this.foe(other.faction, player.faction)) continue
      const dx = other.x - player.x
      const dz = other.z - player.z
      if (!inArt(shape, dx, dz, fx, fz)) continue
      const strike = resist(other.faction, strikeFor('air', 12, false))
      strike.knock = 26
      this.hurtFighter(other, player, strike)
    }
    // the gale bowls the horde over in its shape
    const h = this.horde
    if (h && this.onBandSide(player)) {
      const got: number[] = []
      eachNear(h, player.x, player.z, ART_FX.air.reach + 1, (i) => {
        if (inArt(shape, h.x[i] - player.x, h.z[i] - player.z, fx, fz)) got.push(i)
      })
      let kills = 0
      for (const i of got) if (hurtHorde(h, i, 12 * this.mightFor(player, null, true), player.x, player.z, 18)) kills++
      this.hordeFell(player, kills)
    }
  }

  private castTide(player: Fighter): void {
    this.spawnPulse(player.x, player.z, player.faction, 5.4, 0.5)
    this.fx.cast('water', player.x, player.z, player.yaw)
    // the showpiece (MASTER_PLAN 6.5): a wave rolls out all round, pulling at their feet, and leaves the
    // ground wet
    this.water.wave(player.x, player.z, player.yaw, 'tidal', ART_FX.water.reach)
    this.world.ripple(player.x, player.z, RIPPLES.shot * 2)
    for (const other of this.fighters) {
      if (!other.alive || !this.foe(other.faction, player.faction)) continue
      if (Math.hypot(other.x - player.x, other.z - player.z) > 5.6 + other.radius) continue
      const strike = resist(other.faction, strikeFor('water', 10, false))
      strike.slow = Math.max(strike.slow, 3.4)
      this.hurtFighter(other, player, strike)
    }
    this.hordeArea(player, player.x, player.z, 5.6, 10, 9)
  }

  private spawnPulse(x: number, z: number, faction: ElementId, grow: number, max: number): void {
    const pulse = this.pulses.find((item) => item.life <= 0)
    if (!pulse) return
    pulse.life = max
    pulse.max = max
    pulse.grow = grow
    pulse.mesh.visible = true
    pulse.mesh.position.set(x, heightAt(x, z) + 0.12, z)
    pulse.mesh.scale.setScalar(0.4)
    const mat = pulse.mesh.material as THREE.MeshBasicMaterial
    mat.color.setHex(ELEMENTS[faction].accent)
    mat.opacity = 0.55
  }

  private updatePulses(dt: number): void {
    for (const pulse of this.pulses) {
      if (pulse.life <= 0) continue
      pulse.life -= dt
      const k = 1 - Math.max(0, pulse.life) / pulse.max
      pulse.mesh.scale.setScalar(0.35 + k * pulse.grow)
      const mat = pulse.mesh.material as THREE.MeshBasicMaterial
      mat.opacity = Math.max(0, pulse.life / pulse.max) * 0.6
      if (pulse.life <= 0) pulse.mesh.visible = false
    }
  }

  private expireArt(dt: number): void {
    for (let i = this.structures.length - 1; i >= 0; i--) {
      const structure = this.structures[i]
      if (!structure.art) continue
      if (structure.alive) structure.ttl -= dt
      if (structure.alive && structure.ttl > 0) continue
      if (structure.faction === 'earth' && structure.kind === 'wall' && structure.alive) {
        // the stone wall crumbles back into rubble and dust (MASTER_PLAN 6.3)
        const g = heightAt(structure.x, structure.z)
        this.earth.chunksAt(structure.x, g + 0.8, structure.z, 8, 0.32, 2, 2)
        this.earth.dustBurst(structure.x, structure.z, EARTH.dust.medium, 1.2)
      }
      this.risingWalls = this.risingWalls.filter((w) => w.mesh !== structure.mesh)
      this.disposeObject(structure.mesh)
      this.structures.splice(i, 1)
    }
  }

  // Towers (MASTER_PLAN 5.3): each element's tower type winds up (crystal glow, sound, and a landing ring for
  // lobs) and then fires where its target is heading. Shots do not home in, so they can be dodged.
  private updateTowers(dt: number): void {
    for (const s of this.structures) {
      if (s.kind !== 'tower') continue
      if (!s.alive) {
        this.dropMark(s)
        continue
      }
      s.flash = Math.max(0, s.flash - dt)
      const type = TOWERS[s.faction]
      let target = s.tw.phase === 'windup' ? this.fighters.find((f) => f.id === s.tgt && f.alive) ?? null : null
      if (target && Math.hypot(target.x - s.x, target.z - s.z) > type.range + 3) target = null
      if (!target && s.tw.phase !== 'windup') target = this.nearestFighterNear(s.faction, s.x, s.z, type.range)
      const ev = stepTower(s.tw, type, dt, !!target)
      if (ev === 'start' && target) {
        s.tgt = target.id
        this.audio.element(type.sfx.windup, 0.55, this.towerSpot(s))
      }
      if (target && s.tw.phase !== 'idle') {
        // keep the aim on the target while winding up; it locks when the shot leaves
        const v = this.groundVel(target)
        const aim = leadAim(s.x, s.z, target.x, target.z, v.x, v.z, type.speed, type.lead)
        s.aimX = aim.x
        s.aimZ = aim.z
        if (type.shot === 'lob' && s.tw.phase === 'windup') this.showMark(s, type.splash, windupGlow(s.tw, type))
      }
      if (ev === 'cancel') this.dropMark(s)
      if (ev === 'fire' && target) {
        s.flash = 0.12
        this.fireShot(s, target)
      }
    }
    for (const m of this.towerMarks) {
      if (m.fade <= 0) continue
      m.fade -= dt
      const mat = m.mesh.material as THREE.MeshBasicMaterial
      mat.opacity = Math.max(0, m.fade) * 1.4
      if (m.fade <= 0) m.mesh.visible = false
    }
  }

  private towerSpot(s: Structure): SoundSpot {
    return { x: s.x, y: heightAt(s.x, s.z) + 3, z: s.z }
  }

  /** A fighter's velocity over the ground (the player's and bots' moves, plus knockback). */
  private groundVel(f: Fighter): { x: number; z: number } {
    return { x: f.mv.vx + f.kx, z: f.mv.vz + f.kz }
  }

  private showMark(s: Structure, radius: number, glow: number): void {
    if (s.mark < 0) {
      const free = this.towerMarks.findIndex((m) => !m.mesh.visible)
      if (free < 0) return
      s.mark = free
      const m = this.towerMarks[free]
      m.shot = -1
      m.fade = 0
      ;(m.mesh.material as THREE.MeshBasicMaterial).color.setHex(ELEMENTS[s.faction].accent)
      m.mesh.visible = true
    }
    const m = this.towerMarks[s.mark]
    m.mesh.position.set(s.aimX, surfaceAt(s.aimX, s.aimZ) + 0.09, s.aimZ)
    m.mesh.scale.setScalar(radius * (1.15 - 0.15 * glow))
    ;(m.mesh.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.6 * glow
  }

  private dropMark(s: Structure): void {
    if (s.mark < 0) return
    this.towerMarks[s.mark].fade = 0.35
    s.mark = -1
  }

  private fireShot(tower: Structure, target: Fighter): void {
    const i = this.shots.findIndex((s) => !s.alive)
    if (i < 0) {
      this.dropMark(tower)
      return
    }
    const shot = this.shots[i]
    const type = TOWERS[tower.faction]
    shot.alive = true
    shot.faction = tower.faction
    shot.targetId = target.id
    shot.x = tower.x
    shot.y = heightAt(tower.x, tower.z) + 3.1
    shot.z = tower.z
    shot.lob = type.shot === 'lob'
    shot.mark = -1
    shot.power = tower.starter ? STARTER_DAMAGE : 1
    const ty = heightAt(tower.aimX, tower.aimZ) + (shot.lob ? 0 : target.mv.y + 1.1)
    if (shot.lob) {
      const v = lobVelocity(shot.x, shot.y, shot.z, tower.aimX, ty, tower.aimZ, type.speed)
      shot.vx = v.vx
      shot.vy = v.vy
      shot.vz = v.vz
      shot.life = v.time + 1
      if (tower.mark >= 0) {
        // the ring stays on the landing spot until the shot gets there
        shot.mark = tower.mark
        this.towerMarks[tower.mark].shot = i
        const m = this.towerMarks[tower.mark]
        m.mesh.position.set(tower.aimX, surfaceAt(tower.aimX, tower.aimZ) + 0.09, tower.aimZ)
        ;(m.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85
        tower.mark = -1
      }
    } else {
      const dx = tower.aimX - shot.x
      const dy = ty - shot.y
      const dz = tower.aimZ - shot.z
      const len = Math.hypot(dx, dy, dz) || 1
      shot.vx = (dx / len) * type.speed
      shot.vy = (dy / len) * type.speed
      shot.vz = (dz / len) * type.speed
      shot.life = type.life
    }
    shot.mesh.visible = true
    shot.mesh.scale.setScalar(type.size)
    const mat = shot.mesh.material as THREE.MeshBasicMaterial
    mat.color.setHex(ELEMENTS[tower.faction].accent)
    shot.mesh.position.set(shot.x, shot.y, shot.z)
    this.audio.element(type.sfx.fire, 0.5, this.towerSpot(tower))
  }

  private towerStrike(faction: ElementId, share: number) {
    const type = TOWERS[faction]
    const strike = strikeFor(faction, type.damage * share, false)
    strike.burn *= type.burn
    strike.slow *= type.slow
    strike.knock *= type.knock
    return strike
  }

  private endShot(shot: Shot): void {
    shot.alive = false
    shot.mesh.visible = false
    if (shot.mark >= 0) {
      const m = this.towerMarks[shot.mark]
      m.shot = -1
      m.fade = 0.3
      shot.mark = -1
    }
  }

  private updateShots(dt: number): void {
    for (const shot of this.shots) {
      if (!shot.alive) continue
      const type = TOWERS[shot.faction]
      const owner = this.fighters.find((f) => f.role === 'player' && f.faction === shot.faction) ?? null
      if (shot.lob) shot.vy -= LOB_G * dt
      shot.x += shot.vx * dt
      shot.y += shot.vy * dt
      shot.z += shot.vz * dt
      shot.life -= dt
      shot.mesh.position.set(shot.x, shot.y, shot.z)
      if (Math.random() < 0.5) this.fx.trail(shot.faction, shot.x, shot.y, shot.z, shot.vx * 0.1, shot.vy * 0.1, shot.vz * 0.1)
      const ground = heightAt(shot.x, shot.z)
      if (shot.lob) {
        if (shot.y > ground && shot.life > 0) continue
        // burst: everyone of the other sides in the ring is hit, more in the middle
        for (const f of this.fighters) {
          if (!f.alive || !this.foe(f.faction, shot.faction) || f.mv.y > 2.2) continue
          const share = splashShare(Math.hypot(f.x - shot.x, f.z - shot.z), type.splash + f.radius)
          if (share <= 0) continue
          this.hurtFighter(f, owner, resist(f.faction, this.towerStrike(shot.faction, share * shot.power)), shot)
        }
        this.spawnPulse(shot.x, shot.z, shot.faction, type.splash * 1.4, 0.4)
        this.fx.hit(shot.x, ground + 0.4, shot.z, ELEMENTS[shot.faction].accent)
        this.audio.element(type.sfx.land, 0.7, { x: shot.x, y: ground + 0.5, z: shot.z })
        this.endShot(shot)
        continue
      }
      // bolt: the first foe it touches
      let hit: Fighter | null = null
      for (const f of this.fighters) {
        if (!f.alive || !this.foe(f.faction, shot.faction)) continue
        const fy = heightAt(f.x, f.z) + f.mv.y + 1.05
        if (Math.hypot(f.x - shot.x, f.z - shot.z) < f.radius + type.splash && Math.abs(shot.y - fy) < 1.3) {
          hit = f
          break
        }
      }
      if (hit) {
        this.hurtFighter(hit, owner, resist(hit.faction, this.towerStrike(shot.faction, shot.power)), shot)
        this.audio.element(type.sfx.land, 0.45, this.soundAt(hit))
        this.endShot(shot)
        continue
      }
      if (shot.life <= 0 || shot.y < ground) this.endShot(shot)
    }
  }

  private popup(x: number, y: number, z: number, amount: number, faction: ElementId, toPlayer = false): void {
    const p = this.player()
    if (!toPlayer && p && Math.hypot(x - p.x, z - p.z) > 24) return
    this.combat.damage(x, y, z, Math.max(1, Math.round(amount)), faction, { toPlayer })
  }

  /** A place in the world on the page (one object, used again each time). */
  private readonly onPage = (x: number, y: number, z: number): { sx: number; sy: number; visible: boolean } => {
    const v = this.projVec.set(x, y, z).project(this.camera)
    const out = this.projOut
    out.sx = (v.x * 0.5 + 0.5) * this.sizeW
    out.sy = (-v.y * 0.5 + 0.5) * this.sizeH
    out.visible = v.z >= -1 && v.z <= 1
    return out
  }

  private updateCamera(dt: number, look: { dx: number; dy: number; wheel: number }, raw = dt): void {
    if (this.phase === 'play' || this.phase === 'ending') {
      // Moving the mouse / finger right turns the view right (yaw decreases toward screen-right).
      this.lookYaw -= look.dx * 0.0026
      this.lookPitch -= look.dy * 0.0022
      // (on real time: a look is as quick in slow motion as ever)
      const turn = lookStep(this.lookYaw, raw)
      const tip = lookStep(this.lookPitch, raw)
      this.lookYaw -= turn
      this.lookPitch -= tip
      this.camYaw += turn
      this.camPitch = clamp(this.camPitch + tip, 0.22, 1.05)
      this.camDist = clamp(this.camDist + look.wheel * 0.006, this.camMin, 12.5)
    }
    // Camera feel (2.8): ease back at a sprint and in flight, frame a nearby foe in a fight.
    const p = this.player()
    const fwdX = Math.sin(this.camYaw)
    const fwdZ = Math.cos(this.camYaw)
    // Step 39: locked on (and not sprinting free), swing round to keep both in frame unless looking by hand
    this.handLookT = Math.abs(look.dx) + Math.abs(look.dy) > 0.5 ? 0 : this.handLookT + dt
    // one on one: always the two of them, side by side in the picture
    const bends = !!this.bending?.on && !this.myStorm
    const pair = bends && p?.alive && this.duelFoe?.alive ? this.duelFoe : null
    const lock = pair ?? (p && p.alive && this.stance.on ? this.strafeLock : null)
    if (lock && p && this.phase === 'play' && this.handLookT > LOCK_CAM.handPause && !(pair && this.input.lookTouching)) {
      // (Trial 2: slower when the two are on top of each other, or it would whip round as they pass)
      const k = pair ? turnShare(Math.hypot(lock.x - p.x, lock.z - p.z)) : 1
      ;[this.camYaw, this.swingV] = lockSwing(this.camYaw, this.swingV, Math.atan2(lock.x - p.x, lock.z - p.z) + (pair ? BEND_CAM.turn + PORTRAIT.turn * this.upright - LOCK_CAM.offset : 0), dt, this.reduceMotion, k)
    } else this.swingV = 0
    const over = pair && p && this.bending!.covered(p.x, p.z, pair.x, pair.z) ? BEND_CAM.over : 0
    this.bendLift += (over - this.bendLift) * (1 - Math.exp(-BEND_CAM.ease * dt))
    // Step 50: running and leaving the look area alone, the camera eases behind the run (setting Camera follow)
    const run = p && p.alive && !lock && !p.mv.flying ? Math.hypot(p.mv.vx, p.mv.vz) : 0
    if (p && run > 0 && this.phase === 'play' && !this.input.lookTouching && !this.reduceMotion) {
      this.camYaw = recenterYaw(this.camYaw, Math.atan2(p.mv.vx, p.mv.vz), this.handLookT, run, this.camAssist, dt)
    }
    // ... and aims a little ahead of where you run
    const [ax, az] = p && run > 0 && this.phase === 'play' ? lookAhead(p.mv.vx, p.mv.vz) : [0, 0]
    const ak = 1 - Math.exp(-RECENTER.aheadEase * dt)
    this.aheadX += (ax - this.aheadX) * ak
    this.aheadZ += (az - this.aheadZ) * ak
    this.placeLockMark(pair ? null : lock, dt)
    let foe = lock ?? (p && p.alive ? this.nearestFighterNear(p.faction, p.x, p.z, CAMERA.frameRange) : null)
    if (!lock && p?.alive) {
      const had = this.framed >= 0 && this.framed !== foe?.id ? this.fighters.find((f) => f.id === this.framed && f.alive && this.foe(f.faction, p.faction)) : undefined
      const far = (f: Fighter) => Math.hypot(f.x - p.x, f.z - p.z)
      if (had && frameFoe(had.id, far(had), foe?.id ?? -1, foe ? far(foe) : Infinity) === had.id) foe = had
    }
    this.framed = foe?.id ?? -1
    stepCamFeel(this.camFeel, dt, {
      locked: !!lock,
      speed: p && p.alive ? Math.hypot(p.mv.vx, p.mv.vz) : 0,
      flying: !!p?.mv.flying,
      foeX: foe && p ? foe.x - p.x : null,
      foeZ: foe && p ? foe.z - p.z : null,
      fwdX,
      fwdZ,
      reduceMotion: this.reduceMotion,
    })
    // (a hard blow narrows the view a touch as it pushes in: hit-feel.ts)
    const fov = this.camFeel.fov + this.fovAdd - this.feel.narrow + PORTRAIT.fov * this.upright
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
    }
    const walls = bends ? this.bending!.walls() : null
    if (bends && p?.alive) stepDuelCam(this.duelCam, p.x, heightAt(p.x, p.z) + p.mv.y * DUEL_CAM.leap, p.z, dt)
    else this.duelCam.on = false
    const dest = this.desiredCamera(dt)
    if (bends && p && walls && this.duelCam.on) {
      // a foe up in the air draws the aim up; a wall behind the player is looked over
      if (lock) dest.look.y += Math.max(0, lock.mv.y - p.mv.y) * DUEL_CAM.foeLeap * this.camFeel.frameW
      // looking over a wall from higher up it aims lower, so the player is not pushed out of the picture's foot
      dest.look.y -= this.bendLift * 2.4
      const c = this.duelCam
      const up = liftOver(c.x, c.y + 1.25, c.z, dest.pos.x, dest.pos.y, dest.pos.z, walls)
      c.lift += (up - c.lift) * (1 - Math.exp(-DUEL_CAM.liftEase * dt))
      dest.pos.y += c.lift
    }
    dest.pos.x += this.aheadX
    dest.pos.z += this.aheadZ
    dest.look.x += this.aheadX
    dest.look.z += this.aheadZ
    // a small lag behind the player, like a camera operator following
    this.camPos.lerp(dest.pos, 1 - Math.exp(-(bends ? DUEL_CAM.lag : CAMERA.lag) * Math.max(0.001, dt)))
    // ... but never into a wall, a tree or the ground on the way (no lag on these)
    const blockers = this.circles.length ? this.circles : this.world.colliders
    const out = p ? keepOut(p.x, p.z, this.camPos.x, this.camPos.z, blockers) : resolveCircle(this.camPos.x, this.camPos.z, REACH.pad, blockers, 1e6)
    this.camPos.x = out.x
    this.camPos.z = out.z
    if (p) this.camPos.y = Math.max(this.camPos.y, heightAt(p.x, p.z) + p.mv.y + overHead(Math.hypot(out.x - p.x, out.z - p.z)))
    const aim = dest.look
    this.camPos.y = Math.max(this.camPos.y, cameraFloor(aim.x, aim.y, aim.z, this.camPos.x, this.camPos.z, heightAt))
    if (walls) this.camPos.y = Math.max(this.camPos.y, outOfPosts(this.camPos.x, this.camPos.z, walls))
    this.camera.position.copy(this.camPos)
    // on an upright phone the player stays in the middle, whatever the lag, a foe or a run did to the aim
    if (p) this.keepCentred(p, aim)
    this.camera.lookAt(aim)
    // a big blow pushes it in (never so far that the player fills the picture)
    const push = Math.max(bends ? punchIn(this.feel.shaking, this.reduceMotion) : 0, this.feel.push)
    if (push > 0) this.camera.translateZ(-Math.min(push, Math.max(0, this.camera.position.distanceTo(aim) - 1.6)))
    const mid = this.cineFrom.copy(this.camera.position)
    this.artCamera(look)
    this.coreCamera(look, dt)
    this.ultCamera() // combat-depth 25
    this.finishCamera()
    if (p && mid.distanceToSquared(this.camera.position) > 1e-6) {
      // a filmed moment (an Art, an Ultimate, a core, the last blow) keeps clear of walls and ground like any other
      const c = this.camera.position
      const at = keepOut(p.x, p.z, c.x, c.z, blockers)
      c.set(at.x, Math.max(c.y, heightAt(at.x, at.z) + 0.5, heightAt(p.x, p.z) + p.mv.y + overHead(Math.hypot(at.x - p.x, at.z - p.z))), at.z)
    }
    if (this.camPin) {
      this.camera.position.copy(this.camPin.from)
      this.camera.lookAt(this.camPin.to)
    }
    // Step 51: the sight line to the player for the see-through hole (off for fixed test cameras and menus)
    const seeOn = p && p.alive && (!this.camPin || this.seeForce) && !this.seeOff && (this.phase === 'play' || this.phase === 'ending') ? 1 : 0
    SEE.on.value += (seeOn - SEE.on.value) * (1 - Math.exp(-SEE_THROUGH.ease * Math.max(dt, 1 / 60)))
    if (SEE.on.value < 0.01 && !seeOn) SEE.on.value = 0
    SEE.a.value.copy(this.camera.position)
    if (p) SEE.b.value.set(p.x, heightAt(p.x, p.z) + p.mv.y + 1.3, p.z)
    // The ear: the player's head for distance (so your own sounds are full), the camera's facing for left / right.
    const ear = this.player()
    if (ear) this.audio.setListener(ear.x, heightAt(ear.x, ear.z) + ear.mv.y + 1.6, ear.z, this.camYaw)
    else this.audio.setListener(this.camera.position.x, this.camera.position.y, this.camera.position.z, this.camYaw)
  }

  /** Step 39.2: the faint diamond over the lock-on target, in the player's element colour. */
  private placeLockMark(lock: Fighter | null, dt: number): void {
    const m = this.lockMark
    if (!lock) {
      m.position.y = -1e4
      return
    }
    const p = this.player()
    if (p) (m.material as THREE.MeshBasicMaterial).color.set(ELEMENTS[p.bendEl].accent)
    const top = 2.25 * (lock.figure.root.scale.y || 1)
    m.position.set(lock.x, heightAt(lock.x, lock.z) + lock.mv.y + top + Math.sin(this.matchTime * 3) * 0.05, lock.z)
    m.rotation.y += dt * 1.6
  }

  private readonly bodyMid = new THREE.Vector3()
  private keepCentred(p: Fighter, aim: THREE.Vector3): void {
    if (this.upright > 0) centreAim(this.camPos, aim, this.bodyMid.set(p.x, heightAt(p.x, p.z) + p.mv.y + PORTRAIT.middle, p.z), this.camera.fov, this.upright)
  }

  /** `dt` 0: a cut, wherever the walls let it be at once. */
  private desiredCamera(dt = 0): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const p = this.player()
    // (Trial 2 follows a point that trails the player on a spring: bending-cam.ts)
    const duel = this.bending?.on && this.duelCam.on ? this.duelCam : null
    const px = duel?.x ?? p?.x ?? 0
    const pz = duel?.z ?? p?.z ?? 0
    // Follow about half of a jump, so it stays in frame without the view bouncing; above 1.5 m
    // (bend-flight) follow all of the extra height so a flyer never leaves the frame.
    const ly = p?.mv.y ?? 0
    const py = duel ? duel.y : (p ? heightAt(p.x, p.z) : 0) + (ly < 1.5 ? ly * 0.5 : 0.75 + (ly - 1.5))
    const yaw = this.camYaw
    const up = this.upright
    const pitch = this.camPitch + this.bendLift + PORTRAIT.pitch * up
    const dist = (this.camDist * this.camScale + this.camFeel.zoom * (1 - (1 - PORTRAIT.zoom) * up) + this.stormZoom) * (1 + (PORTRAIT.back - 1) * up)
    const horiz = Math.cos(pitch) * dist
    // over the right shoulder
    const pair = !!duel
    const shoulder = (pair ? -BEND_CAM.side : CAMERA.shoulder) * (1 - up)
    let cx = px - Math.sin(yaw) * horiz + Math.cos(yaw) * shoulder
    let cz = pz - Math.cos(yaw) * horiz - Math.sin(yaw) * shoulder
    const blockers = this.circles.length ? this.circles : this.world.colliders
    const pulled = feelWalls(px, pz, cx, cz, blockers)
    const full = Math.hypot(cx - px, cz - pz) || 1
    // something in between draws it in; it eases out again (camera.ts REACH)
    this.camReach = dt > 0 ? stepReach(this.camReach, pulled, dt) : pulled
    if (pulled >= full - 1e-3 && this.camReach >= full - 0.05) this.camReach = 99 // (nothing in the way: the zoom's own pace)
    const reach = Math.min(full, this.camReach)
    const scale = reach / full
    cx = px + (cx - px) * scale
    cz = pz + (cz - pz) * scale
    // aim a little ahead of the player, and part of the way toward a foe in a fight
    const close = nearAim(reach, full)
    const fw = this.camFeel.frameW * close
    this.lookTarget.set(px + Math.sin(yaw) * 0.8 + this.camFeel.shiftX * fw, py + 1.25, pz + Math.cos(yaw) * 0.8 + this.camFeel.shiftZ * fw)
    if (pair) {
      // Trial 2: aimed past the player, so what flies between the two stays in sight
      this.lookTarget.x -= Math.cos(yaw) * BEND_CAM.side * close
      this.lookTarget.z += Math.sin(yaw) * BEND_CAM.side * close
    }
    // Keep the camera above the hills behind the player and the line of sight clear of them.
    const floor = cameraFloor(this.lookTarget.x, this.lookTarget.y, this.lookTarget.z, cx, cz, heightAt)
    this.desiredPos.set(cx, Math.max(floor, py + Math.max(0.85, 1.45 + Math.sin(pitch) * dist * scale + reachRise(reach, full))), cz)
    return { pos: this.desiredPos, look: this.lookTarget }
  }

  private snapCamera(): void {
    const dest = this.desiredCamera()
    this.camPos.copy(dest.pos)
    this.camera.position.copy(dest.pos)
    const p = this.player()
    if (p) this.keepCentred(p, dest.look)
    this.camera.lookAt(dest.look)
  }

  private visFrame = 0

  // Startup fix: a match used to freeze for a long time on iPhones while the captains were prepared and
  // their shaders compiled. On the menu, load every captain model (levels of detail build on background
  // threads), then draw one of each, full and at the crowd level, far below the map for a few frames so
  // the phone compiles those shaders before the match. Stops if a match starts first.
  /**
   * Every ahead-of-time compile (the menu warm-up, crowd, techniques, kit, storm) builds the shaders for drawing
   * into the effects' target, as the game really draws; compiled with the screen bound they came out as other
   * programs and were built again in the first seconds of a match (speed pass).
   */
  private compileIntoScene(): void {
    const r = this.renderer
    const post = this.post
    const into = <A extends unknown[], T>(fn: (...a: A) => T) => (...a: A): T => {
      const was = r.getRenderTarget()
      r.setRenderTarget(post.sceneTarget())
      try {
        return fn(...a)
      } finally {
        r.setRenderTarget(was)
      }
    }
    r.compile = into(r.compile.bind(r))
    // three's own compileAsync polls every material's program and throws when one was freed meanwhile (a map
    // switch or a lent captain's look mid-wait, 10.6); this one forgets a freed material instead
    r.compileAsync = (scene, camera, target = null) => {
      const mats = r.compile(scene, camera, target)
      return new Promise((resolve) => {
        const check = () => {
          for (const m of mats) {
            const prog = (r.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram
            if (!prog || prog.isReady()) mats.delete(m)
          }
          if (mats.size === 0) resolve(scene)
          else setTimeout(check, 10)
        }
        check()
      })
    }
  }

  private async warmCaptains(): Promise<void> {
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
    const frames = (n: number) => new Promise<void>((r) => {
      let k = 0
      const f = () => (++k >= n ? r() : requestAnimationFrame(f))
      requestAnimationFrame(f)
    })
    // It keeps going after Start (speed pass): a phone player who taps Start before it finishes used to stop
    // it, and every captain, soldier and move then compiled in the first seconds of the match, on the main
    // thread; the intro fly-over and the count give it a few more seconds, and anything left still beats a
    // freeze at its first use.
    const look = trialLook()
    try {
      // (the menu is under the loading screen on the first load: only without it does it need a moment to itself)
      await wait(loadingUp() ? 0 : 800)
      let k = 0
      for (const id of ORDER) {
        await preloadCaptain(id)
        this.warmAt('captains', ++k / 8)
        await wait(60)
      }
      void this.preloadBending(false)
      const group = new THREE.Group()
      group.position.set(0, -400, 0)
      const caps: Captain[] = []
      for (const id of ORDER) {
        const c = await loadCaptain(id)
        if (c) {
          group.add(c.root)
          caps.push(c)
        }
        this.warmAt('captains', ++k / 8)
        await frames(1)
      }
      this.warmAt('shaders', 0)
      this.scene.add(group)
      try {
        // compile in the background first (compileAsync), so the two drawn frames find the shaders ready
        // instead of freezing the menu while the driver links them
        for (const c of caps) c.lod.set(this.lodMin)
        await this.renderer.compileAsync(this.scene, this.camera)
        await frames(2)
        this.warmAt('shaders', 0.5)
        for (const c of caps) c.lod.set(CROWD_LEVEL)
        await this.renderer.compileAsync(this.scene, this.camera)
        await frames(2)
      } finally {
        this.scene.remove(group)
      }
      // and they are not thrown away: they start the pool lent to soldiers near the camera
      // (not if a match switched the captains' look meanwhile: Trial's people never join the plain pool)
      if (look !== trialLook()) caps.length = 0
      for (const c of caps) {
        c.root.removeFromParent()
        const free = this.capFree.get(c.id) ?? []
        free.push(c)
        this.capFree.set(c.id, free)
      }
      this.warmAt('moves', 0)
      // the element techniques' shapes (8.5): compiled now rather than on each move's first use
      await this.tech.vis.warm(this.renderer, this.scene, this.camera)
      this.warmAt('moves', 0.25)
      await this.kit.warm(this.renderer, this.camera)
      this.warmAt('moves', 0.4)
      await this.storm.vis.warm(this.renderer, this.scene, this.camera)
      this.warmAt('moves', 0.55)
      await this.awakenRun.warm(this.renderer, this.scene, this.camera)
      this.warmAt('moves', 0.7)
      await this.guardWalls.warm(this.renderer, this.scene, this.camera)
      await this.strikes.warm(this.renderer, this.scene, this.camera)
      await this.jumps.warm(this.renderer, this.scene, this.camera)
      await this.charge.warm(this.renderer, this.scene, this.camera)
      this.warmAt('moves', 0.8)
      await this.makeBending().warm(this.renderer, this.scene, this.camera)
      this.warmAt('moves', 0.9)
      // the siege tools' looks (10.9)
      if (!this.siegeVis) this.siegeVis = new SiegeVisuals(this.scene)
      await this.siegeVis.warm(this.renderer, this.scene, this.camera)
      // one on one (Duel, Trial) needs nothing past here: its match may start now (launch)
      this.warmMoves = true
      // Trial remembered: its own captains fetched and built now, so Start finds them ready
      if (trialPeople(this.rememberedMode() as ModeId)) void this.preloadTrial()
      if (trialPeople(this.rememberedMode() as ModeId)) void this.preloadBending(this.rememberedMode() === 'trial2')
      // the crowd (8.3): each element's soldier baked and its shaders compiled before Start (after the moves
      // since the loading screen: a one-on-one match never waits for it)
      k = 0
      for (const id of ORDER) {
        this.warmAt('crowd', k++ / 5)
        await this.crowd.prepare(id)
        await frames(1)
      }
      this.warmAt('crowd', 0.8)
      await this.crowd.warm(this.renderer, this.scene, this.camera)
      this.warmed = true
      this.warmAt('done', 0)
      // everybody's movements worked out a little at a time, behind the menu
      if (this.forged()) await this.motion.ready(ORDER.map((id) => this.motion.character(id, 'trial')), () => frames(1), 5)
      // and what the player's own fighter was dressed in last time
      const mine = this.setupPanel?.side ?? this.setupFor
      if (this.forged() && !isPlain(getDesign(mine))) {
        const outfit = this.motion.outfit(mine, getDesign(mine).outfit, 'trial')
        if (outfit) await this.motion.ready([outfit], () => frames(1), 5)
        await this.motion.gear(outfit ?? this.motion.character(mine, 'trial'), getDesign(mine))
      }
      if (this.wantsLegion()) await this.warmLegion()
    } catch {
      /* warming is only a head start */
      this.warmFailed = true
    }
  }

  // ---- the loading screen (Tim 16 Dec: load-plan.ts, loading-screen.ts) ----
  /** where the menu warm-up has got to (the boot screen's bar follows it) */
  private warmStage: 'captains' | 'shaders' | 'crowd' | 'moves' | 'done' = 'captains'
  private warmInner = 0
  private warmFailed = false
  /** the warm-up has compiled the moves (all one on one needs) */
  private warmMoves = false
  /** the match is set up behind the loading screen: drawn, but its clock does not run */
  private loadHold = false
  private holdFrames = 0
  private holdMs = 0
  private launching = false
  /** background compiles running (compileQuiet): frames are not drawn meanwhile */
  private compiling = 0
  /** hook `loadInfo()`: how the last loads went (seconds) */
  private loadLog: { kind: 'boot' | 'match'; mode?: string; map?: string; total: number; stages: Record<string, number>; capped: boolean }[] = []

  private warmAt(stage: 'captains' | 'shaders' | 'crowd' | 'moves' | 'done', inner: number): void {
    this.warmStage = stage
    this.warmInner = inner
    // (a match started meanwhile has its own stages on the bar, this among them)
    if (this.phase === 'menu' && !this.launching && loadingUp()) bootStage(stage, inner)
  }

  private warmDone(): boolean {
    return this.warmed || this.warmFailed
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms))
  }

  /**
   * The page's first load: the screen (up since the first byte) waits for the menu warm-up (captains loaded,
   * shaders compiled, the crowd baked, the moves' shapes compiled), so nothing freezes once the menu shows;
   * at most `LOAD.bootCap` s, then the rest goes on behind the menu as before.
   */
  async bootLoad(): Promise<void> {
    const t0 = performance.now()
    bootStage(this.warmStage, this.warmInner)
    while (!this.warmDone() && performance.now() - t0 < LOAD.bootCap * 1000) await this.sleep(100)
    // one more drawn frame of the menu under the screen, then lift
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
    this.loadLog.push({ kind: 'boot', total: +((performance.now() - t0) / 1000).toFixed(2), stages: {}, capped: !this.warmDone() })
  }

  /** The loading screen has lifted (main.ts). A new player's faction is asked for by the title screen's New game. */
  lifted(): void {
    stage4.ready()
  }

  /**
   * Every match start (Tim 16 Dec: "a visual ... and in the background it's loading everything up ... for every
   * mode"): the screen goes up, then the map is built, the warm-up finished, the captains the match needs
   * loaded, the match set up and its shaders compiled, and a few frames drawn while the captains come in;
   * then the screen lifts on the intro. Every step is behind the screen, so nothing hitches in view.
   */
  private async launch(id: ElementId, setup: unknown): Promise<void> {
    if (this.launching || this.phase === 'play' || this.phase === 'intro' || this.phase === 'ending') return
    this.launching = true
    city.close()
    stage5.close()
    const t0 = performance.now()
    const stages: Record<string, number> = {}
    const mark = (k: string) => (stages[k] = +((performance.now() - t0) / 1000).toFixed(2))
    const s = normalizeSetup(setup, id)
    let capped = false
    try {
      await showMatchLoad(getMap(normalizeMap(s.map ?? DEFAULT_MAP)).name, getMode(s.mode).name, id)
      // the field (a new map builds in one long step; the screen keeps moving on CSS)
      this.loadMap(s.map ?? DEFAULT_MAP)
      await this.compileQuiet()
      mark('field')
      matchStage('warm')
      await new Promise<void>((r) => requestAnimationFrame(() => r()))
      // the menu warm-up (the plain captains, the crowd, the moves' shaders) finishes first
      const w0 = performance.now()
      const enough = () => this.warmDone() || (isDuelMode(s.mode) && this.warmMoves)
      while (!enough() && performance.now() - w0 < LOAD.warmCap * 1000) {
        matchStage('warm', stageShare(LOAD.boot, BOOT_ORDER, this.warmStage, this.warmInner))
        await this.sleep(100)
      }
      if (!enough()) capped = true
      mark('warm')
      // the captains this match wears (Trial's people are their own models)
      matchStage('captains')
      const trial = trialPeople(s.mode) && !this.forged()
      if (trial !== trialLook()) {
        useTrialLook(trial)
        this.dropPool()
      }
      const duelish = isDuelMode(s.mode)
      const need = s.map?.startsWith('base-siege-') ? [id] : captainsFor(duelish, id, duelish ? s.duel?.foe ?? null : null, ORDER) as ElementId[]
      let got = 0
      await Promise.all(need.map((e) => preloadCaptain(e).then(() => matchStage('captains', ++got / need.length))))
      mark('captains')
      matchStage('forms')
      if (s.mode === 'trial2') {
        // the bending clips, and the character dropped into the game
        await Promise.race([this.preloadBending(), this.sleep(LOAD.warmCap * 1000)])
      }
      // the shapes of the bending moves (every mode has them; the menu warm-up has usually done this already)
      await this.makeBending().warm(this.renderer, this.scene, this.camera)
      mark('bending')
      matchStage('forms', 0.4)
      // the exported characters this match wears, and every clip of the motion library worked out for them
      if (s.mode !== 'trial2') {
        await Promise.race([this.preloadBending(false), this.sleep(LOAD.warmCap * 1000)])
        mark('packs')
      }
      if (libraryMode(s.mode, this.forged())) {
        const all = s.mode === 'trial2' ? this.bendWear(id, need.find((e) => e !== id)) : need.map((e) => this.motion.character(e, 'trial'))
        const outfit = this.motion.outfit(id, getDesign(id).outfit, s.mode === 'trial2' ? 'player' : 'trial')
        if (outfit) all.push(outfit)
        const gear = this.motion.gear(outfit ?? this.motion.character(id, s.mode === 'trial2' ? 'player' : 'trial'), getDesign(id))
        const breath = () => new Promise<void>((r) => requestAnimationFrame(() => r()))
        // (nothing is drawn under the screen meanwhile: the clips are done in half the time)
        this.compiling++
        try {
          await Promise.race([Promise.all([this.motion.ready(all, breath), gear]), this.sleep(LOAD.warmCap * 1000)])
        } finally {
          this.compiling--
        }
      }
      mark('motion')
      if (s.mode === 'stand' || s.mode === 'assault') {
        matchStage('muster')
        await this.warmLegion()
        mark('muster')
      }
      // the match itself, held still behind the screen
      this.loadHold = true
      this.holdFrames = 0
      this.start(id, s)
      if (this.phase === 'menu') return // the start was refused
      if (this.siege) await Promise.race([this.siege.ready(), this.sleep(LOAD.warmCap * 1000)])
      // a phone has no room for outfits nobody wears any more
      if (this.coarse()) this.motion.tidy([this.playerWears()])
      matchStage('shaders')
      await this.compileQuiet()
      mark('shaders')
      // the captains come in and the first frames settle (texture uploads, the ground's levels)
      matchStage('settle')
      this.holdFrames = 0
      let inAt = 0
      let made = false
      const s0 = performance.now()
      for (;;) {
        const now = performance.now()
        const waited = settleWaited((now - t0) / 1000, (now - s0) / 1000)
        const pending = this.captainsPending()
        if (pending > 0) inAt = 0
        else if (!inAt) {
          // everybody is in: what of them is too small to be seen from here (their hair) is made ready too
          if (!made) await this.compileQuiet()
          made = true
          inAt = now
        }
        const v = { pending, frames: this.holdFrames, lastMs: this.holdMs, waited, quiet: inAt ? (now - inAt) / 1000 : 0 }
        if (settled(v)) {
          if (waited >= LOAD.matchCap) capped = true
          break
        }
        matchStage('settle', Math.min(0.95, this.holdFrames / LOAD.settleMax))
        await new Promise<void>((r) => requestAnimationFrame(() => r()))
      }
      mark('settle')
    } finally {
      this.loadHold = false
      this.freshClock()
      this.launching = false
      this.loadLog.push({ kind: 'match', mode: s.mode, map: s.map, total: +((performance.now() - t0) / 1000).toFixed(2), stages, capped })
      if (this.loadLog.length > 12) this.loadLog.shift()
      await liftLoad()
    }
  }

  /** Captain models still loading for fighters on the field (worn by a fighter, or built for the lend pool). */
  private captainsPending(): number {
    let n = wearing()
    for (const v of this.capMaking.values()) n += v
    return n
  }

  /** the mode of the remembered setup (`eb_match`), or '' */
  private rememberedMode(): string {
    try {
      return (JSON.parse(localStorage.getItem('eb_match') ?? '{}') as { mode?: string }).mode ?? ''
    } catch {
      return ''
    }
  }

  /** character-forge's fighters are there: they are the captains of every mode (else the samurai are) */
  private forged(): boolean {
    return forgeStatus().state === 'ready'
  }

  private trialPreload: Promise<void> | null = null
  /** Fetch and build the four Trial captains in the background (menu: Trial remembered or its tile opened). */
  private preloadTrial(): Promise<void> {
    if (this.forged()) return Promise.resolve()
    if (!this.trialPreload) {
      this.trialPreload = Promise.all(ORDER.map((e) => preloadCaptain(e, true)))
        .then(() => undefined)
        .catch(() => undefined)
    }
    return this.trialPreload
  }

  /** The two Trials: fetch the clips and, for Trial 2, the characters both fighters wear (menu: remembered or its tile opened). */
  private async preloadBending(body = true): Promise<void> {
    await this.motion.load(body)
    if (!body || this.phase !== 'menu') return
    this.motion.ahead(this.bendWear(this.setupPanel?.side ?? this.setupFor))
  }

  /** Trial 2: the exported characters the player of this side and their foe wear (null: the game's own captain). */
  private bendWear(id: ElementId, foe: ElementId = BEND_RIVAL[id]): (string | null)[] {
    const mine = this.motion.character(id, 'player')
    return [mine, this.motion.character(foe, 'foe', mine)]
  }

  /** Whose figure this captain is. */
  private wearer(cap: Captain): Fighter | undefined {
    return this.fighters.find((f) => f.figure.anim === cap)
  }

  /** Last Stand or Fortress Siege (the Legion garrison) is chosen (being played, or the remembered setup on the menu). */
  private wantsLegion(): boolean {
    if (this.phase !== 'menu') return this.mode.id === 'stand' || this.mode.id === 'assault'
    try {
      const mode = (JSON.parse(localStorage.getItem('eb_match') ?? '{}') as { mode?: string }).mode
      return mode === 'stand' || mode === 'assault'
    } catch {
      return false
    }
  }

  private legionWarm: Promise<void> | null = null
  /**
   * Smoothness pass: the Hollow Legion's look on a lent captain (9.4) is a program of its own; it compiled
   * when the first horde soldier near the camera was lent a captain, mid-wave. Compiled once here instead
   * (after the menu warm-up when Last Stand is chosen, or as a Last Stand match starts), on pooled captains.
   */
  private warmLegion(): Promise<void> {
    if (this.legionWarm) return this.legionWarm
    const run = async () => {
      const group = new THREE.Group()
      group.position.set(0, -400, 0)
      const caps: Captain[] = []
      for (const id of ORDER) {
        const c = this.capFree.get(id)?.[0]
        if (!c) continue
        caps.push(c)
        group.add(c.root)
        legionCaptain(c, 1)
      }
      if (caps.length === 0) {
        this.legionWarm = null
        return
      }
      this.scene.add(group)
      try {
        for (const level of [this.lodMin, CROWD_LEVEL]) {
          for (const c of caps) c.lod.set(level)
          await this.renderer.compileAsync(this.scene, this.camera)
          await new Promise<void>((r) => requestAnimationFrame(() => r()))
        }
      } catch {
        /* only a head start */
      } finally {
        this.scene.remove(group)
        for (const c of caps) {
          legionCaptain(c, 0)
          group.remove(c.root)
        }
      }
    }
    this.legionWarm = run()
    return this.legionWarm
  }

  /** Test hook flag: the menu warm-up finished. */
  private warmed = false

  private updateVisuals(time: number): void {
    this.visFrame++
    const animDt = this.visTime < 0 ? 0 : Math.min(0.1, Math.max(0, time - this.visTime))
    this.visTime = time
    if (this.posts && this.postVis) this.postVis.sync(this.posts.views, animDt)
    else if (this.assault && this.postVis) this.postVis.sync(this.zoneViews, animDt)
    const player = this.player()
    this.prefillCaptains()
    this.lendCaptains()
    this.camera.updateMatrixWorld()
    this.crowd.begin(this.camera)
    // look plan Step 7.3: soft blob shadows under everyone while no shadow map is drawn (Low)
    // Low: a blob shadow under every fighter; with real shadows, a faint contact shadow under the feet (Step 16.2)
    this.blobs.on = true
    this.blobs.contact = this.perf.shadowsDrawn
    this.blobs.begin()
    for (const f of this.fighters) {
      if (f.alive) this.blobs.add(f.x, f.z, f.figure.root.scale.x, f.mv.y)
    }
    const hb = this.horde
    if (hb && this.blobs.on) {
      for (let i = 0; i < hb.n; i++) if (hb.state[i] < H_DEAD) this.blobs.add(hb.x[i], hb.z[i], 1, 0)
    }
    // Trial 2: raised stone and ice sit in the grass, not on it
    if (this.bending?.on) for (const w of this.bending.walls()) this.blobs.add(w.x, w.z, w.r * 2.6, 0)
    this.blobs.end()
    this.drawBanners(time)
    this.contact.begin(this.camera, this.sunDir, this.perf.shadowsDrawn ? this.shadowOff : 0)
    for (const f of this.fighters) {
      const fig = f.figure
      // a fallen body sinks into the ground after a few seconds (9.4, bodies.ts)
      fig.root.position.set(f.x, heightAt(f.x, f.z) + f.mv.y - (f.alive ? 0 : bodySink(f.deadT)), f.z)
      f.drawYaw = easeYaw(f.drawYaw, f.yaw, animDt, yawRate(f.role === 'player' ? YAW_EASE.player : YAW_EASE.bot, Math.hypot(f.mv.vx, f.mv.vz)))
      // Step 38: strafing in the fight stance turns the legs toward the move (or backpedals)
      let hip = 0
      f.strafeBack = false
      // (a body of the motion library strafes on its own legs)
      const legsOwn = ownLegs(fig.anim)
      if (!legsOwn && (f.role === 'player' ? this.strafeLock : this.pairBend) && f.mv.grounded && Math.hypot(f.mv.vx, f.mv.vz) > STRAFE.minSpeed) {
        const legs = strafeLegs(Math.atan2(f.mv.vx, f.mv.vz) - f.drawYaw)
        hip = legs.hip
        f.strafeBack = legs.back
      }
      const dh = Math.atan2(Math.sin(hip - f.hipYaw), Math.cos(hip - f.hipYaw))
      f.hipYaw += legsOwn ? dh : dh * (1 - Math.exp(-STRAFE.ease * animDt))
      fig.root.rotation.y = f.drawYaw + f.hipYaw + (this.bending?.spin(f.id) ?? 0)
      // Step 26.1: a big hit squashes the body for a moment (feet stay on the ground: the root is at the feet)
      const base = (fig.root.userData.baseScale as number | undefined) ?? fig.root.scale.x
      const sq = f.alive ? squashAt(f.hitT, f.lastWeight, this.reduceMotion) : 0
      const [sw, sh] = squashScale(sq)
      fig.root.scale.set(base * sw, base * sh, base * sw)
      // Step 27.1: a lent captain cross-fades with its crowd soldier as it is lent and handed back
      if (fig.crowd && fig.anim) {
        f.capFade = stepFade(f.capFade, animDt, !f.capLeaving)
        if (f.capLeaving && f.capFade <= 0) this.returnCaptain(f)
        else {
          const fu = fig.anim.root.userData.fadeU as { value: number } | undefined
          if (fu) fu.value = f.capFade
          if (f.capFade < 1) this.drawCrowd(f, time, 0, f.capFade)
        }
      }
      if (fig.crowd && !fig.anim) {
        this.drawCrowd(f, time, animDt)
        this.contactFor(f)
        continue
      }
      const roll = this.motionFor(f)
      poseFigure(
        fig,
        time,
        f.moving,
        f.bob,
        f.lean,
        f.alive && f.role !== 'player' ? f.swing : -1,
        f.alive ? 0 : f.deadT,
        f.motion,
        roll,
      )
      if (!fig.anim && f.alive) {
        // soldiers (MASTER_PLAN 6.6): tip over backwards when knocked down, and flinch from the side hit
        if (f.downT >= 0) fig.root.rotation.x = -downTilt(f.downT)
        else if (f.hitT < REACT.flinch.time) {
          const fl = flinch(f.hitSideV, f.hitT)
          fig.twist.rotation.x += fl.pitch
          fig.twist.rotation.z += fl.roll
          fig.twist.rotation.y += fl.twist
        }
      }
      if (fig.anim) {
        this.animateCaptain(f, animDt)
        // Bank into turns: hard while flying, a touch while running.
        if (animDt > 0) {
          let turn = f.drawYaw - f.prevYaw
          turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / animDt
          const k = f.mv.flying ? 0.13 : 0.035
          const lim = f.mv.flying ? 0.5 : 0.12
          const want = f.alive ? clamp(-turn * k * Math.min(1, Math.hypot(f.mv.vx, f.mv.vz) / 4), -lim, lim) : 0
          f.bank += (want - f.bank) * (1 - Math.exp(-8 * animDt))
        }
        f.prevYaw = f.drawYaw
        fig.twist.rotation.z = legsOwn ? 0 : f.bank
      }
      if (f.guard > 0 && f.alive) fig.root.visible = Math.sin(time * 26) > 0
      else fig.root.visible = true
      const ratio = clamp(f.hp / f.maxHp, 0, 1)
      fig.bar.scale.x = Math.max(0.001, ratio)
      fig.bar.position.x = -0.4 * (1 - ratio)
      // no health bars over heads on a phone (Tim, 10 Dec)
      // (nor in Trial 2, where both bars stand at the top)
      if (phoneHud() || this.pairBend) fig.barGroup.visible = false
      else {
        fig.barGroup.lookAt(this.camera.position)
        // (one right beside the camera would fill the picture)
        fig.barGroup.visible = f.alive && Math.hypot(f.x - this.camera.position.x, f.z - this.camera.position.z) > 3.2
      }
      // a fire hit heats the armour (MASTER_PLAN 6.1); burning flickers; other hits flash pale
      const heat = f.heatT >= 0 ? heatGlow(f.heatT) : 0
      if (heat > 0.05 || (f.burnT > 0 && f.hurt <= 0)) {
        fig.bodyMat.emissive.setHex(0xff4a10)
        const burning = f.burnT > 0 ? 0.32 + 0.18 * Math.sin(time * 19 + f.id * 1.7) : 0
        fig.bodyMat.emissiveIntensity = Math.max(heat * FIRE.heat.glow, burning)
      } else if (f.frostT > 0) {
        // frost on the armour after an ice hit (MASTER_PLAN 6.2)
        fig.bodyMat.emissive.setHex(0xa8dcff)
        fig.bodyMat.emissiveIntensity = frostLevel(f.frostT) * WATER.frost.glow
      } else if (f.hurt > 0) {
        fig.bodyMat.emissive.setHex(0xffb080)
        fig.bodyMat.emissiveIntensity = 0.28
      } else if (!f.alive && this.stand && !this.foe(f.faction, this.element) && !bledOut(f.deadT)) {
        // a downed hero (9.3): a slow red pulse while they can still be saved
        fig.bodyMat.emissive.setHex(0xd01818)
        fig.bodyMat.emissiveIntensity = 0.12 + 0.3 * downedPulse(time)
      } else if (f.legion && f.alive) {
        // the Hollow Legion's violet (9.4), as on the crowd soldiers
        const v = LEGION.glow[f.legion]
        fig.bodyMat.emissive.setRGB(v[0], v[1], v[2])
        fig.bodyMat.emissiveIntensity = 1
      } else fig.bodyMat.emissiveIntensity = 0
      if (f.alive && f.burnT > 0 && animDt > 0) this.burnWisps(f, animDt)
      this.soakLook(f, animDt)
      if (fig.ring) fig.ring.rotation.z = time * 0.6
      // (test hook filmLook: the loading screen's showcase is filmed without the game's own markers)
      if (this.filmHold) {
        fig.barGroup.visible = false
        if (fig.ring) fig.ring.visible = false
      }
      this.contactFor(f)
    }
    this.contact.end()
    this.flair.frame(animDt, {
      count: this.siege?.cutscene ? this.siege.cutscene.count : this.countT >= 0 ? Math.max(0, FLOW.count - this.countT) : 0,
      duel: this.duel && !this.duelStill() ? { phase: this.duel.phase, phaseT: this.duel.phaseT, intro: DUEL.intro, winner: this.duel.lastWinner } : null,
      over: this.phase === 'ending' || this.phase === 'ended' ? this.endKind : null,
    }, player?.figure.anim, this.duelFoe?.figure.anim, this.camera)
    this.bending?.draw() // Trial 2: stone and water follow the hands, so after the bodies are posed

    // the horde (10.7): crowd soldiers with their swords, bows, hats and arrows
    if (this.horde && this.hordeVis) this.hordeVis.draw(this.horde, surfaceAt)
    const siege = this.siege
    if (siege) {
      stage4.crowd(this.crowd, this.perf.tier, animDt, this.camera, (seen) => siege.draw(animDt, this.camera, (this.phase === 'play' || this.phase === 'ending') && !this.paused && !this.overlayOpen(), (x, z, size, up) => {
        this.blobs.add(x, z, size, up)
        seen(x, z)
      }))
    } else stage4.crowdRest(this.crowd)
    this.crowd.end()
    this.updateReviveRings(time)
    this.updateChargeOrb(player)
    this.updateFlightFx(player, animDt)
    // the grass parts around the player's legs (MASTER_PLAN 3.3); it closes again as they rise off it
    if (player) {
      const want = player.alive && player.mv.y < 0.6 ? 1 : 0
      if (animDt > 0) this.treadK += (want - this.treadK) * (1 - Math.exp(-6 * animDt))
      this.world.treadGrass(player.x, player.z, this.treadK)
    } else this.world.treadGrass(0, 0, 0)
    // bare-handed (8.1): no painted arc on punches; a faint sweep only on the wide spinning finishers
    const comboHit = player && player.alive && player.faction !== 'water' && comboActive(player.combo) ? COMBOS[player.faction][player.combo.step] : null
    const slashHit = comboHit && comboHit.minDot < 0 ? comboHit : null
    const slashAge = slashHit && player ? player.combo.t - (slashHit.hitAt - 0.06) : -1
    if (player && slashHit && slashAge >= 0 && slashAge <= 0.26) {
      const look = SLASH_LOOK[slashHit.kind]
      const wide = slashHit.minDot < 0
      this.slash.visible = true
      const out = wide ? 0.2 : 1.15
      this.slash.position.set(
        player.x + Math.sin(player.yaw) * out,
        heightAt(player.x, player.z) + player.mv.y + look.y,
        player.z + Math.cos(player.yaw) * out,
      )
      this.slash.rotation.set(look.tilt, player.yaw, look.roll)
      this.slash.scale.set(look.flip * (wide ? 1.6 : 1), wide ? 1.6 : 1, 1)
      const mat = this.slash.material as THREE.MeshBasicMaterial
      // Earth (6.3): a pale dusty streak, not a bright green one; the dust and rock do the talking
      const earthy = player.faction === 'earth'
      // Air (6.4): fainter still; the moved air shows the cut, not a painted arc
      const airy = player.faction === 'air'
      mat.color.setHex(earthy ? 0xd9cbb0 : ELEMENTS[player.faction].accent)
      mat.opacity = (earthy ? 0.45 : airy ? 0.35 : 0.9) * (1 - slashAge / 0.26)
    } else this.slash.visible = false
    this.updateFireBlade(player, animDt)
    this.updateWaterBlade(player, animDt)
    this.updateAirBlade(player)
    this.trailStrikes(player)
    this.strikes.setLight(this.sun.intensity * 0.26 + this.hemi.intensity * 0.3)
    this.strikes.draw()
    const hero = this.player()
    if (hero) this.trailFlip(hero)
    this.jumps.setLight(this.sun.intensity * 0.26 + this.hemi.intensity * 0.3)
    this.jumps.draw(this.camera)

    for (const id of ORDER) {
      const nodes = this.coreNodes(id)
      const state = this.coreState[id]
      const ratio = clamp(state.hp / this.coreMax, 0, 1)
      nodes.crystal.visible = state.alive
      nodes.beam.visible = state.alive
      nodes.rubble.visible = !state.alive
      nodes.light.intensity = state.alive && nodes.root.visible ? 8 + ratio * 14 : 0
      nodes.fill.scale.x = Math.max(0.001, ratio)
      nodes.fill.position.x = -1.15 * (1 - ratio)
      const bar = nodes.fill.parent
      if (bar) {
        bar.visible = !phoneHud()
        if (bar.visible) bar.lookAt(this.camera.position)
      }
      const crystalMat = nodes.crystal.material as THREE.MeshStandardMaterial
      crystalMat.emissiveIntensity = 0.45 + ratio * 0.7
    }

    for (const s of this.structures) {
      if (!s.alive) continue
      if (s.kind !== 'gate') s.mesh.scale.y = 0.45 + 0.55 * clamp(s.hp / s.maxHp, 0, 1)
      const crystal = s.mesh.getObjectByName('crystal') as THREE.Mesh | undefined
      if (crystal) {
        const mat = crystal.material as THREE.MeshStandardMaterial
        const glow = s.kind === 'tower' ? windupGlow(s.tw, TOWERS[s.faction]) : 0
        mat.emissiveIntensity = 0.45 + s.flash * 4 + glow * 2.6
        crystal.scale.setScalar(1 + glow * 0.35)
        crystal.rotation.y += glow * 0.25
      }
    }
  }

  private updateHud(): void {
    this.stepBattleBed()
    if (this.padHud) {
      const p = this.player()
      const e = p?.bendEl ?? this.element
      const live = this.input.padActive && (this.phase === 'play') && !!p && !this.bending?.on
      const att = !live ? '' : this.storm.active ? 'Volley' : this.harmonist ? this.moveName(HARMONY_MOVES[this.harmonyI].slot, HARMONY_MOVES[this.harmonyI].el) : this.moveName(this.slot, e)
      const sk = !live ? '' : this.storm.active ? 'Air blast' : this.moveName(this.slotB, e)
      this.padHud.update(live, this.input.padName, att, sk)
    }
    const player = this.player()
    this.updateSpawnPicker(player)
    // Harmony Storm (9.6): the meter, and the phone's Storm button
    if (this.harmonist && !this.stormHud) this.stormHud = new StormHud(() => { this.input.stormEdge = true })
    {
      const cd = this.storm.active ? this.storm.cooldowns() : null
      this.stormHud?.update({
        on: this.harmonist && this.phase === 'play', meter: this.stormMeter, left: this.storm.active ? stormLeft(this.storm.t) / STORM.time : -1,
        cd: cd ? { volley: cd.volley / STORM.volley.cd, dive: cd.dive / STORM.dive.cd, rush: cd.rush / STORM.rush.cd, blast: cd.blast / STORM.blast.cd } : undefined,
      })
    }
    if (this.stand && this.heroCards) {
      const list = this.heroCardList
      list.length = 0
      for (const f of this.fighters) {
        const h = this.foe(f.faction, this.element) ? null : this.heroOf(f)
        if (!h) continue
        const storm = h === 'harmonist' && f.role !== 'player' ? (this.storm.active && this.stormOwner === f ? -1 : f.stormM) : undefined
        list.push({ hero: h, player: f.role === 'player', alive: f.alive, hp: f.hp, maxHp: f.maxHp, bleedLeft: f.alive ? 0 : Math.max(0, STAND.bleed - f.deadT), el: f.bendEl, storm })
      }
      this.heroCards.update(list)
      if (!this.warlordBar) this.warlordBar = new WarlordBar(this.hud)
      const w = this.fighters.find((f) => f.alive && f.legion === 'warlord')
      this.warlordBar.update(w ? { hp: w.hp, maxHp: w.maxHp, el: w.bendEl, slam: this.warSlam?.f === w } : null)
    } else if (this.siege) {
      if (!this.warlordBar) this.warlordBar = new WarlordBar(this.hud)
      const w = this.phase === 'play' ? this.siege.foe : null
      this.warlordBar.update(w ? { ...w, slam: false } : null)
    } else if (this.rival) {
      // combat-depth 32: the rival's bar (name, life pips, balance; flashes on a peril)
      if (!this.warlordBar) this.warlordBar = new WarlordBar(this.hud)
      const r = this.rival
      this.warlordBar.update({ hp: r.f.hp, maxHp: r.f.maxHp, el: r.el, slam: this.perils.some((e) => e.by === r.f && !e.done), name: rivalFullName(r.el), pips: r.pips, pipsMax: RIVAL.pips, balance: this.fight.balanceShare(r.f.id) })
    } else {
      this.warlordBar?.hide()
    }
    setText(el('objective'), this.objectiveText())
    const secs = Math.floor(this.matchTime)
    setText(el('clock'), `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`)
    const hpRatio = player ? clamp(player.hp / player.maxHp, 0, 1) : 0
    el<HTMLElement>('hpfill').style.width = `${hpRatio * 100}%`
    setText(el('hptext'), player ? `${Math.ceil(Math.max(0, player.hp))}` : '0')
    setText(el('trait'), this.traitText())
    // the Art row shows the Art and its cooldown, or the signature move and the energy bar (7.1)
    if (this.slot !== 'art') {
      const art = this.slotB === 'art' ? (this.artMax <= 0 || this.artCd <= 0 ? ' (ready)' : ` (${Math.ceil(this.artCd)}s)`) : ''
      // the two buttons' short names (the full names wrapped onto three lines on a phone)
      setText(el('artname'), `${this.slotButton(this.slot)} · ${this.slotButton(this.slotB)}${art}`)
      el<HTMLElement>('artfill').style.width = `${(this.energy / SIGNATURE.energy.max) * 100}%`
    } else {
      setText(el('artname'), ART[this.element].name)
      const artReady = this.artMax <= 0 || this.artCd <= 0
      el<HTMLElement>('artfill').style.width = artReady ? '100%' : `${(1 - this.artCd / this.artMax) * 100}%`
    }
    const flightFill = document.getElementById('flightfill')
    if (flightFill) {
      flightFill.style.width = `${(player?.mv.flightMeter ?? 1) * 100}%`
      flightFill.classList.toggle('flying', !!player?.mv.flying)
      const name = document.getElementById('flightname')
      if (name) setText(name, FLIGHT_NAME[this.element])
    }
    for (const id of ORDER) {
      const chip = document.querySelector<HTMLElement>(`.chip[data-faction="${id}"]`)
      if (!chip) continue
      // the arena has no cities: one chip, the Heartstone, with the heroes standing
      // Fortress Siege: two chips, your war band's tickets and the Hollow Throne
      setHidden(chip, (!!this.arena && id !== this.element) || (!!this.assault && id !== this.element && id !== this.throneOwner))
      const name = chip.querySelector('b')
      const label = this.arena ? 'Heartstone' : this.assault ? (id === this.element ? 'War band' : 'Hollow Throne') : ELEMENTS[id].name
      if (name && name.textContent !== label) name.textContent = label
      const state = this.coreState[id]
      const bar = chip.querySelector('i') as HTMLElement
      bar.style.width = `${clamp(state.hp / this.coreMax, 0, 1) * 100}%`
      const out = bastionOut(this.view, id)
      const ally = id !== this.element && !this.foe(id, this.element)
      chip.classList.toggle('fallen', out)
      chip.classList.toggle('mine', id === this.element)
      chip.classList.toggle('ally', ally)
      const small = chip.querySelector('small')
      if (small && this.posts) {
        // Conquest: the chip shows the team's tickets (shared by allies) and the posts it holds.
        const team = this.view.teams[id]
        const t = this.posts.tickets[team]
        bar.style.width = `${clamp(t / this.posts.startTickets[team], 0, 1) * 100}%`
        const text = t <= 0 ? 'Out of tickets' : `${ally ? 'Ally · ' : ''}${t} tickets · ${this.posts.owned(team)} posts`
        if (small.textContent !== text) small.textContent = text
        chip.classList.toggle('bleeding', this.posts.bleeding().includes(team))
      } else if (small && this.assault) {
        const st = this.assault
        let text: string
        if (id === this.element) {
          bar.style.width = `${clamp(st.tickets / st.startTickets, 0, 1) * 100}%`
          const out = this.band.reduce((n, b) => n + b.members.filter((m) => m.alive).length, 0)
          text = `${st.tickets} tickets · ${out} fighting`
        } else text = !state.alive ? 'Broken' : throneOpen(st) ? `${Math.ceil((state.hp / this.coreMax) * 100)}%` : 'Warded'
        if (small.textContent !== text) small.textContent = text
      } else if (small && this.stand) {
        // Last Stand: your city holds the Heartstone; the cities across the field are where the waves come from
        const heroes = this.fighters.filter((f) => f.alive && f.faction === id).length
        const text = this.arena
          ? (state.alive ? `${heroes} of 5 heroes standing` : 'Broken')
          : id === this.element
          ? (state.alive ? `Heartstone · ${heroes} hero${heroes === 1 ? '' : 'es'}` : 'Heartstone broken')
          : ally
          ? `Ally · ${heroes} hero${heroes === 1 ? '' : 'es'}`
          : state.alive
          ? `Sends the waves · ${heroes} out`
          : 'Camp broken'
        if (small.textContent !== text) small.textContent = text
      } else if (small) {
        // Troops left = reinforcements still to come + soldiers on the field.
        const troops = this.view.troops[id] + this.view.fielded[id]
        const text = !state.alive ? 'Fallen' : out ? 'Ranks spent' : `${ally ? 'Ally · ' : ''}${troops} troops`
        if (small.textContent !== text) small.textContent = text
      }
    }
    if (this.assault) {
      // one pip a line: taken in your colour, the one being fought for filling with its zones
      const st = this.assault
      const mine = hexCss(this.teamColor(this.view.teams[this.element]))
      linePips(st).forEach((p, i) => {
        const m = this.postMarks[i]
        if (!m) return
        const zs = st.zones.filter((z) => z.line === i + 1 && z.kind !== 'throne' && z.id !== 'armoury')
        const fill = p === 'taken' ? 1 : p === 'now' && zs.length ? zs.reduce((n, z) => n + (z.taken ? 1 : z.progress), 0) / zs.length : 0
        m.style.setProperty('--own', p === 'taken' ? mine : 'transparent')
        m.style.setProperty('--claim', p === 'now' ? mine : 'transparent')
        m.style.setProperty('--fill', `${Math.round(fill * 100)}%`)
        m.classList.toggle('contested', p === 'now' && zs.some((z) => z.contested))
        m.classList.toggle('mine', p === 'taken')
      })
    } else if (this.posts) {
      // one diamond per post in its owner's colour; a capture in progress fills it; contested ones flash
      this.posts.views.forEach((p, i) => {
        const m = this.postMarks[i]
        if (!m) return
        const owner = p.owner === -1 ? null : hexCss(this.teamColor(p.owner))
        const claim = p.claim === -1 ? null : hexCss(this.teamColor(p.claim))
        m.style.setProperty('--own', owner ?? 'transparent')
        m.style.setProperty('--claim', claim ?? 'transparent')
        m.style.setProperty('--fill', `${Math.round(p.progress * 100)}%`)
        m.classList.toggle('contested', p.contested)
        m.classList.toggle('mine', p.owner === this.view.teams[this.element])
      })
    }
    const fine = !this.coarse()
    setHidden(this.lookmsg, !(this.phase === 'play' && fine && !this.input.pointerLocked && !this.input.padActive))
  }

  private objectiveText(): string {
    return this.siege ? this.siege.objective : objectiveLine(this.mode, this.matchView())
  }

  /** The match as modes.ts sees it (one reused object). */
  private matchView(): MatchView {
    this.view.cores = this.coreState
    return this.view
  }

  /** Test counters (`__bastions.hitTally()`): hits on enemies vs. hits between allied bastions. */
  private hitCounts = { enemy: 0, allied: 0 }

  private tallyHit(from: ElementId, to: ElementId): void {
    if (from === to) return
    if (this.foe(from, to)) this.hitCounts.enemy += 1
    else this.hitCounts.allied += 1
  }

  /** Are two bastions on opposite sides in this match? */
  private foe(a: ElementId, b: ElementId): boolean {
    return hostile(this.view.teams, a, b)
  }

  private readonly friendlyFn = (a: ElementId, b: ElementId): boolean => !this.foe(a, b)

  /** Recount each bastion's soldiers on the field (for the troops-spent rule). */
  private countFielded(): void {
    const n = this.view.fielded
    for (const id of ORDER) n[id] = 0
    for (const f of this.fighters) if (f.alive && f.role !== 'player') n[f.faction] += 1
  }

  private hint(text: string): void {
    this.hintEl.textContent = text
  }

  /** Last Stand announcer (9.7): a line at the top of the screen and the gong. */
  private announce(text: string, quiet = false): void {
    if (!this.callEl) {
      this.callEl = document.createElement('div')
      this.callEl.id = 'ebf-call'
      this.callEl.setAttribute('role', 'status')
      this.callEl.setAttribute('aria-live', 'polite')
      this.hud.append(this.callEl)
    }
    // a new span restarts the slide-in
    const span = document.createElement('span')
    span.textContent = text
    this.callEl.replaceChildren(span)
    this.callEl.hidden = false
    this.callT = CALLS.show
    this.callLog.push(`${Math.round(this.matchTime)}s ${text}`)
    if (!quiet) this.audio.gong()
  }

  private followSun(): void {
    const wide = this.phase === 'menu' || this.phase === 'intro'
    // look plan Step 7: a smaller box pushed ahead along the view (sharper shadows near the captain),
    // its centre snapped to whole shadow-map texels so the edges do not crawl while running (sun-shadow.ts)
    const box = this.duel ? SUN_SHADOW.duel : SUN_SHADOW
    const span = wide ? SUN_SHADOW.wide : this.coarse() ? box.spanPhone : box.span
    const focus = wide ? null : this.player()
    // a pinned test camera (pictures) gets its shadows round what it looks at, as play gets them round the view
    const pin = wide ? null : this.camPin
    const c = pin ? { x: pin.to.x, z: pin.to.z } : focus ? shadowCentre(focus.x, focus.z, this.camYaw, box.ahead) : { x: 0, z: 0 }
    const at = snapToTexel({ x: c.x, y: heightAt(c.x, c.z), z: c.z }, this.sunDir, span, this.sun.shadow.mapSize.x)
    // the sun sits far along its direction so long, low-sun shadows still fit the shadow box
    this.sun.position.set(at.x + this.sunDir.x * 120, at.y + this.sunDir.y * 120, at.z + this.sunDir.z * 120)
    this.sun.target.position.set(at.x, at.y, at.z)
    const cam = this.sun.shadow.camera as THREE.OrthographicCamera
    cam.left = -span
    cam.right = span
    cam.top = span
    cam.bottom = -span
    cam.updateProjectionMatrix()
    // no further off the ground than this map's sharpness needs (grounding.ts): a shadow starts at the boots that cast it
    const off = shadowOffset((2 * span) / this.sun.shadow.mapSize.x, this.sunDir.y)
    this.sun.shadow.normalBias = off
    this.sun.shadow.bias = -SHADOW_BIAS / (cam.far - cam.near)
    this.shadowOff = off + SHADOW_BIAS
  }

  private coarse(): boolean {
    return window.matchMedia('(pointer: coarse), (max-width: 760px)').matches
  }

  private disposeObject(obj: THREE.Object3D): void {
    const geos = new Set<THREE.BufferGeometry>()
    const mats = new Set<THREE.Material>()
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (!mesh.isMesh) return
      geos.add(mesh.geometry)
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const mat of list) mats.add(mat)
    })
    for (const geo of geos) geo.dispose()
    for (const mat of mats) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose()
      mat.dispose()
    }
    obj.removeFromParent()
  }

  private tryStartMusic(): void {
    if (!this.musicWanted || this.musicStarted) return
    if (!this.audio.getContext()) return
    this.music.start(this.element)
    const ctx = this.audio.getContext()
    const amb = this.audio.output('ambience')
    if (ctx && amb) this.ambience.start(ctx, amb)
    this.musicStarted = true
  }

  private haltMusic(): void {
    this.musicWanted = false
    this.musicStarted = false
    this.musicIntensity = 0
    this.musicPulseT = 0
    this.coreThreatT = 0
    this.music.stop()
    this.ambience.stop()
    this.audio.fight.stop()
    this.audio.flightLoop(null)
    this.audio.hold(null)
  }

  // Music follows the fight around the player and the state of the match (score.ts); the ambience follows
  // where the player stands (ambience.ts).
  private pulseMusic(dt: number): void {
    this.coreThreatT = Math.max(0, this.coreThreatT - dt)
    const player = this.player()
    const maxHp = player ? player.maxHp : ELEMENTS[this.element].playerHp
    const lowHp = !!player && player.alive && player.hp <= maxHp * 0.35
    let foesNear = 0
    if (player && player.alive) {
      for (const f of this.fighters) {
        if (!f.alive || !this.foe(this.element, f.faction)) continue
        if (Math.hypot(f.x - player.x, f.z - player.z) < SCORE.near) foesNear++
      }
    }
    let rivals = 0
    let rivalsLeft = 0
    for (const id of ORDER) {
      if (!this.foe(this.element, id)) continue
      rivals++
      if (this.coreState[id].alive) rivalsLeft++
    }
    const own = this.coreState[this.element]
    let ownShare = own.alive ? own.hp / this.coreMax : 0
    if (this.posts) {
      // Conquest: tickets stand in for the core, enemy teams still in for the rival cores
      const mine = this.view.teams[this.element]
      ownShare = this.posts.tickets[mine] / this.posts.startTickets[mine]
      const foes = [...new Set(ORDER.filter((id) => this.foe(this.element, id)).map((id) => this.view.teams[id]))]
      rivals = foes.length
      rivalsLeft = foes.filter((t) => this.posts!.alive(t)).length
    }
    const st = this.stand
    // Last Stand (9.7): quiet in the breaks, battle in the waves, heavy drums on warlord waves and the last one
    const ast = this.assault
    const target = ast
      ? assaultMood({
          zones: ast.lines[Math.min(ast.line, ast.lines.length - 1)].zones,
          fight: foesNear / SCORE.fullFoes,
          threat: lowHp,
          tickets: ast.tickets / ast.startTickets,
        })
      : st
      ? standMood({
          phase: st.phase,
          fight: Math.min(1, foesNear / SCORE.fullFoes),
          threat: this.coreThreatT > 0 || lowHp,
          heart: ownShare,
          big: hasWarlord(st.wave) || (!st.endless && st.wave >= STAND.waves.length),
        })
      : moodTarget({
          foesNear,
          threat: this.coreThreatT > 0 || lowHp,
          ownCore: ownShare,
          rivalCoresLeft: rivalsLeft,
          rivalCores: rivals,
        })
    if (this.siege) Object.assign(target, this.siege.mood(target.tension, lowHp))
    // the Harmony Storm (9.7): the storm music over everything while it lasts (it is the fight's big moment)
    const so = this.storm.active ? this.stormOwner : null
    if (so) {
      target.tension = 1
      target.state = 'storm'
    }
    // the clash itself (src/audio/clash.ts): blows drive the music even against one foe; between rounds all goes quiet
    const fighting = !this.duel || this.duel.phase === 'fight'
    const heat = this.audio.fight.update(dt, { mine: player?.bendEl ?? this.element, foe: this.duel ? (this.duelFoe?.bendEl ?? null) : null, fighting })
    target.tension = fighting ? Math.max(target.tension, heat) : 0
    this.musicIntensity = easeTension(this.musicIntensity, target.tension, fighting ? dt : dt * 3)
    this.musicPulseT += dt
    if (this.musicPulseT >= 0.25) {
      this.musicPulseT = 0
      this.music.setMood({ tension: this.musicIntensity, state: target.state })
    }
    const ear = player ?? null
    const ex = ear ? ear.x : this.camera.position.x
    const ez = ear ? ear.z : this.camera.position.z
    this.ambience.update(dt, { x: ex, z: ez, lift: ear ? ear.mv.y : 0, time: this.timeOfDay, rain: this.weather === 'rain' })
  }

  private updateRadar(): void {
    const mm = this.minimap
    if (!mm) return
    // (Trial 2 has one foe, and the camera keeps them in the picture)
    const show = (this.phase === 'play' || this.phase === 'ending') && !this.pairBend && !this.siege // (a siege has a map of its own)
    if (show !== this.radarShown) {
      this.radarShown = show
      mm.setVisible(show)
    }
    if (!show) return
    const p = this.player()
    if (!p) return
    const rp = this.radarPlayer
    rp.x = p.x
    rp.z = p.z
    rp.yaw = this.camYaw
    const list = this.radarStructs
    for (let i = 0; i < ORDER.length; i++) list[i].alive = this.coreState[ORDER[i]].alive
    const st = this.structures
    list.length = ORDER.length + st.length
    for (let i = 0; i < st.length; i++) list[ORDER.length + i] = st[i]
    mm.update(rp, this.fighters, list)
  }

  private applySettings(s: Settings): void {
    this.input.lookSensitivity = s.lookSensitivity
    this.input.invertY = s.invertY
    if (this.input.simple !== s.simpleControls) this.input.dropGestures()
    this.input.simple = s.simpleControls
    this.stanceMode = s.fightStance
    this.camAssist = s.camAssist
    document.body.classList.toggle('eb-simple', s.simpleControls)
    this.audio.setLevels(s)
    this.music.setVolume(s.musicVolume)
    this.music.setMuted(this.audio.muted)
    this.perf.setMode(s.quality)
    this.feel.shakeEnabled = s.screenShake
    this.feel.vibrationEnabled = s.vibration
    this.feel.intensity = s.shakeIntensity
    this.feel.reduceMotion = s.reduceMotion
    this.reduceMotion = s.reduceMotion
    // look plan Step 83: a map with a fixed time of day keeps it
    const tod = currentMap().look?.time ?? s.timeOfDay
    if (tod !== this.timeOfDay && this.skyMat) this.applyTimeOfDay(tod)
    setCinematic(s.cinematic)
    this.combat.setEnabled(s.damageNumbers)
    this.words?.setEnabled(s.damageNumbers) // combat-depth 19
    this.hitMarks?.setEnabled(s.damageNumbers)
    this.advantageOn = s.elementAdvantage // combat-depth 20
    this.autoBlockOn = s.autoBlock
    this.syncFpsHud(s.showFps)
    this.camScale = s.cameraDistance
    this.fovAdd = s.fieldOfView
    document.body.style.setProperty('--eb-hud', String(s.hudScale))
    if (s.teamColors !== this.teamColors) {
      this.teamColors = s.teamColors
      this.minimap?.setColors(this.radarColors())
    }
    for (const sw of document.querySelectorAll<HTMLElement>('#corestrip .chip')) {
      const id = sw.dataset.faction as ElementId
      const swatch = sw.querySelector<HTMLElement>('.swatch')
      if (swatch) swatch.style.background = hexCss(swatchHex(id, this.teamColors))
    }
  }

  private radarColors(): Record<ElementId, string> {
    const out = {} as Record<ElementId, string>
    for (const id of ORDER) out[id] = hexCss(teamHex(id, this.teamColors))
    return out
  }

  private syncFpsHud(show: boolean): void {
    const hud = this.perf.fpsElement()
    if (show) {
      if (!hud.parentElement) document.body.append(hud)
    } else if (hud.parentElement) {
      hud.remove()
    }
  }

  /** What the feature plugins (src/features) see of the game. */
  private featureContext(): FeatureContext {
    const self = this
    return {
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      hud: this.hud,
      get phase() { return self.phase },
      get mode() { return city.isOpen ? 'city' : stage5.isOpen ? 'visit' : stage2.isOpen ? 'base' : self.phase === 'menu' ? 'menu' : self.mode.id },
      get element() { return self.element },
      get paused() { return self.paused },
      player() {
        const p = self.player()
        return p ? { x: p.x, y: p.mv.y, z: p.z, yaw: p.yaw, hp: p.hp, maxHp: p.maxHp } : null
      },
      hook<T>(name: string, ...args: unknown[]): T {
        const hooks = (window as unknown as { __bastions: Record<string, unknown> }).__bastions
        const f = hooks[name]
        if (typeof f !== 'function') throw new Error(`no hook ${name}`)
        return f.apply(hooks, args) as T
      },
    }
  }

  private expose(): void {
    const self = this
    Object.defineProperty(window, '__bastions', {
      configurable: true,
      value: {
        get state() {
          return self.phase
        },
        bendInfo() {
          const p = self.player()
          return {
            shots: self.bendShots.map((b) => ({ name: b.move.name, x: b.shot.x, y: b.shot.y, z: b.shot.z })),
            pending: self.pendingBends.map((b) => ({ name: b.move.name, t: b.t, rockY: b.rock?.position.y ?? null })),
            charging: p?.strike.charging ?? false,
            heldT: p?.strike.heldT ?? 0,
            cd: p?.bendCd ?? 0,
            player: p ? { x: p.x, z: p.z, yaw: p.yaw } : null,
          }
        },
        /** Battle voices (sound plan Step 4): shouts said, fallbacks, quiet (no recording), grunts, events, the player's calls. */
        voiceInfo() {
          return { ...self.voiceMade, lines: { ...self.voiceMade.lines }, order: self.order ? { ...self.order } : null, following: self.fighters.filter((f) => f.alive && self.order && f.orderN === self.order.n).length, bed: { ...self.audio.bed } }
        },
        /** Battle voices: the player's call now ('charge' / 'help'), ignoring its cool-down. */
        callOrder(kind: 'charge' | 'help') {
          self.orderCd = 0
          self.callOrder(kind)
          return self.order?.n ?? 0
        },
        /** Stop (true) or restart the game clock in rendered frames; advanceSim still steps it. */
        freezeSim(on: boolean) {
          self.simFrozen = on
        },
        skipIntro() {
          self.introT = 100
          // and the countdown (MASTER_PLAN 5.5), if it has started
          if (self.phase === 'play' && self.countT >= 0 && self.countT < FLOW.count) self.countT = FLOW.count + FLOW.goHold
        },
        hold(opts: { forward?: number; strafe?: number; attack?: boolean; block?: boolean; jump?: boolean; dodge?: boolean; ability?: boolean; skill?: boolean; sprint?: boolean; yaw?: number }) {
          if (self.bending) self.bending.input.blockHeld = !!opts.block
          self.input.script = {
            forward: opts.forward ?? 0,
            strafe: opts.strafe ?? 0,
            attack: !!opts.attack,
            block: !!opts.block,
            jump: !!opts.jump,
            dodge: !!opts.dodge,
            ability: !!opts.ability,
            skill: !!opts.skill,
            sprint: opts.sprint,
          }
          if (typeof opts.yaw === 'number') self.camYaw = opts.yaw
        },
        release() {
          self.input.script = null
        },
        act(name: 'art' | 'jump' | 'dodge' | 'dash' | 'swap' | 'skill' | 'swapSkill') {
          if (name === 'skill') self.input.skillEdge = true
          if (name === 'swapSkill') self.input.skillSwapEdge = true
          if (name === 'jump') self.input.jumpEdge = true
          if (name === 'dodge') self.input.dodgeEdge = true
          if (name === 'dash') self.input.dashEdge = true
          if (name === 'art') self.input.abilityEdge = true
          if (name === 'swap') self.input.swapEdge = true
        },
        /** menu: open the setup for side `id` in the remembered mode (what the old bastion buttons did; scripts) */
        menuSide(id: ElementId) {
          closeFactionPicker() // a script did not come to answer it
          self.openSetup(id)
          return true
        },
        /** menu: open a game mode's setup, as its tile does */
        menuMode(m: ModeId) {
          closeFactionPicker()
          self.openMode(m)
          return true
        },
        advanceSim(seconds: number, step = 1 / 30) {
          let t = 0
          while (t < seconds && self.phase === 'play') {
            self.applyLabPresses() // combat-depth 2
            // scripted input (hold / act) reaches the sim as in a real frame; one-shot presses once
            self.input.sample()
            self.takeEdges()
            self.updateSim(step, step)
            t += step
          }
          return t
        },
        camYaw() {
          return self.camYaw
        },
        screenX(x: number, z: number) {
          return new THREE.Vector3(x, 1.2, z).project(self.camera).x
        },
        combatDemo() {
          const p = self.player()
          if (!p) return
          self.popup(p.x + 1, 1.8, p.z + 2, 37, 'fire')
          self.popup(p.x - 1, 1.8, p.z + 2, 12, 'water')
          self.combat.kill({ name: 'You', faction: p.faction }, { name: 'Fire soldier', faction: 'fire' }, { byPlayer: true })
          self.combat.kill(null, { name: 'Water soldier', faction: 'water' })
          self.minimap?.ping(LAYOUTS[self.element].x, LAYOUTS[self.element].z, '#ff5a36')
        },
        feelKick() {
          self.feel.onCoreDestroyed()
        },
        camOffset() {
          return self.camera.position.distanceTo(self.camPos)
        },
        // Test hook: the scene, renderer and camera, for finding rendering problems from the console.
        debug() {
          return { scene: self.scene, renderer: self.renderer, camera: self.camera, post: self.post }
        },
        // Test hook: put the player at a map point (landing checks on grass or in the lagoon).
        // start a lagoon ripple ring (MASTER_PLAN 3.6 pictures)
        ripple(x: number, z: number, strength = 1) {
          self.world.ripple(x, z, strength)
        },
        warp(x: number, z: number) {
          const p = self.player()
          if (!p) return
          p.x = x
          p.z = z
        },
        // Test hook: move the camera closer than the player can (close-up screenshots of characters).
        camClose(dist: number, pitch?: number) {
          self.camMin = Math.min(5.2, dist)
          self.camDist = dist
          if (typeof pitch === 'number') self.camPitch = pitch
        },
        // Test hook: the nearest living foe of the player (for camera framing checks).
        // Test hook: switch the weather ('clear' | 'rain' | 'mist') for screenshots.
        weather(w: Weather) {
          if (w === 'clear' || w === 'rain' || w === 'mist') self.setWeather(w)
          return self.weather
        },
        // Test hook (look plan Step 24): team-colour rims on foes on (true), off (false) or phones only (null).
        teamRim(on: boolean | null) {
          self.teamRimOn = on
          return on
        },
        // Test hook (look plan Step 13): switch one post pass ('sunShafts', 'bloom', ...) off or on for timing.
        passOn(name: string, on: boolean) {
          return self.post.setPassOn(name, on)
        },
        // Test hook (look plan Step 10): switch the tone curve for this page ('aces' | 'agx' | 'neutral');
        // returns the curve and the exposure the eye has now.
        toneCurve(id?: ToneCurve) {
          if (id && isToneCurve(id)) self.setToneCurve(id)
          return { curve: self.toneCurve, exposure: self.eyeExposure, base: self.baseExposure }
        },
        // Test hook: switch the time of day ('gold' | 'dawn' | 'dusk' | 'night') for screenshots.
        timeOfDay(id: TimeOfDay) {
          if (SKIES[id]) self.applyTimeOfDay(id)
          return self.timeOfDay
        },
        // Test hook: pin the camera at `from` looking at `to` (heights are above the ground there);
        // pass null to release it.
        pinCamera(from: [number, number, number] | null, to?: [number, number, number]) {
          if (!from || !to) {
            self.camPin = null
            return
          }
          self.camPin = {
            from: new THREE.Vector3(from[0], from[1] + heightAt(from[0], from[2]), from[2]),
            to: new THREE.Vector3(to[0], to[1] + heightAt(to[0], to[2]), to[2]),
          }
        },
        /** MASTER_PLAN 6.1: fire effects made since start, live rings / lights, live particles. */
        fireInfo() {
          const p = self.player()
          return {
            ...self.fire.made,
            ...self.fire.info(),
            glow: self.fx.live,
            smoke: self.smokeFx.live,
            heat: self.fire.heatSources().length,
            combo: p ? { step: p.combo.step, t: p.combo.t } : null,
          }
        },
        /** Water effects made and live (MASTER_PLAN 6.2), plus how soaked / frosted the nearest foe is. */
        reactInfo() {
          const p = self.player()
          return {
            down: self.fighters.filter((f) => f.alive && f.downT >= 0).length,
            downs: self.fighters.map((f) => f.sinceDown).filter((t) => t < 30).length,
            hits: self.fighters.reduce((n, f) => n + f.hitsN, 0),
            recoils: self.fighters.reduce((n, f) => n + f.recoilsN, 0),
            sides: self.fighters.filter((f) => f.hitsN > 0).map((f) => f.hitSideV),
            finish: self.finishT,
            phase: self.phase,
            player: p ? { down: p.downT, stun: p.stunT } : null,
          }
        },
        /** MASTER_PLAN 8.1: the player's combo hit, how strongly the fists show the element, the dash. */
        punchInfo() {
          const p = self.player()
          return {
            step: p ? p.combo.step : -1,
            fist: +self.fistShown.toFixed(2),
            dashT: p ? +p.mv.dashT.toFixed(3) : -1,
            dashBack: p ? p.mv.dashBack : false,
            x: p ? +p.x.toFixed(2) : 0,
            z: p ? +p.z.toFixed(2) : 0,
            yaw: p ? +p.yaw.toFixed(3) : 0,
            kick: !!p && p.combo.step >= 0 && isKick(p.bendEl, p.combo.step),
            next: p ? p.combo.queued : false,
            count: { ...self.count },
            hud: self.comboHud?.info() ?? null,
            marks: self.hitMarks?.info() ?? null,
            feel: self.feel.info(),
            strikes: self.strikes.info(),
            clip: p?.figure.anim?.animator.motion?.shown.clip?.clip.name ?? '',
            foes: self.fighters.filter((f) => f.alive && f.role !== 'player' && f.swing >= 0 && !!p && Math.hypot(f.x - p.x, f.z - p.z) < 25).map((f) => ({ id: f.id, step: f.swingStep, kick: isKick(f.bendEl, f.swingStep), atMe: self.minds.get(f)?.target === p })),
            sword: !!(p?.figure.anim?.animator.sword?.visible || p?.figure.sword.visible),
            action: p?.figure.anim?.animator.actionKey ?? '',
            particles: self.fx.live + self.smokeFx.live,
          }
        },
        /** MASTER_PLAN 8.7: the map being played, every map's id, and how many worlds were rebuilt. */
        mapInfo() {
          return { map: currentMap().id, maps: mapList().map((m) => m.id), built: self.mapsBuilt, scene: self.scene.children.length, colliders: self.world.colliders.length, geometries: self.renderer.info.memory.geometries, textures: self.renderer.info.memory.textures }
        },
        /** Look plan Step 97: GPU resources that left the scene but were never disposed. Each call tags every geometry and
         *  texture in the scene (with the names of the objects above it) and drops it on its dispose event; the
         *  answer groups the tagged ones no longer in the scene by that label. Call it once per match. */
        leakInfo() {
          const seen = new Set<object>()
          const label = (o: THREE.Object3D) => {
            const names: string[] = []
            for (let q: THREE.Object3D | null = o; q && q !== self.scene; q = q.parent) if (q.name) names.push(q.name)
            return names.slice(0, 3).join('<') || o.type
          }
          const track = (r: { addEventListener: (t: 'dispose', f: () => void) => void }, kind: string, l: string) => {
            seen.add(r)
            if (leakTags.has(r)) return
            leakTags.set(r, kind + ' ' + l)
            r.addEventListener('dispose', () => leakTags.delete(r))
          }
          self.scene.traverse((o) => {
            const m = o as THREE.Mesh
            if (!m.geometry && !m.material) return
            const l = label(o)
            if (m.geometry) track(m.geometry, 'geo', l)
            const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
            for (const mat of mats) {
              for (const v of Object.values(mat)) if (v && (v as THREE.Texture).isTexture) track(v as THREE.Texture, 'tex', l)
              const u = (mat as THREE.ShaderMaterial).uniforms
              if (u) for (const x of Object.values(u)) if (x && x.value && (x.value as THREE.Texture).isTexture) track(x.value as THREE.Texture, 'tex', l)
            }
          })
          // every texture three.js uploads from the first call on (it listens for 'dispose' when it uploads one),
          // grouped by kind and size, so textures that are never in the scene show up too
          if (!texWatch.on) {
            texWatch.on = true
            const add = THREE.Texture.prototype.addEventListener
            THREE.Texture.prototype.addEventListener = function (this: THREE.Texture, type: string, f: never) {
              if (type === 'dispose' && !texWatch.live.has(this)) {
                texWatch.live.add(this)
                add.call(this, 'dispose' as never, (() => texWatch.live.delete(this)) as never)
              }
              return add.call(this, type as never, f)
            } as typeof add
          }
          const kinds: Record<string, number> = {}
          for (const t of texWatch.live) {
            const x = t as THREE.Texture & { isCanvasTexture?: boolean; isDataTexture?: boolean; isData3DTexture?: boolean; isDepthTexture?: boolean; isRenderTargetTexture?: boolean }
            const img = t.image as { width?: number; height?: number } | undefined
            const kind = x.isRenderTargetTexture ? 'target' : x.isDepthTexture ? 'depth' : x.isCanvasTexture ? 'canvas' : x.isData3DTexture ? 'data3d' : x.isDataTexture ? 'data' : 'image'
            const k = `${kind} ${img?.width ?? '?'}x${img?.height ?? '?'}${t.name ? ' ' + t.name : ''}`
            kinds[k] = (kinds[k] || 0) + 1
          }
          const groups: Record<string, number> = {}
          for (const [r, l] of leakTags) if (!seen.has(r)) groups[l] = (groups[l] || 0) + 1
          const top = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 40)
          return { tagged: leakTags.size, gone: Object.values(groups).reduce((a, b) => a + b, 0), top, uploaded: texWatch.live.size, kinds, memory: { ...self.renderer.info.memory } }
        },
        /** Add (or replace) a map from plain data, for trying a new map before it is in map-defs.ts. */
        addMap(def: MapDef) {
          registerMap(def)
        },
        /** The ground's chunks (10.15): count per level, triangles, levels built, chunks waiting. */
        /** realism pass: contact shadows shown this frame, and the first few (x, y, z, alpha) */
        contactInfo() {
          const m = self.contact.mesh
          const e = new THREE.Matrix4()
          const first: number[][] = []
          for (let i = 0; i < Math.min(3, m.count); i++) {
            m.getMatrixAt(i, e)
            first.push([+e.elements[12].toFixed(2), +e.elements[13].toFixed(2), +e.elements[14].toFixed(2), +(m.geometry.getAttribute('aDark') as THREE.BufferAttribute).getX(i).toFixed(2)])
          }
          return { ...self.contact.info(), inScene: m.parent === self.scene, visible: m.visible, first }
        },
        /** how the fighters sit in the arena: contact shadows, the sun shadow's distance off the ground, bounce light, dust */
        groundingInfo(dust = true) {
          self.kicks.mesh.layers.set(dust ? 0 : 31)
          return { contact: self.contact.info(), off: +self.shadowOff.toFixed(3), bounce: ARENA_LIGHT.bounce.value.toArray().map((v) => +v.toFixed(3)), kicks: self.kicks.info() }
        },
        groundInfo() {
          return self.world.groundInfo()
        },
        /** Fortress Siege (10.6) on the Hollow Citadel, the rest of the setup as last chosen. */
        fortressPreview(element: ElementId = 'fire', half = 0) {
          if (!MAP_DEFS.includes(HOLLOW_CITADEL)) registerMap(HOLLOW_CITADEL)
          let map = HOLLOW_CITADEL.id
          // a bigger copy of the citadel's ground (10.15 checks: half = 800 is the Long Road's 1.6 km square)
          if (half > HOLLOW_CITADEL.worldHalf) {
            map = `hollow-citadel-${half}`
            registerMap({ ...HOLLOW_CITADEL, id: map, worldHalf: half })
          }
          self.start(element, { ...self.setup, map, mode: 'assault' })
          return currentMap().id
        },
        /** Fortress Siege (10.6): the line, tickets, time, each zone, the war band per squad, the garrison, the Throne. */
        assaultInfo() {
          const st = self.assault
          if (!st) return null
          const throne = self.coreState[self.throneOwner]
          return {
            spawns: openSpawns(st, self.fort).map((q) => q.id),
            spawnChoice: self.spawnChoice,
            spawnDetail: self.pickDetails,
            picker: !!self.spawnPicker?.shown,
            me: (() => { const p = self.player(); return p ? { x: +p.x.toFixed(1), z: +p.z.toFixed(1), alive: p.alive } : null })(),
            line: st.line,
            lines: st.linesTaken,
            lastLine: st.lastLine,
            tickets: st.tickets,
            time: Math.round(st.time * 10) / 10,
            phase: st.phase,
            why: st.why,
            objective: self.view.assault?.line ?? '',
            zones: st.zones.map((z) => ({ id: z.id, line: z.line, x: Math.round(z.x), z: Math.round(z.z), progress: Math.round(z.progress * 100) / 100, taken: z.taken, contested: z.contested })),
            band: self.band.map((b) => ({ name: b.squad.name, element: b.squad.element, cls: b.squad.cls, order: b.order, share: b.share, alive: b.members.filter((m) => m.alive).length, x: Math.round(b.members[0]?.x ?? 0), z: Math.round(b.members[0]?.z ?? 0) })),
            bandLost: self.bandLost,
            garrison: self.garrison.map((g, k) => ({ id: g.id, line: g.line, alive: g.members.filter((m) => m.alive).length, horde: self.hordeAt(k) })),
            horde: self.horde
              ? { alive: self.horde.alive, slots: self.horde.n, kills: self.hordeKills, routs: self.horde.routs, arrows: arrowsFlying(self.horde), loosed: self.horde.arrowsLoosed, drawn: self.hordeVis?.drawn ?? 0, look: self.hordeVis?.info() ?? null }
              : null,
            throne: { owner: self.throneOwner, hp: Math.round(throne.hp), alive: throne.alive, open: throneOpen(st), x: LAYOUTS[self.throneOwner].x, z: LAYOUTS[self.throneOwner].z },
            spawn: bandSpawn(st, self.fort, self.player() ?? undefined).id,
            breaches: self.structures.filter((s) => s.kind === 'breach').map((s) => ({ id: s.breakId, hp: Math.round(s.hp), max: s.maxHp, stage: s.stage ?? 0, alive: s.alive, x: Math.round(s.x), z: Math.round(s.z) })),
            open: [...self.siegeOpen],
            /** each war band soldier: where, what it is after (unit / point / struct / core), how stuck */
            bots: self.band.flatMap((b) => b.members.filter((m) => m.alive).map((m) => {
              const fo = self.minds.get(m) ? self.pickFocus(m) : null
              const pt = fo ? self.focusPoint(fo) : null
              const g = self.siegeG
              const fl = pt && g ? self.siegeFields.get(Math.round(pt.x / SIEGE.goalBucket + 500) * 1000 + Math.round(pt.z / SIEGE.goalBucket + 500)) : undefined
              const way = pt ? self.siegeWay(m, pt) : null
              return {
                x: Math.round(m.x), z: Math.round(m.z), order: b.order, focus: fo?.kind ?? null, to: pt ? [Math.round(pt.x), Math.round(pt.z)] : null, stuck: +m.stuckT.toFixed(1),
                clear: pt && g ? lineClear(g, m.x, m.z, pt.x, pt.z) : null, field: fl ? (stepAlong(g as SiegeGrid, fl, m.x, m.z, 0) ? 'reach' : 'shut') : 'none', way: way ? [Math.round(way.x), Math.round(way.z)] : null,
              }
            })),
            fields: self.siegeFields.size,
            tools: self.tools.map((t) => ({ id: t.id, kind: t.c.kind, at: t.c.at, ready: self.matchTime >= t.born + t.ready, left: +Math.max(0, t.until - self.matchTime).toFixed(1), foot: [Math.round(t.c.pts[0].x), Math.round(t.c.pts[0].z)], by: t.by?.role ?? null })),
            climbing: [...self.climbs.entries()].map(([f, o]) => ({ who: f.role, tool: o.tool.id, t: +o.t.toFixed(1), x: Math.round(f.x), z: Math.round(f.z), y: +f.mv.y.toFixed(1) })),
            ram: self.ram ? { at: self.ram.b.breakId, x: Math.round(self.ram.st.x), z: Math.round(self.ram.st.z), pushers: self.ram.pushers, crew: self.ram.crew.length } : null,
            looks: self.siegeVis?.info() ?? null,
          }
        },
        /** Fortress Siege (10.9): make a siege tool where the player stands (as a band soldier would; not the element power). */
        /** Fortress Siege: the map's feature list (checks of what is solid and walkable). */
        fortFeatures() {
          return self.assault ? self.fort : null
        },
        /** The props the base art made solid (count, and every n-th one's circle) for checks. */
        fortSolids(every = 50) {
          const all = self.world.fortress?.solids ?? []
          return { n: all.length, some: all.filter((_, i) => i % every === 0) }
        },
        /** The ground height here and the player's feet over it (bridge decks). */
        groundHere(x: number, z: number) {
          const p = self.player()
          return { h: heightAt(x, z), feet: p ? heightAt(p.x, p.z) + p.mv.y : 0 }
        },
        /** Fortress Siege spawn picker: where the player comes back (null = furthest); false for a base not held */
        spawnPick(id: string | null) {
          return self.spawnPick(id)
        },
        siegeTool(kind: ToolKind) {
          const p = self.player()
          if (!p) return null
          return self.makeTool(kind, p.x, p.z, null)?.id ?? null
        },
        /** Fortress Siege: every war band soldier to round (x, z) (checks that should not wait for the march). */
        warpBand(x: number, z: number) {
          let n = 0
          for (const b of self.band) {
            for (const f of b.members) {
              if (!f.alive) continue
              const a = n * 2.399
              const at = resolveCircle(x + Math.cos(a) * (1.5 + Math.sqrt(n)), z + Math.sin(a) * (1.5 + Math.sqrt(n)), f.radius, self.nearCircles(x, z))
              f.x = at.x
              f.z = at.z
              n++
            }
          }
          return n
        },
        /** Fortress Siege (10.9): take a share of a gate's or weak section's health (1 breaks it). */
        siegeBreak(id: string, share: number) {
          const s = self.structures.find((q) => q.kind === 'breach' && q.breakId === id)
          if (!s) return false
          self.damageBreach(s, s.maxHp * share, null)
          return true
        },
        /** Fortress Siege: take every zone before line n at once (a test jump to a later line). */
        assaultLineTo(n: number) {
          const st = self.assault
          if (!st) return null
          for (const z of st.zones) {
            if (z.line < n && z.kind !== 'throne') {
              z.taken = true
              z.progress = 1
            }
          }
          st.linesTaken = Math.max(st.linesTaken, n - 1)
          st.line = Math.max(1, Math.min(st.lastLine, n))
          return st.line
        },
        // the move kit (8.9): both buttons' moves, the kit runner's counts, a shot charging, the pound, buffs
        /** Harmony Storm (9.6): meter, phase, orbit, shots, blasts, slams, his height. */
        stormInfo() {
          const p = self.player()
          const k = self.fighters.find((f) => f.role !== 'player' && f.hero === 'harmonist')
          const o = self.stormOwner
          const bot = k ? { meter: +k.stormM.toFixed(3), alive: k.alive, y: +k.mv.y.toFixed(2), x: +k.x.toFixed(1), z: +k.z.toFixed(1), firing: self.botStormFire, target: self.botStormTarget ? +Math.hypot(self.botStormTarget.x - k.x, self.botStormTarget.z - k.z).toFixed(1) : null } : null
          return { owner: o ? (o.role === 'player' ? 'player' : 'kanade') : null, bot, mood: self.music.getMood().state, harmonist: self.harmonist, meter: +self.stormMeter.toFixed(3), x: p ? +p.x.toFixed(2) : null, z: p ? +p.z.toFixed(2) : null, g: p ? +heightAt(p.x, p.z).toFixed(2) : null, yaw: p ? +p.yaw.toFixed(3) : null, y: p ? +p.mv.y.toFixed(2) : null, hp: p ? Math.round(p.hp) : null, ...self.storm.info() }
        },
        /** Set the Storm meter (0..1). */
        stormFill(v: number, who: 'player' | 'kanade' = 'player') {
          const k = who === 'kanade' ? self.fighters.find((f) => f.role !== 'player' && f.hero === 'harmonist') : null
          if (k) k.stormM = Math.max(0, Math.min(1, v))
          if (who === 'player') self.stormMeter = Math.max(0, Math.min(1, v))
        },
        /** The air blast now (as the element button does in the storm). */
        stormBlast() {
          return self.storm.blast()
        },
        /** Tim 14 Dec: the storm's other moves by name (volley / dive / rush; ward on|off). */
        stormAct(what: 'volley' | 'dive' | 'rush' | 'ward' | 'unward') {
          const o = self.stormOwner
          if (!o) return false
          const pitch = self.stormPitch()
          if (what === 'volley') return self.storm.volley(self.camYaw, pitch)
          if (what === 'dive') return self.storm.dive(self.camYaw, pitch)
          if (what === 'rush') return self.storm.rush(Math.sin(self.camYaw), Math.cos(self.camYaw))
          self.storm.ward(what === 'ward')
          return true
        },
        /** Press the storm key once (calls or lands the storm now). */
        stormPress() {
          self.toggleStorm()
        },
        /** Step 56 effects audit: Energy back to full, the kit's wait cleared. */
        fillEnergy() {
          self.energy = SIGNATURE.energy.max
          self.kitBusy = 0
        },
        kitInfo() {
          const p = self.player()
          return {
            attack: self.slot, skill: self.slotB, energy: self.energy, busy: self.kitBusy, charging: self.shotHold ? self.shotHold.t : null,
            botKits: self.botKits,
            pounding: self.pounding, speedK: p ? self.kit.speedK(p.id) : 1, takenK: p ? self.kit.takenK(p.id) : 1,
            buttons: [el('btn-art').textContent, el('btn-art2').textContent], ...self.kit.info(),
            player: p ? { hp: p.hp, maxHp: p.maxHp, y: p.mv.y, grounded: p.mv.grounded, doubleJumped: p.mv.airJumpsUsed > 0, stunT: p.stunT, x: p.x, z: p.z, yaw: p.yaw } : null,
          }
        },
        sigInfo() {
          return {
            slot: self.slot,
            energy: self.energy,
            flame: self.flameOn,
            whipT: self.whipRun ? self.whipRun.t : null,
            fissures: self.fissures.length,
            ...self.sig.info(),
            tech: { ...self.tech.info(), made: { ...self.tech.made }, busy: self.techBusy, bots: self.botTechs, live: self.tech.live() },
            action: self.player()?.figure.anim?.animator.playing ?? null,
            button: el('btn-art').textContent,
            // the Harmonist (9.5): on, the move in the Swap cycle, the element in use, flow
            harmony: { on: self.harmonist, i: self.harmonyI, el: self.player()?.bendEl ?? null, since: self.harmonySince, used: self.harmonyUsed },
          }
        },
        artInfo() {
          return {
            pending: self.pendingArt ? { t: self.pendingArt.t, element: self.pendingArt.f.faction } : null,
            warn: !!(self.artWarn?.visible || self.artCone?.visible),
            cine: self.artCine ? self.artCine.t : null,
            coreCine: self.coreCine ? +self.coreCine.t.toFixed(2) : null,
            coreCines: self.coreCines,
            seen: self.artSeen,
            cd: self.artCd,
            reduceMotion: self.reduceMotion,
          }
        },
        airInfo() {
          const p = self.player()
          return {
            ...self.air.made,
            ...self.air.info(),
            ripplesNow: self.air.ripples().length,
            gusting: self.fighters.filter((f) => f.alive && f.gustT > 0).length,
            lifted: self.fighters.filter((f) => f.alive && f.role !== 'player' && f.mv.y > 0.3).length,
            combo: p ? { step: p.combo.step, t: p.combo.t } : null,
          }
        },
        /**
         * Constructs pass (construct-look.ts): every visible shape tagged `userData.construct`, measured vertex
         * by vertex in the world (instances included): its height above the ground under its middle, its
         * length along `yaw` (three.js rotation.y: along (cos, -sin)) and across it, and its box on screen (px).
         * `people`: each fighter's feet and 1.8 m head line on screen, the measure the shapes are judged against.
         */
        constructBounds(yaw = 0) {
          const v = new THREE.Vector3()
          const sv = new THREE.Vector3()
          const m = new THREE.Matrix4()
          const ux = Math.cos(yaw)
          const uz = -Math.sin(yaw)
          const W = self.renderer.domElement.clientWidth
          const H = self.renderer.domElement.clientHeight
          const seen = (o: THREE.Object3D): boolean => {
            for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false
            return true
          }
          const px = (x: number, y: number, z: number): [number, number] => {
            sv.set(x, y, z).project(self.camera)
            return [(sv.x * 0.5 + 0.5) * W, (0.5 - sv.y * 0.5) * H]
          }
          const out: Record<string, number | string>[] = []
          self.scene.traverse((root) => {
            const tag = root.userData.construct as string | undefined
            if (!tag || !seen(root)) return
            const b = { n: 0, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity, a0: Infinity, a1: -Infinity, c0: Infinity, c1: -Infinity, sx0: Infinity, sx1: -Infinity, sy0: Infinity, sy1: -Infinity }
            root.traverse((o) => {
              const mesh = o as THREE.Mesh
              if (!mesh.isMesh || !seen(mesh)) return
              const pos = mesh.geometry.getAttribute('position')
              if (!pos) return
              mesh.updateWorldMatrix(true, false)
              const im = mesh as THREE.InstancedMesh
              const count = im.isInstancedMesh ? im.count : 1
              for (let i = 0; i < count; i++) {
                if (im.isInstancedMesh) {
                  im.getMatrixAt(i, m)
                  m.premultiply(mesh.matrixWorld)
                } else m.copy(mesh.matrixWorld)
                if (Math.abs(m.determinant()) < 1e-9) continue
                for (let k = 0; k < pos.count; k++) {
                  v.fromBufferAttribute(pos, k).applyMatrix4(m)
                  b.n++
                  b.x0 = Math.min(b.x0, v.x)
                  b.x1 = Math.max(b.x1, v.x)
                  b.y0 = Math.min(b.y0, v.y)
                  b.y1 = Math.max(b.y1, v.y)
                  b.z0 = Math.min(b.z0, v.z)
                  b.z1 = Math.max(b.z1, v.z)
                  const a = v.x * ux + v.z * uz
                  const c = v.x * -uz + v.z * ux
                  b.a0 = Math.min(b.a0, a)
                  b.a1 = Math.max(b.a1, a)
                  b.c0 = Math.min(b.c0, c)
                  b.c1 = Math.max(b.c1, c)
                  const s = px(v.x, v.y, v.z)
                  b.sx0 = Math.min(b.sx0, s[0])
                  b.sx1 = Math.max(b.sx1, s[0])
                  b.sy0 = Math.min(b.sy0, s[1])
                  b.sy1 = Math.max(b.sy1, s[1])
                }
              }
            })
            if (!b.n) return
            const cx = (b.x0 + b.x1) / 2
            const cz = (b.z0 + b.z1) / 2
            const g = heightAt(cx, cz)
            const r = (n: number) => Math.round(n * 100) / 100
            out.push({ tag, x: r(cx), z: r(cz), ground: r(g), top: r(b.y1 - g), bottom: r(b.y0 - g), along: r(b.a1 - b.a0), across: r(b.c1 - b.c0), sx0: r(b.sx0), sx1: r(b.sx1), sy0: r(b.sy0), sy1: r(b.sy1) })
          })
          const people = self.fighters.filter((f) => f.alive).map((f) => {
            const feet = heightAt(f.x, f.z) + f.mv.y
            const lo = px(f.x, feet, f.z)
            const hi = px(f.x, feet + 1.8, f.z)
            return { id: f.id, role: f.role, x: Math.round(f.x * 100) / 100, z: Math.round(f.z * 100) / 100, feetY: Math.round(lo[1] * 10) / 10, headY: Math.round(hi[1] * 10) / 10, sx: Math.round(lo[0] * 10) / 10 }
          })
          return { shapes: out, people, view: [W, H] }
        },
        earthInfo() {
          const p = self.player()
          return {
            ...self.earth.made,
            ...self.earth.info(),
            dustLive: self.smokeFx.live,
            staggered: self.fighters.filter((f) => f.alive && f.stunT > 0).length,
            walls: self.risingWalls.length,
            combo: p ? { step: p.combo.step, t: p.combo.t } : null,
          }
        },
        waterInfo() {
          const p = self.player()
          const soaked = self.fighters.filter((f) => f.alive && f.soakT > 0).length
          const frosted = self.fighters.filter((f) => f.alive && f.frostT > 0).length
          return {
            ...self.water.made,
            ...self.water.info(),
            glow: self.fx.live,
            mist: self.smokeFx.live,
            soaked,
            frosted,
            combo: p ? { step: p.combo.step, t: p.combo.t } : null,
          }
        },
        /** Footprints / drag marks laid since the match began (MASTER_PLAN 3.4). */
        groundMarks() {
          return self.marks.laid
        },
        /** Test hook: drive a fake controller ({ axes: [lx, ly, rx, ry], buttons: [17 booleans] }); null hands back to the real pads. */
        pad(state: { id?: string; axes: number[]; buttons: boolean[] } | null) {
          self.input.padScript = state
        },
        padInfo() {
          const f = document.querySelector('.ebg-focus') as HTMLElement | null
          const label = f ? (f.dataset.faction || f.id || f.textContent || '').toString().trim().slice(0, 40) : null
          const pl = self.player()
          return { connected: self.input.padConnected, active: self.input.padActive, focus: label, paused: self.paused, phase: self.phase, swinging: pl ? pl.swing >= 0 : false }
        },
        /** Test hook: read the controller once without drawing a frame (menus act at once; in a match use advanceSim). */
        padSample() {
          self.input.sample()
        },
        /** combat-depth 2: player and target (lab dummy, else nearest foe) combat state, plus the event log's tail. */
        combatInfo() {
          self.labOn = true
          const p = self.player()
          const dummy = self.labDummy ? self.fighters.find((o) => o.id === self.labDummy!.id && o.alive) : undefined
          const target = dummy ?? (p ? self.nearestFighterNear(p.faction, p.x, p.z, 60) : null)
          const log = self.combatLog
          const lastParry = [...log].reverse().find((e) => e.kind === 'parried' && e.on === p?.id)
          // hits in a row by the player on the target, none more than 1.2 s apart
          let combo = 0
          let lastT = Infinity
          for (let i = log.length - 1; i >= 0; i--) {
            const e = log[i]
            if (e.kind !== 'hit' || e.by !== p?.id || e.on !== target?.id) continue
            if (lastT - e.t > 1.2 && combo > 0) break
            combo++
            lastT = e.t
          }
          return {
            t: +self.matchTime.toFixed(3),
            player: self.labFighterInfo(p),
            target: self.labFighterInfo(target),
            lastParry: lastParry ? { t: lastParry.t, pressAgo: lastParry.pressAgo } : null,
            comboHits: combo,
            dummy: self.labDummy ? { ...self.labDummy, t: +self.labDummy.t.toFixed(2) } : null,
            log: log.slice(-12),
            // Tim 13 Dec: shots that glanced off a guard so far, and how many are glancing now
            glances: { made: self.glances.made, live: self.glances.live() },
          }
        },
        /**
         * Tim 16 Dec ("invisible walls"): every collider the fighters bump into now, checked for something drawn
         * there: rays from above at the circle's middle and round its edge must strike a visible mesh standing at
         * least `tall` m above the ground. Returns the bare ones with where they came from.
         */
        colliderAudit(tall = 0.9, max = 400) {
          const circles = self.fillCircles()
          const parts = self.world.colliderParts
          const nWorld = self.world.colliders.length
          const nFort = self.assault ? fortressColliders(self.fort, self.siegeOpen).length : 0
          const partOf = (i: number): string => {
            if (i >= nWorld) return i < nWorld + nFort ? 'fortress' : 'structure'
            let name = '?'
            for (const [from, p] of parts) if (i >= from) name = p
            return name
          }
          const solid: THREE.Object3D[] = []
          self.scene.traverseVisible((o) => {
            const m = o as THREE.Mesh
            if (!m.isMesh || (o as THREE.SkinnedMesh).isSkinnedMesh) return
            const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined
            if (!mat || mat.visible === false || (mat.transparent && mat.opacity < 0.2)) return
            solid.push(o)
          })
          const ray = new THREE.Raycaster()
          const down = new THREE.Vector3(0, -1, 0)
          const from = new THREE.Vector3()
          const bare: { i: number; part: string; x: number; z: number; r: number; top: number }[] = []
          const counts: Record<string, { all: number; bare: number }> = {}
          for (let i = 0; i < circles.length; i++) {
            const c = circles[i]
            const part = partOf(i)
            const k = (counts[part] ??= { all: 0, bare: 0 })
            k.all++
            const g = heightAt(c.x, c.z)
            let top = -Infinity
            const spots: [number, number][] = [[0, 0]]
            for (let a = 0; a < 6; a++) spots.push([Math.cos(a * 1.047) * c.r * 0.7, Math.sin(a * 1.047) * c.r * 0.7])
            for (const [dx, dz] of spots) {
              from.set(c.x + dx, g + 40, c.z + dz)
              ray.set(from, down)
              ray.far = 60
              const hit = ray.intersectObjects(solid, false)
              for (const h of hit) {
                const gy = heightAt(h.point.x, h.point.z)
                if (h.point.y - gy >= tall) {
                  top = Math.max(top, h.point.y - gy)
                  break
                }
              }
              if (top >= tall) break
            }
            if (top < tall) {
              k.bare++
              if (bare.length < max) bare.push({ i, part, x: +c.x.toFixed(1), z: +c.z.toFixed(1), r: +c.r.toFixed(2), top: top === -Infinity ? -1 : +top.toFixed(2) })
            }
          }
          return { total: circles.length, counts, bare }
        },
        /** combat-depth 3: the combat runner's target and its last events */
        fightInfo() {
          return self.fight.info()
        },
        /** combat-depth 2: the whole combat event log since the lab was turned on (and clear it with `clear`). */
        /** Tim 12 Dec: Auto block on / off for this match (not saved) and how many blows it blocked; wheel open */
        autoBlock(on?: boolean) {
          if (on !== undefined) self.autoBlockOn = on
          return { on: self.autoBlockOn, blocked: self.autoBlocked, wheel: !!self.wheel?.isOpen() }
        },
        combatLog(clear = false) {
          self.labOn = true
          const out = self.combatLog.slice()
          if (clear) self.combatLog.length = 0
          return out
        },
        /** combat-depth 2: an empty field for a lab fight: every other fighter and the horde gone, no reinforcements. */
        labQuiet() {
          self.labOn = true
          self.labQuiet = true
          const p = self.player()
          for (const f of self.fighters) if (f.alive && f !== p) self.fell(f, null)
          const h = self.horde
          if (h) for (let i = 0; i < h.n; i++) if (h.state[i] < H_DEAD) hurtHorde(h, i, 9999, h.x[i], h.z[i], 0)
          return self.fighters.filter((f) => f.alive).length
        },
        /** combat-depth 9: two bot captains of elements `a` and `b` (foes) fighting each other `ahead` m in front of the player, `hp` each. */
        botDuel(a: ElementId, b: ElementId, hp = 600, ahead = 14) {
          self.labOn = true
          const p = self.player()
          if (!p) return null
          for (const id of self.labDuel) {
            const o = self.fighters.find((f) => f.id === id && f.alive)
            if (o) self.fell(o, null)
          }
          self.labDuel.clear()
          const cx = p.x + Math.sin(self.camYaw) * ahead
          const cz = p.z + Math.cos(self.camYaw) * ahead
          const fa = self.spawnFighter(a, 'skirmish', cx - 2, cz, Math.PI / 2)
          const fb = self.spawnFighter(b, 'skirmish', cx + 2, cz, -Math.PI / 2)
          for (const f of [fa, fb]) {
            f.hp = f.maxHp = hp
            self.labDuel.add(f.id)
          }
          return { a: fa.id, b: fb.id, foes: self.foe(a, b) }
        },
        /** combat-depth 2: a practice dummy of `element`, `ahead` m (default `LAB.spawnAhead`) in front of the player. */
        /** combat-depth 28: fill fighter `id`'s Balance bar now (it is Broken) */
        labBreak(id: number) {
          const v = self.fighters.find((o) => o.id === id && o.alive)
          const p = self.player()
          if (!v || !p) return false
          return self.fight.balanceAdd({ id: v.id, kind: self.balanceKind(v), player: false }, p.id, 99999)
        },
        /** combat-depth 28: a plain soldier of `element` `ahead` m in front of the player (not a dummy: balance kind soldier) */
        labSoldier(element: ElementId, ahead = 1.5) {
          const p = self.player()
          if (!p) return null
          const f = self.spawnFighter(element, 'skirmish', p.x + Math.sin(self.camYaw) * ahead, p.z + Math.cos(self.camYaw) * ahead, self.camYaw + Math.PI)
          return { id: f.id, kind: self.balanceKind(f) }
        },
        /** combat-depth 32: call a rival now (element, default the first enemy city); returns its id */
        labRival(el?: ElementId) {
          self.rivalCalled = false
          const f = self.callRival(el)
          return f ? { id: f.id, name: rivalFullName(self.rival!.el), hp: f.hp, maxHp: f.maxHp } : null
        },
        /** combat-depth 32: jump the match clock to `t` s (the rival comes at 5:00) */
        warpTime(t: number) {
          self.matchTime = t
          return self.matchTime
        },
        /** combat-depth 34: start a standoff with fighter `id` now (seeded) */
        labStandoff(id: number, seed = 7) {
          const f = self.fighters.find((o) => o.id === id && o.alive)
          if (!f || !self.startStandoff(f, seed)) return null
          return { ...self.sOff!.plan }
        },
        standoffInfo() {
          const so = self.sOff
          return { active: !!so, t: so ? +so.t.toFixed(3) : 0, log: self.standoffLog.map((e) => ({ result: e.result, at: +e.at.toFixed(3), slideAt: +e.plan.slideAt.toFixed(3) })) }
        },
        /** combat-depth 35: the duel now */
        duelInfo() {
          const d = self.duel
          const p = self.player()
          const f = self.duelFoe
          if (!d || !p || !f) return { active: false }
          return { active: true, phase: d.phase, round: d.round, wins: d.wins, t: +d.t.toFixed(1), status: d.status, view: self.view.duel?.status, standoff: !!self.sOff, player: { id: p.id, x: p.x, z: p.z, hp: +p.hp.toFixed(1), alive: p.alive }, foe: { id: f.id, x: f.x, z: f.z, hp: +f.hp.toFixed(1), maxHp: f.maxHp, alive: f.alive } }
        },
        /** The loading screen (Tim 16 Dec): is it up, is a match held behind it, and how the last loads went */
        progressionInfo: () => progression.info(),
        loadInfo() {
          return { up: loadingUp(), hold: self.loadHold, launching: self.launching, warmed: self.warmed, warm: { stage: self.warmStage, inner: +self.warmInner.toFixed(2) }, pending: self.captainsPending(), log: self.loadLog }
        },
        /** the stance and the swings of the player and the duel's foe (src/character/flair.ts) */
        flairInfo() {
          return { me: self.flair.info(self.player()?.figure.anim), foe: self.flair.info(self.duelFoe?.figure.anim) }
        },
        /** Trial 2 (bending-run.ts): both fighters' moves, stamina and health, what stands on the field, the record. */
        trial2Info() {
          return { on: false, camYaw: self.camYaw, ...self.bending?.info() }
        },
        /** Trial 2: the player presses a move's button (Punch and Jump: `hold` and `act`). */
        trial2Press(id: BendMoveId) {
          self.bending?.input.push(id)
        },
        /** Trial 2: 'me' or 'foe' starts a move now; `fresh`: whatever its cool-down and stamina. (x, z): a dodge's way. */
        trial2Force(who: 'me' | 'foe', id: BendMoveId, fresh = true, x = 0, z = 0) {
          self.bending?.force(who, id, fresh, x, z)
        },
        /** Trial 2: the foe only stands there (true), or fights again. */
        trial2Hold(on: boolean) {
          self.bending?.hold(on)
        },
        /** Earth's pillar: how high, how soon again, why the last one did not come, and what stands. */
        /** Start a match as the setup's Start does, behind the loading screen. */
        startMode(id: ElementId, setup: unknown) {
          return self.launch(id, setup) // (done once the match is up)
        },
        openBending: (on: boolean) => {
          self.oldKit = !on // (from the next match)
        },
        pillarInfo: () => {
          const m = this.player()?.mv
          return { max: PILLAR.height, active: PILLAR.active, cooldown: PILLAR.cooldown, left: m?.pillarCd ?? 0, used: m?.pillarUsed ?? false, denied: this.pillarNo, y: m?.y ?? 0, ...this.pillar.info() }
        },
        /** the second jump's boosts and the flip's ribbons */
        jumpInfo() {
          return self.jumps.info()
        },
        /** Where the player's middle is in the picture, 0..1 from the left and from the top (portrait-glide.cjs). */
        playerOnPage() {
          const p = self.player()
          if (!p) return null
          self.camera.updateMatrixWorld()
          const v = new THREE.Vector3(p.x, heightAt(p.x, p.z) + p.mv.y + PORTRAIT.middle, p.z).project(self.camera)
          return { x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5 }
        },
        /** The flip (the third jump): the way it turns over, how far the body leans now (sines of its tip to the front and to
         *  its right), and how far each knee is bent (degrees, left and right). */
        flipInfo() {
          const p = self.player()
          const root = p?.figure.anim?.root
          if (!p || !root) return { ...self.jumpMade, dir: p?.mv.flipDir ?? null, over: false, pitch: 0, roll: 0, knees: [0, 0] }
          // (from the hips to the neck, against the way the fighter faces: whether a clip turns the body or the game does)
          root.updateWorldMatrix(true, true)
          const at = (n: string) => root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3())
          const up = at('neck_01').sub(at('pelvis')).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), -p.yaw)
          const knees = ['l', 'r'].map((k) => {
            const knee = at(`calf_${k}`)
            return Math.round(THREE.MathUtils.radToDeg(at(`foot_${k}`).sub(knee).angleTo(knee.sub(at(`thigh_${k}`)))))
          })
          return { ...self.jumpMade, bank: +(p.figure.anim?.animator.glideBankNow ?? 0).toFixed(3), flat: +(p.figure.anim?.animator.gliding ?? 0).toFixed(3), dir: p.mv.flipDir, going: p.figure.anim?.animator.flipping ?? false, over: up.y < 0, pitch: +up.z.toFixed(2), roll: +(-up.x).toFixed(2), knees }
        },
        /** Trial 2: what is known of the character dropped into the game (V68.glb). */
        v68() {
          return { ...v68Status(), worn: !!self.player()?.figure.anim && self.mode.id === 'trial2' && v68Status().state === 'ready' }
        },
        /** The character designer: open it, set a design (the player's fighter changes at once), what it shows and what is worn. */
        openDesigner: () => self.design(),
        /** Elemental Bases: the faction in the save, and whether the Faction Picker is up. */
        factionInfo: () => ({ faction: loadBasesSave().faction, open: factionPickerOpen() || !!document.querySelector('.ebfp-root:not([hidden])') }),
        /** Elemental Bases: open the base ('base'), or one building's screen (army, blacksmith, arena, war-gate), close it, and all it holds. */
        openCity: (faction?: Parameters<typeof city.open>[0], o?: Parameters<typeof city.open>[1]) => city.open(faction, o),
        closeCity: () => city.close(),
        cityInfo: () => city.info(),
        cityDefend: (on = true) => city.defend(on),
        cityRaid: () => city.raid(),
        cityView: city.view,
        cityWarp: city.warp,
        cityTime: city.time,
        cityRun: city.run,
        cityHold: city.hold,
        cityPoints: city.points,
        cityPosture: city.posture,
        openBase: (place?: string) => stage2.open(place),
        closeBase: () => stage2.close(),
        baseInfo: () => stage2.info(),
        /** Stage 4: the title screen, the online queue, the guide, the defense while away; its editor; the siege's performance readout. */
        stage4Info: () => stage4.info(),
        openDefense: stage4.openDefense,
        siegePerf: stage4.readout,
        /** Stage 5: the list of bases, a visit (by a base's id), what is going on, and the same handles as the city's. */
        openVisits: () => stage5.open(),
        visitBase: (id: string) => stage5.visit(id),
        leaveVisit: () => stage5.leave(),
        visitInfo: () => stage5.info(),
        visitHold: stage5.hold,
        visitRun: stage5.run,
        visitWarp: stage5.warp,
        /** A base siege (Stage 3) made up on the spot, what it is doing, and its buttons. */
        startSiege: (side: 'attacker' | 'defender', own: FactionId, foe: FactionId, o?: object) => self.launchSiege(toElement(own), madeUp(side, own, foe, o)),
        siegeInfo: () => self.siege?.info() ?? null,
        siegeMatch: () => self.siege?.match ?? null,
        siegeSkip: () => self.siege?.cutscene?.skip(),
        /** The main menu (src/hub): is it up, does it draw, its fighter */
        hubInfo,
        setDesign(id: ElementId, d: unknown) {
          setDesign(id, normalizeDesign(d))
          if (self.phase !== 'menu') void self.changeClothes()
        },
        designInfo() {
          return { open: designerInfo(), design: getDesign(self.phase === 'menu' ? self.setupFor : self.element), worn: gearInfo(self.player()?.figure.anim), file: self.dressed?.file ?? null }
        },
        /** The motion library and character-forge's files (motion-stage.ts): what is loaded and what both bodies do now. */
        motionInfo() {
          return self.motion.info([self.player(), self.duelFoe].flatMap((f) => (f ? [{ name: f.role === 'player' ? 'me' : 'foe', cap: f.figure.anim ?? null }] : [])))
        },
        /** Drop the files at these addresses into the game, as if they had been picked on this device. */
        async forgeDrop(urls: string[]) {
          const files = await Promise.all(urls.map(async (u) => new File([await (await fetch(u)).blob()], u.split('/').pop()!)))
          return dropForge(files)
        },
        /** Trial 2: wear the character file at this address (as if it had been picked on this device). */
        async v68Drop(url: string) {
          return dropV68(await (await fetch(url)).blob(), 'V68.glb')
        },
        /** Trial (Tim 16 Dec): the foe's fight rhythm: its beat and counts */
        trialInfo() {
          const b = self.trialBeat
          return { on: !!b, phase: b?.phase ?? null, hold: b ? +b.hold.toFixed(2) : 0, elemT: b ? +b.elemT.toFixed(2) : 0, ...self.trialStats, techs: self.botTechs, kits: self.botKits, bot: { ...self.botStats } }
        },
        /** combat-depth 35: change this duel's options now (standoff on / off) */
        duelSetup(o: { standoff?: boolean }) {
          if (self.setup.duel && o.standoff !== undefined) self.setup.duel.standoff = o.standoff
          if (self.sOff && o.standoff === false) self.sOff = null
          return self.setup.duel
        },
        rivalInfo() {
          const r = self.rival
          return { called: self.rivalCalled, beaten: self.rivalBeaten, rival: r ? { id: r.f.id, el: r.el, pips: r.pips, phase: r.phase, perils: r.perils, hp: +r.f.hp.toFixed(1), maxHp: r.f.maxHp, x: +r.f.x.toFixed(1), z: +r.f.z.toFixed(1) } : null }
        },
        /** combat-depth 31: the peril dummy's kind (null = its element's) */
        labPeril(kind: PerilKind | null) {
          self.labPerilKind = kind
        },
        /** combat-depth 31: attack tokens held now (attacker ids) */
        tokenInfo() {
          return [...self.tokens.keys()]
        },
        /** combat-depth 28: knock fighter `id` down now */
        labDown(id: number) {
          const v = self.fighters.find((o) => o.id === id && o.alive)
          if (!v) return false
          v.downT = 0
          v.stunT = Math.max(v.stunT, downTime())
          return true
        },
        /** combat-depth 21: fighter `id` casts its control move (Fire: Lightning) at the player now */
        labCast(id: number) {
          const f = self.fighters.find((o) => o.id === id && o.alive)
          const p = self.player()
          if (!f || !p) return false
          f.yaw = Math.atan2(p.x - f.x, p.z - f.z)
          return self.botKit(f, p, 'control')
        },
        /** combat-depth 19: a hit of `element` (Water `ice` move) on fighter `id` from the player's spot, as if an ally
         * of that element struck (the player's bending element stands in for the hit only) */
        labStrike(id: number, element: ElementId, ice = false, damage = 10) {
          const v = self.fighters.find((o) => o.id === id && o.alive)
          const p = self.player()
          if (!v || !p) return null
          const was = p.bendEl
          p.bendEl = element
          self.iceHit = ice
          self.hurtFighter(v, p, resist(v.faction, strikeFor(element, damage, false)), null, true)
          self.iceHit = false
          p.bendEl = was
          return { aura: self.auras.get(id)?.s.kind ?? null, frozen: self.reacts.get(id)?.frozenLeft ?? 0 }
        },
        /** combat-depth 24: stand fighter `id` just in front of the nearest tree / wall / rock collider, the player
         * 2.4 m further out facing it (the Surge Strike's wall splat) */
        labNearWall(id: number) {
          const p = self.player()
          const v = self.fighters.find((o) => o.id === id && o.alive)
          if (!p || !v) return null
          let best: { x: number; z: number; r: number } | null = null
          let bd = 80
          for (const c of self.circles) {
            if (c.r < 0.5 || c.r > 6) continue
            const d = Math.hypot(c.x - p.x, c.z - p.z)
            if (d < bd) {
              bd = d
              best = c
            }
          }
          if (!best) return null
          const ux = (p.x - best.x) / (bd || 1)
          const uz = (p.z - best.z) / (bd || 1)
          v.x = best.x + ux * (best.r + 0.7)
          v.z = best.z + uz * (best.r + 0.7)
          v.kx = v.kz = 0
          p.x = v.x + ux * 2.4
          p.z = v.z + uz * 2.4
          p.kx = p.kz = 0
          p.yaw = Math.atan2(-ux, -uz)
          v.yaw = Math.atan2(ux, uz)
          self.camYaw = p.yaw
          if (self.labDummy?.id === id) {
            self.labDummy.homeX = v.x
            self.labDummy.homeZ = v.z
          }
          return { r: best.r, dist: +bd.toFixed(1), yaw: p.yaw }
        },
        /** combat-depth 24: the player's element button (attack) or skill button goes off now, with `slot` chosen */
        labMove(button: 'attack' | 'skill', slot?: KitSlot) {
          if (button === 'attack') {
            if (slot) self.slot = slot
            self.input.abilityEdge = true
          } else {
            if (slot) self.slotB = slot
            self.input.skillEdge = true
          }
        },
        /** Tim 14 Dec: the Awakening's look and moves (auras, trail marks, shocks / echoes / trail hits) */
        awakenInfo() {
          const p = self.player()
          let near = 99
          if (p) for (const o of self.fighters) if (o.alive && self.foe(o.faction, p.faction)) near = Math.min(near, Math.hypot(o.x - p.x, o.z - p.z))
          return { ...self.awakenRun.info(), awakened: p ? self.awakened(p) : false, hp: p?.hp ?? 0, stun: p ? +p.stunT.toFixed(2) : 0, swing: p?.swing ?? -1, dashT: p ? +p.mv.dashT.toFixed(2) : -1, dodgeT: p ? +p.mv.dodgeT.toFixed(2) : -1, near: +near.toFixed(2), dealt: self.stats.damage }
        },
        /** Tim 14 Dec: Element Charges (live, made: charges / hits / by bots) and the player's cool-down */
        chargeInfo() {
          const p = self.player()
          return { ...self.charge.info(), cd: p ? +p.chargeCd.toFixed(2) : 0, charging: !!p && isCharging(p.mv) }
        },
        /** Tim 14 Dec: the element walls of raised guards */
        guardInfo() {
          return self.guardWalls.info()
        },
        /** Tim 14 Dec: awaken the player now (fills the Surge meter first) */
        awakenNow() {
          const p = self.player()
          if (!p) return false
          self.surgeV.set(p.id, SURGE.max)
          return self.startAwaken(p)
        },
        /** combat-depth 23: set the player's Surge meter (0-300) */
        labSurge(v: number) {
          const p = self.player()
          if (p) self.surgeV.set(p.id, Math.max(0, Math.min(SURGE.max, v)))
          return p ? self.surgeOf(p) : null
        },
        /** combat-depth 16: force Combo assist on / off for this page (null = the setting) */
        labAssist(on: boolean | null) {
          self.assistForce = on
        },
        spawnDummy(element: ElementId, behaviour: DummyBehaviour = 'stand', ahead = LAB.spawnAhead, hp = 0, cls?: ClassId) {
          self.labOn = true
          const p = self.player()
          if (!p || !ORDER.includes(element) || !self.foe(p.faction, element)) return null
          // one dummy at a time: the last one leaves
          const old = self.labDummy ? self.fighters.find((o) => o.id === self.labDummy!.id && o.alive) : undefined
          if (old) self.fell(old, null)
          const yaw = self.camYaw
          const x = p.x + Math.sin(yaw) * ahead
          const z = p.z + Math.cos(yaw) * ahead
          const f = self.spawnFighter(element, 'skirmish', x, z, yaw + Math.PI, undefined, cls ? { cls } : undefined)
          f.yaw = Math.atan2(p.x - x, p.z - z)
          if (hp > 0) f.hp = f.maxHp = hp // combat-depth 5: a sturdier dummy for balance tests
          self.labDummy = { id: f.id, behaviour: normalizeBehaviour(behaviour), t: 0, swings: 0, perils: 0, homeX: x, homeZ: z }
          return { id: f.id, x: +x.toFixed(2), z: +z.toFixed(2), behaviour: self.labDummy.behaviour }
        },
        /** combat-depth 2: a scripted press at match time now + `atSeconds` (held `hold` s); played by advanceSim. */
        press(action: PressAction, atSeconds = 0, hold?: number) {
          self.labOn = true
          if (!PRESS_ACTIONS.includes(action)) return false
          self.labPresses.push(makePress(action, self.matchTime + atSeconds, hold))
          return true
        },
        nearestFoe() {
          const p = self.player()
          const f = p ? self.nearestFighterNear(p.faction, p.x, p.z, 400) : null
          return f ? { x: f.x, z: f.z, hp: f.hp, y: f.mv.y, stunT: f.stunT, id: f.id } : null
        },
        /** Test hook: one fighter by id (health, stun, height, place). */
        unit(id: number) {
          const f = self.fighters.find((o) => o.id === id)
          return f ? { id: f.id, x: f.x, z: f.z, hp: f.hp, y: f.mv.y, stunT: f.stunT, downT: f.downT, alive: f.alive, act: f.figure.anim?.animator.playing ?? null, clip: f.figure.anim?.animator.playingClip ?? null, grounded: f.mv.grounded } : null
        },
        /** Test hook (look plan Step 95): every live bot's id, side and place, for the stuck-fighter check. */
        fighterSpots() {
          return self.fighters.filter((f) => f.alive && f.role !== 'player').map((f) => ({ id: f.id, f: f.faction, x: +f.x.toFixed(2), z: +f.z.toFixed(2) }))
        },
        /** Test hook: move the player's nearest foe to a map point (open ground for pictures). */
        warpFoe(x: number, z: number, fresh = false) {
          const p = self.player()
          const f = p ? self.nearestFighterNear(p.faction, p.x, p.z, 400) : null
          if (!f) return null
          f.x = x
          f.z = z
          if (fresh) f.hp = f.maxHp
          return { x, z, id: f.id }
        },
        /** Step 51 pictures: the see-through hole on (default) or off. */
        seeThrough(on: boolean, withPin = false) {
          self.seeOff = !on
          self.seeForce = on && withPin
        },
        /** Step 45 pictures: give the foe nearest the player a knockback (m/s). */
        knockFoe(vx: number, vz: number) {
          const p = self.player()
          const f = p ? self.nearestFighterNear(p.faction, p.x, p.z, 400) : null
          if (!f) return null
          f.kx = vx
          f.kz = vz
          return { id: f.id, x: f.x, z: f.z }
        },
        /** tools/shots/feel.cjs: `n` frames of the camera alone (follow, walls, a blow's knock and hold), the game standing
         *  still: per frame what the blow does to it and where it is, with the colliders it is in. `look`: mouse px a frame. */
        camStep(n = 1, dt = 1 / 60, look = 0) {
          const rows: { feel: ReturnType<GameFeel['info']>; x: number; y: number; z: number; yaw: number; dist: number; inside: number; over: number }[] = []
          const all = self.circles.length ? self.circles : self.world.colliders
          for (let i = 0; i < n; i++) {
            self.feel.remove()
            self.updateCamera(dt, { dx: look, dy: 0, wheel: 0 })
            self.feel.apply(dt)
            const c = self.camera.position
            const p = self.player()
            rows.push({ feel: self.feel.info(), x: c.x, y: c.y, z: c.z, yaw: self.camYaw, dist: p ? Math.hypot(c.x - p.x, c.z - p.z) : 0, inside: all.filter((o) => Math.hypot(c.x - o.x, c.z - o.z) < o.r + 0.1).length, over: c.y - heightAt(c.x, c.z) })
          }
          return rows
        },
        /** a clear spot (0.6 m of room) beside each of `n` big colliders spread over the field: a back to the wall */
        wallSpots(n = 12, from = 0.9) {
          const all = self.circles.length ? self.circles : self.world.colliders
          const big = all.filter((c) => c.r >= from && c.r < 9 && Math.hypot(c.x, c.z) < FIELD_LIMIT - 6)
          const out: { x: number; z: number; r: number }[] = []
          for (let i = 0; i < big.length && out.length < n; i += Math.max(1, Math.floor(big.length / n / 2))) {
            const c = big[i]
            for (let a = 0; a < 8; a++) {
              const x = c.x + Math.sin(a * 0.785) * (c.r + 0.6)
              const z = c.z + Math.cos(a * 0.785) * (c.r + 0.6)
              if (all.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 0.5)) continue
              out.push({ x, z, r: c.r })
              break
            }
          }
          return out
        },
        /** Step 45 pictures: the stone collider (0.9 m or wider) nearest (x, z) as { x, z, r }. */
        nearestWall(x: number, z: number) {
          let best: Circle | null = null
          let bd = Infinity
          for (const c of self.circles) {
            if (c.r < IMPACT.stoneFrom) continue
            const d = Math.hypot(c.x - x, c.z - z) - c.r
            if (d < bd) {
              bd = d
              best = c
            }
          }
          return best && { x: best.x, z: best.z, r: best.r }
        },
        /** Test hook (MASTER_PLAN 8.4): the player's hurt state, the damage graphics, recent hits' weights. */
        hurtInfo() {
          const p = self.player()
          return {
            hp: p ? +p.hp.toFixed(1) : 0,
            maxHp: p?.maxHp ?? 0,
            stunT: p ? +p.stunT.toFixed(2) : 0,
            staggers: p?.staggersN ?? 0,
            lastWeight: p ? +p.lastWeight.toFixed(2) : 0,
            overlay: self.hurtFx.info(),
            hits: self.hitLog.slice(-60),
            staggered: self.fighters.reduce((n, f) => n + f.staggersN, 0),
          }
        },
        /** Test hook: the nearest foe hits the player for `damage` with `knock`, from where the foe stands. */
        /** Look plan Step 22 pictures: mark the player's armour as if hit by `element` until the mark is at `share`
         *  of its cap (fire scorch, water damp, earth dust); returns the marks. */
        markPlayer(element: ElementId, share = 1) {
          const p = self.player()
          if (!p) return null
          for (let i = 0; i < 200; i++) markHit(p.marks, element, share)
          const k = element === 'fire' ? 'scorch' : element === 'water' ? 'damp' : element === 'earth' ? 'dust' : null
          if (k) p.marks[k] = Math.min(p.marks[k], MARKS.cap * share)
          return { ...p.marks }
        },
        hurtPlayer(damage: number, knock = 2) {
          const p = self.player()
          if (!p) return null
          const f = self.nearestFighterNear(p.faction, p.x, p.z, 400)
          self.hurtFighter(p, f, { damage, burn: 0, burnDps: 0, slow: 0, knock }, null, true)
          return { hp: p.hp, stunT: p.stunT, staggers: p.staggersN }
        },
        /** Test hook: set the player's health share (0..1). */
        /** Test hook (trailer capture): hide the lock-on diamond while filming */
        filmLook(on: boolean) {
          self.lockMark.visible = !on
          self.filmHold = on
        },
        /** Test hook (trailer capture): both duellists back to full health, so a filmed fight never ends */
        duelHeal() {
          for (const f of [self.player(), self.duelFoe as Fighter | null]) if (f && f.alive) f.hp = f.maxHp
        },
        /** Test hook (combo.cjs): every foe whole again, so a chain can be watched to its end. */
        healFoes() {
          for (const f of self.fighters) if (f.alive && f.role !== 'player') {
            f.hp = f.maxHp
            self.fight.bal.delete(f.id)
          }
        },
        setHealth(share: number) {
          const p = self.player()
          if (p) p.hp = p.maxHp * share
        },
        /** Test hook (MASTER_PLAN 8.3): fill every team to `perTeam` bots now, spread round its spawn. */
        army(perTeam: number) {
          for (const id of ORDER) {
            self.armyCap[id] = perTeam
            self.fillArmy(id, perTeam)
          }
          return self.fighters.filter((f) => f.alive).length
        },
        /** 8.3: draw `n` soldiers as full captains whatever their distance (null: back to normal); for pictures */
        fullCaptains(n: number | null) {
          self.fullForce = n
        },
        /** 8.3: stand the bots of an element at these spots (for side-by-side pictures); returns how many moved */
        placeBots(faction: ElementId, spots: [number, number, number][]) {
          let i = 0
          for (const f of self.fighters) {
            if (i >= spots.length) break
            if (f.role === 'player' || !f.alive || f.faction !== faction) continue
            f.x = spots[i][0]
            f.z = spots[i][1]
            f.yaw = spots[i][2]
            f.mv.vx = f.mv.vz = 0
            f.swing = -1
            i++
          }
          return i
        },
        /** 8.3: the busiest spot where two or more armies meet (for pictures): x, z, fighters within 15 m */
        clash() {
          let best = { x: 0, z: 0, n: 0 }
          for (const f of self.fighters) {
            if (!f.alive || f.role === 'player') continue
            let n = 0
            const sides = new Set<ElementId>()
            for (const o of self.fighters) {
              if (!o.alive || Math.hypot(o.x - f.x, o.z - f.z) > 15) continue
              n++
              sides.add(o.faction)
            }
            if (sides.size >= 2 && n > best.n) best = { x: f.x, z: f.z, n }
          }
          return best
        },
        crowdInfo() {
          return self.crowd.info()
        },
        /** Test hook (smoothness pass): captains built (ms each on the main thread), pooled, lent; programs compiled. */
        poolInfo() {
          const free: Record<string, number> = {}
          for (const [k, v] of self.capFree) free[k] = v.length
          let lent = 0
          for (const f of self.fighters) if (f.figure.crowd && f.figure.anim) lent++
          return { builds: CAPTAIN_BUILDS.slice(), free, lent, programs: self.renderer.info.programs?.length ?? 0, fighters: self.fighters.length }
        },
        /** Test hook (MASTER_PLAN 8.3): average ms per frame of the sim, the visuals and the render over `n` frames. */
        /** `at`: the visuals' clock in seconds (frame-by-frame capture, so time-driven shaders run at game pace) */
        frameCost(n = 30, simulate = true, at?: number) {
          const info = self.renderer.info
          let sim = 0
          let vis = 0
          let ren = 0
          let calls = 0
          let tris = 0
          for (let i = 0; i < n; i++) {
            const t0 = performance.now()
            self.input.sample()
            self.takeEdges()
            if (simulate) self.updateSim(1 / 30, 1 / 30)
            const t1 = performance.now()
            self.updateCamera(1 / 30, { dx: 0, dy: 0, wheel: 0 })
            self.updateVisuals(at !== undefined ? at + i / 30 : t1 / 1000)
            self.camera.updateMatrixWorld()
            const t2 = performance.now()
            info.reset()
            const auto = info.autoReset
            info.autoReset = false
            self.post.render()
            info.autoReset = auto
            const t3 = performance.now()
            sim += t1 - t0
            vis += t2 - t1
            ren += t3 - t2
            calls += info.render.calls
            tris += info.render.triangles
          }
          const r = (v: number) => +(v / n).toFixed(2)
          return { sim: r(sim), visuals: r(vis), render: r(ren), calls: Math.round(calls / n), tris: Math.round(tris / n), alive: self.fighters.filter((f) => f.alive).length, rigged: self.fighters.filter((f) => f.alive && f.figure.anim).length, crowd: self.crowd.info(), making: [...self.capMaking.values()].reduce((x, y) => x + y, 0) }
        },
        /** `seconds` of the match with every body posed each `step` on the game's own clock and nothing drawn (after
         *  `filmLook(true)`): what the bodies did, one row per step. `frameCost(1, false, filmClock())` then draws it. */
        playOut(seconds: number, step = 1 / 60) {
          const rows: { t: number; me: string; foe: string }[] = []
          for (let t = 0; t < seconds - 1e-6; t += step) {
            self.input.sample()
            self.takeEdges()
            self.updateSim(step, step)
            self.updateCamera(step, { dx: 0, dy: 0, wheel: 0 })
            self.updateVisuals(Math.max(0, self.visTime) + step)
            self.updateTracks(self.matchTime) // (footprints and what boots kick up)
            const say = (f: Fighter | null | undefined) => {
              const m = f?.figure.anim?.animator.motion
              return m ? `${m.body.graph.state} ${m.shown.clip?.clip.name ?? ''} ${m.shown.t.toFixed(2)}` : ''
            }
            rows.push({ t: +(t + step).toFixed(3), me: say(self.player()), foe: say(self.duelFoe) })
          }
          return rows
        },
        filmClock() {
          return self.visTime
        },
        /** Test hook (smoothness pass): like frameCost, but each frame's own ms (sim / visuals / render), the shader
         *  programs it compiled and the captains it built, so a spike can be traced to its cause. */
        frameTrace(n = 60, draw = true) {
          const info = self.renderer.info
          const out: { sim: number; vis: number; ren: number; prog: number; built: number[]; alive: number; lent: number; names?: string[] }[] = []
          for (let i = 0; i < n; i++) {
            const p0 = info.programs?.length ?? 0
            const b0 = CAPTAIN_BUILDS.length
            const t0 = performance.now()
            self.input.sample()
            self.takeEdges()
            self.updateSim(1 / 30, 1 / 30)
            const t1 = performance.now()
            self.updateCamera(1 / 30, { dx: 0, dy: 0, wheel: 0 })
            self.updateVisuals(t1 / 1000)
            self.camera.updateMatrixWorld()
            const t2 = performance.now()
            if (draw) self.post.render()
            const t3 = performance.now()
            let lent = 0, alive = 0
            for (const f of self.fighters) {
              if (f.alive) alive++
              if (f.figure.crowd && f.figure.anim) lent++
            }
            const row: (typeof out)[number] = { sim: +(t1 - t0).toFixed(1), vis: +(t2 - t1).toFixed(1), ren: +(t3 - t2).toFixed(1), prog: (info.programs?.length ?? 0) - p0, built: CAPTAIN_BUILDS.slice(b0), alive, lent }
            if (row.prog > 0) row.names = (info.programs ?? []).slice(-row.prog).map((p) => `${p.name}|${String((p as unknown as { cacheKey: string }).cacheKey).slice(0, 160)}`)
            out.push(row)
          }
          return out
        },
        /** Test hook: stun every foe of the player for `seconds` (they stand still and do not hit back). */
        /** Look plan Step 37: the fight stance and lock-on target (id -1 = none). */
        lockInfo() {
          const t = self.lockTarget()
          const p = self.player()
          return { mode: self.stanceMode, stance: self.stance.on, held: self.lockHeld, target: self.lockId, x: t?.x ?? null, z: t?.z ?? null, dist: t && p ? Math.hypot(t.x - p.x, t.z - p.z) : null, hidden: self.lockHidden, stepIns: self.stepIns, mark: +self.lockMark.position.y.toFixed(2) }
        },
        /** Look plan Steps 42-43: vaults made, one in progress, low obstacles in the ruins. */
        traverseInfo() {
          let low = 0
          for (const site of RUINS) low += site.low.length
          const p = self.player()
          return { vaults: self.vaults, vaulting: !!self.vault, low, y: +(p?.mv.y ?? 0).toFixed(2), slides: self.slides, wallHits: self.wallHits, landings: { ...self.landings }, sliding: !!p && isSliding(p.mv), slideV: +(p?.mv.slideV ?? 0).toFixed(2) }
        },
        /** Step 42 strip: a run-up that vaults (the game's own `findVault` and landing test): the vaultable low obstacle
         *  nearest (x, z) with a heading whose 6 m run-up is open, as { o, yaw, sx, sz }, or null. */
        vaultSpot(x: number, z: number) {
          const p = self.player()
          const rad = p ? p.radius : 0.5
          const blocked = (bx: number, bz: number) => self.nearCircles(bx, bz).some((c) => Math.hypot(c.x - bx, c.z - bz) < c.r + rad)
          const lows: LowObstacle[] = []
          for (const site of RUINS) for (const o of site.low) if (o.h >= VAULT.minH && o.h <= VAULT.maxH && o.r * 2 <= VAULT.maxDepth) lows.push(o)
          lows.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
          for (const o of lows.slice(0, 40)) {
            for (let k = 0; k < 16; k++) {
              const yaw = (k / 16) * Math.PI * 2
              const ux = Math.sin(yaw)
              const uz = Math.cos(yaw)
              const back = o.r + rad + 0.5
              const fx = o.x - ux * back
              const fz = o.z - uz * back
              let open = true
              for (let d = back; d <= 7 && open; d += 0.5) if (blocked(o.x - ux * d, o.z - uz * d)) open = false
              if (!open) continue
              const near = lows.filter((l) => Math.abs(l.x - fx) < 3 && Math.abs(l.z - fz) < 3)
              if (findVault(fx, fz, ux, uz, 8, rad, near, blocked)) return { o, yaw, sx: o.x - ux * 6, sz: o.z - uz * 6 }
            }
          }
          return null
        },
        /** Step 42 pictures: the vaultable low obstacle (VAULT height and depth) nearest (x, z) as { x, z, r, h }. */
        nearestLow(x: number, z: number) {
          let best: LowObstacle | null = null
          for (const site of RUINS) for (const o of site.low) if (o.h >= VAULT.minH && o.h <= VAULT.maxH && o.r * 2 <= VAULT.maxDepth) if (!best || Math.hypot(o.x - x, o.z - z) < Math.hypot(best.x - x, best.z - z)) best = o
          return best
        },
        /** Test hook: lock on (true: pick a target now; the manual stance holds it) or let go. */
        lockOn(on: boolean) {
          self.lockHeld = on
          if (!on) self.lockId = -1
          return self.lockId
        },
        stillFoes(seconds: number, upright = false) {
          const p = self.player()
          if (!p) return 0
          self.uprightStill = upright
          self.stillUntil = self.matchTime + seconds
          let n = 0
          for (const f of self.fighters) {
            if (f.alive && f !== p && self.foe(p.faction, f.faction)) {
              f.stunT = seconds
              n++
            }
          }
          return n
        },
        botInfo() {
          const bots = self.fighters.filter((f) => f.alive && f.role !== 'player')
          let thinking = 0
          let retreating = 0
          let targeting = 0
          for (const b of bots) {
            const m = self.minds.get(b)
            if (!m) continue
            thinking++
            if (self.matchTime < m.retreatUntil) retreating++
            if (m.target) targeting++
          }
          const foci: Record<string, number> = {}
          let minCore = Infinity
          for (const bt of bots) {
            const m = self.minds.get(bt)
            const k = m?.focus ? m.focus.kind : 'none'
            foci[k] = (foci[k] ?? 0) + 1
            for (const id of ORDER) {
              if (id === bt.faction) continue
              minCore = Math.min(minCore, Math.hypot(bt.x - LAYOUTS[id].x, bt.z - LAYOUTS[id].z))
            }
          }
          return { bots: bots.length, thinking, retreating, targeting, foci, minCore, matchTime: self.matchTime }
        },
        /** MASTER_PLAN 5.2: Conquest posts and tickets (null in other modes). */
        /** Squads and towers (MASTER_PLAN 5.3): squads marching, how many flank, bots holding posts, tower phases. */
        troops() {
          let holding = 0
          for (const f of self.fighters) {
            if (!f.alive || f.role === 'player' || f.role === 'defend' || !self.posts) continue
            if (self.holdingPost(f, self.view.teams[f.faction])) holding++
          }
          const towers = self.structures
            .filter((s) => s.alive && s.kind === 'tower')
            .map((s) => ({ faction: s.faction, x: s.x, z: s.z, phase: s.tw.phase, glow: windupGlow(s.tw, TOWERS[s.faction]) }))
          const shots = self.shots.filter((s) => s.alive).map((s) => ({ faction: s.faction, lob: s.lob, x: s.x, y: s.y, z: s.z }))
          const marks = self.towerMarks.filter((m) => m.mesh.visible).length
          const members = [...self.squads.entries()].map(([id, sl]) => ({ id, ...sl, x: self.squadBy.get(id)?.x ?? 0, z: self.squadBy.get(id)?.z ?? 0, faction: self.squadBy.get(id)?.faction }))
          const why: Record<string, number> = {}
          for (const f of self.fighters) {
            if (!f.alive || f.role === 'player') continue
            const m = self.minds.get(f)
            const k = f.role === 'defend' ? 'defend' : !m ? 'nomind' : m.target ? 'fighting' : self.matchTime < m.retreatUntil ? 'retreat' : !m.goal ? 'nogoal' : Math.hypot(f.x - m.goalX, f.z - m.goalZ) <= SQUAD.formUntil ? 'arrived' : 'marching'
            why[k] = (why[k] ?? 0) + 1
          }
          return { ...self.squadStats, holding, towers, shots, marks, members, why }
        },
        /** Classes (MASTER_PLAN 5.4): the player's class and numbers, bots per class, fighters in an officer's aura. */
        classes() {
          const p = self.player()
          const bots: Record<string, number> = {}
          for (const f of self.fighters) if (f.alive && f.role !== 'player') bots[f.cls] = (bots[f.cls] ?? 0) + 1
          return {
            player: p ? { cls: p.cls, hp: p.maxHp, speed: p.speed, damage: p.damage, period: p.period, reach: p.reach, auraK: p.auraK } : null,
            bots,
            inAura: self.classStats.inAura,
          }
        },
        /** Match flow (MASTER_PLAN 5.5): countdown clock and label, paused, and the pause / end actions. */
        flow() {
          return { countT: self.countT, label: self.countShown, paused: self.paused, phase: self.phase, stats: { ...self.stats } }
        },
        pause(on: boolean) {
          self.togglePause(on)
        },
        pauseAction(what: string) {
          self.pauseAction(what)
        },
        conquest() {
          const p = self.posts
          if (!p) return null
          return {
            tickets: p.tickets.slice(),
            start: p.startTickets.slice(),
            teams: { ...self.view.teams },
            bleeding: p.bleeding(),
            winner: p.winner,
            posts: p.views.map((v) => ({ id: v.id, name: v.name, x: v.x, z: v.z, owner: v.owner, claim: v.claim, progress: +v.progress.toFixed(3), contested: v.contested })),
          }
        },
        /** MASTER_PLAN 5.1: the difficulty and what the bots did with their skills this match. */
        botSkill() {
          const bots = self.fighters.filter((f) => f.alive && f.role !== 'player')
          const at = (f: Fighter) => ({ x: f.x, y: heightAt(f.x, f.z) + f.mv.y, z: f.z, faction: f.faction })
          return {
            difficulty: self.level,
            circling: bots.filter((f) => f.strafeSide !== 0).length,
            sliding: bots.filter((f) => isSliding(f.mv)).length,
            ...self.botStats,
            heals: +self.botStats.heals.toFixed(1),
            flying: bots.filter((f) => f.mv.flying).map(at),
            guarding: bots.filter((f) => f.grd.holding).map(at),
          }
        },
        musicInfo() {
          const m = self.music as unknown as { playing: boolean; muted: boolean; intervalId: unknown; master: GainNode | null }
          return {
            wanted: self.musicWanted,
            started: self.musicStarted,
            playing: m.playing,
            muted: m.muted,
            interval: m.intervalId !== null,
            voices: self.music.voiceCount(),
            masterGain: m.master ? m.master.gain.value : null,
            ctx: self.audio.getContext()?.state ?? null,
            // MASTER_PLAN 4.5: the mood, notes played per instrument, and the ambience layers
            intensity: self.musicIntensity,
            mood: self.music.getMood(),
            played: { ...self.music.played },
            ambience: self.ambience.getLevels(),
            oneShots: { ...self.ambience.played },
            fight: self.audio.fight.info(),
            soundtrack: self.audio.soundtrack.info(),
            held: { ready: self.audio.held.ready, running: self.audio.held.running, made: { ...self.audio.held.made } },
          }
        },
        /** Test: hits on enemy bastions vs. hits between allied bastions since the match started. */
        hitTally() {
          return { ...self.hitCounts }
        },
        /** Test: the player strikes a core through the real hit path until it breaks (or `hits` run out). */
        strikeCore(id: ElementId, hits = 500) {
          const p = self.player()
          if (!p || self.phase !== 'play') return 0
          let n = 0
          while (n < hits && self.coreState[id].alive && self.phase === 'play') {
            self.hurtCore(id, p)
            n++
          }
          return n
        },
        forceEnd(kind: 'win' | 'lose' = 'win') {
          self.beginEnding(kind)
          self.endTimer = 0
          self.showEnd()
        },
        openSettings() {
          openSettings({
            accent: self.phase === 'play' || self.phase === 'intro'
              ? hexCss(ELEMENTS[self.element].accent)
              : '#e2b84a',
          })
        },
        closeSettings() {
          document.getElementById('ebs-settings-overlay')?.querySelector<HTMLButtonElement>('.ebs-action-primary')?.click()
        },
        audioDebug() {
          const mx = self.audio.getMixer()
          return {
            volume: self.audio.getVolume(),
            muted: self.audio.muted,
            hasCtx: !!self.audio.getContext(),
            ctxState: self.audio.getContext()?.state ?? null,
            hasMaster: !!mx,
            gain: mx ? self.audio.getLevels().masterVolume : null,
            currentTime: self.audio.getContext()?.currentTime ?? null,
          }
        },
        // Sound mixer state (MASTER_PLAN 4.1): slider levels, output peak (over 1 = clipping), limiter work in dB, duck.
        mixInfo() {
          const mx = self.audio.getMixer()
          return {
            levels: self.audio.getLevels(),
            hasMixer: !!mx,
            peak: mx ? mx.peak() : 0,
            reduction: mx ? mx.reduction() : 0,
            duck: mx ? mx.duckLevel() : 1,
            sounds: { ...self.audio.tally },
            recorded: { ...self.audio.recorded },
            pack: { ...self.audio.combat.made },
          }
        },
        // Plays many loud tones at once (the limiter must keep the output under clipping) and ducks the music.
        loudTest(count = 24) {
          self.audio.unlock()
          self.audio.testBlast(count)
          self.audio.duck(1)
        },
        /** Test hook: fill every army to n soldiers at once (stress test for big teams). */
        crowd(n: number) {
          for (const id of ORDER) {
            const lay = LAYOUTS[id]
            let alive = self.fighters.filter((f) => f.alive && f.faction === id && f.role !== 'player').length
            for (; alive < n; alive++) {
              const a = alive * 2.399
              const r = 3 + Math.sqrt(alive) * 1.6
              const at = resolveCircle(lay.x * 0.7 + Math.cos(a) * r, lay.z * 0.7 + Math.sin(a) * r, 0.5, self.world.colliders)
              self.spawnFighter(id, alive % 4 === 0 ? 'skirmish' : 'march', at.x, at.z, lay.yaw)
            }
          }
          return self.fighters.filter((f) => f.alive).length
        },
        /** Test hook: has the menu warm-up (models, levels of detail, shaders) finished? */
        warmed() {
          return self.warmed
        },
        /** Test hook: switch the big-army savings (crowd level, culling) off and on, to compare. */
        bigArmy(on: boolean) {
          self.crowdOn = on
        },
        /** Test hook: choose detail levels as if the screen had k times the pixels (benchmarks at phone sharpness). */
        lodScale(k: number) {
          self.lodScale = k
        },
        /** Speed work: every shader program compiled so far (its material name / type and the end of its key). */
        programList() {
          return (self.renderer.info.programs ?? []).map((p) => `${p.name}|${String((p as unknown as { cacheKey: string }).cacheKey).slice(-60)}`)
        },
        /** Test hook: renderer counts for the last frame. */
        /** Look-and-move plan Step 6.2: what the quality tier turns on right now (docs/look/TIERS.md lists the same). */
        lookInfo() {
          const tier = self.perf.tier
          const k = tier === 'high' ? 2 : tier === 'medium' ? 1 : 0
          const cam = self.sun.shadow.camera as THREE.OrthographicCamera
          return {
            rocks: { ...ROCK_SWAPS },
            tier,
            seeThrough: { mats: (self.scene.userData as { seeMats?: number }).seeMats ?? 0, on: +SEE.on.value.toFixed(2) },
            mode: self.perf.getMode(),
            pixelRatio: self.renderer.getPixelRatio(),
            shadows: { built: self.renderer.shadowMap.enabled, drawn: self.renderer.shadowMap.autoUpdate, mapSize: self.sun.shadow.mapSize.width, box: +(cam.right - cam.left).toFixed(1), far: +cam.far.toFixed(1) },
            passes: self.post.passNames(),
            msaa: tier === 'high' ? 4 : 0,
            plants: { ...PLANT_SHARE[tier] },
            fullCaptains: CROWD_ARMY.full[k],
            crowdFarFrom: self.crowd.farFrom,
            fireLights: FIRE.lights[tier],
            iceShards: WATER.shards[tier],
            rain: { drops: RAIN.drops[tier], splashes: RAIN.splashes[tier] },
            particlesLive: self.fx.live + self.smokeFx.live,
            blobShadows: { on: self.blobs.on, contact: self.blobs.contact, drawn: self.blobs.drawn },
            squadBanners: self.banners.count,
            toneCurve: self.toneCurve,
            sunDir: [+self.sunDir.x.toFixed(3), +self.sunDir.y.toFixed(3), +self.sunDir.z.toFixed(3)],
            exposure: self.eyeExposure,
            grade: self.post.gradeNow(),
          }
        },
        /** Look-and-move plan Step 6: switch the quality setting for this page ('auto' | 'low' | 'medium' | 'high'), not saved. */
        /** A phone's frame budget held at one step and particle share; null lets the frames decide again (frame-budget.ts). */
        forceBudget(step: number | null, share?: number) {
          self.perf.forceBudget(step, share)
        },
        setQuality(q: 'auto' | 'low' | 'medium' | 'high') {
          self.perf.setMode(q)
          return self.perf.tier
        },
        drawInfo() {
          const r = self.renderer.info.render
          return { calls: r.calls, triangles: r.triangles, programs: self.renderer.info.programs?.length ?? 0, geometries: self.renderer.info.memory.geometries }
        },
        /** Speed work: a fingerprint of the battle (fighters, their summed positions and health) to show a change kept the game the same. */
        battlePrint() {
          let x = 0, z = 0, hp = 0, n = 0
          for (const f of self.fighters) if (f.alive) { n++; x += f.x; z += f.z; hp += f.hp }
          return { n, x: +x.toFixed(3), z: +z.toFixed(3), hp: +hp.toFixed(1), t: +self.matchTime.toFixed(2) }
        },
        /**
         * Speed work (10.13): triangles of the visible meshes in the camera's view, by top-level scene child (and by
         * the child below it, `deep`), with the share that also casts shadows. LODs count their shown level only.
         */
        triInfo(deep = false) {
          self.camera.updateMatrixWorld()
          const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(self.camera.projectionMatrix, self.camera.matrixWorldInverse))
          const sph = new THREE.Sphere()
          const by: Record<string, { tris: number; shadow: number; meshes: number }> = {}
          const walk = (o: THREE.Object3D, key: string, depth: number) => {
            if (!o.visible) return
            const k = deep && depth === 1 ? `${key}/${o.name || o.type}` : key
            const m = o as THREE.Mesh
            if (m.isMesh && m.geometry) {
              const g = m.geometry
              const n = g.index ? g.index.count : g.attributes.position?.count ?? 0
              const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1
              const range = Math.min(n, g.drawRange.count)
              let seen = true
              if (m.frustumCulled && !(m as THREE.InstancedMesh).isInstancedMesh) {
                if (!g.boundingSphere) g.computeBoundingSphere()
                seen = fr.intersectsSphere(sph.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld))
              }
              if (seen) {
                const t = Math.floor(range / 3) * inst
                const e = (by[k] ??= { tris: 0, shadow: 0, meshes: 0 })
                e.tris += t
                e.meshes++
                if (m.castShadow) e.shadow += t
              }
            }
            if ((o as THREE.LOD).isLOD) {
              const lod = o as THREE.LOD
              const cur = lod.getCurrentLevel()
              const lv = lod.levels[cur]
              if (lv) walk(lv.object, k, depth + 1)
              return
            }
            for (const c of o.children) walk(c, k, depth + 1)
          }
          const label = (c: THREE.Object3D) => {
            if (c.name) return c.name
            const m = c as THREE.Mesh
            if (!m.isMesh) return c.type
            const mat = Array.isArray(m.material) ? m.material[0] : m.material
            const inst = (m as THREE.InstancedMesh).isInstancedMesh ? `x${(m as THREE.InstancedMesh).count}` : ''
            return `${c.type}:${mat?.name || mat?.type || '?'}:${m.geometry?.index ? m.geometry.index.count / 3 : 0}${inst}`
          }
          for (const c of self.scene.children) walk(c, label(c), 0)
          return Object.entries(by).sort((a, b) => b[1].tris - a[1].tris).slice(0, 25)
        },
        /** Speed work: objects in the scene (all, inside hidden groups, with their matrix rebuilt each frame), by top-level child name. */
        sceneInfo() {
          let all = 0, hidden = 0, updated = 0
          const tops: Record<string, number> = {}
          const walk = (o: THREE.Object3D, off: boolean, top: string, live: boolean) => {
            all++
            if (off) hidden++
            if (live) {
              updated++
              tops[top] = (tops[top] ?? 0) + 1
            }
            for (const c of o.children) walk(c, off || !c.visible, top, live && c.matrixWorldAutoUpdate)
          }
          for (const c of self.scene.children) walk(c, !c.visible, c.name || c.type, c.matrixWorldAutoUpdate)
          // updated: objects three.js visits in its per-frame matrix update; tops: those, by top-level child
          return { all, hidden, updated, tops: Object.entries(tops).sort((a, b) => b[1] - a[1]).slice(0, 15) }
        },
        /** Test hook: show every captain at one level of detail (null = by distance again). */
        forceLod(level: number | null) {
          self.lodForce = level
        },
        perfInfo() {
          return {
            mode: self.perf.getMode(),
            tier: self.perf.tier,
            pixelRatio: self.renderer.getPixelRatio(),
            shadows: self.renderer.shadowMap.enabled,
            shadowSize: self.sun.shadow.mapSize.width,
            fps: self.perf.fps,
            frames: self.perf.telemetry(),
            // all living captains' body triangles and draw calls as drawn now, and how many show each level
            captainTris: self.fighters.reduce((n, f) => n + (f.alive && f.figure.anim ? f.figure.anim.lod.stats().tris : 0), 0),
            captainCalls: self.fighters.reduce((n, f) => n + (f.alive && f.figure.anim ? f.figure.anim.lod.stats().calls : 0), 0),
            captainLods: self.fighters.reduce((n, f) => {
              const l = f.figure.anim?.lod.level
              if (l !== undefined && f.alive) n[l] = (n[l] ?? 0) + 1
              return n
            }, [] as number[]),
            showFps: !!self.perf.fpsElement().parentElement,
            lookSensitivity: self.input.lookSensitivity,
            invertY: self.input.invertY,
            musicVolume: self.music.getVolume(),
            sfxVolume: self.audio.getVolume(),
            musicGain: (self.music as unknown as { master: GainNode | null }).master?.gain.value ?? null,
            sfxGain: (self.audio as unknown as { master: GainNode | null }).master?.gain.value ?? null,
            muted: self.audio.muted,
            tierLog: self.perf.tierHistory(),
            auto: self.perf.autoDebug(),
          }
        },
        clearTierLog() {
          self.perf.clearTierHistory()
        },
        advancePerf(seconds: number, fps = 20) {
          const dt = 1 / Math.max(1, fps)
          const steps = Math.max(1, Math.round(seconds * fps))
          for (let i = 0; i < steps; i++) self.perf.frame(dt)
        },
        sampleLook(dx: number, dy: number) {
          self.input.lookDx += dx
          self.input.lookDy += dy
          return self.input.takeLook()
        },
        /** Last Stand (9.2): the waves, who is on the field, downed heroes, the Heartstone. */
        standInfo() {
          const st = self.stand
          let foes = 0
          let heroes = 0
          let downed = 0
          let nearHeart = 0
          const home = LAYOUTS[self.element]
          for (const f of self.fighters) {
            const foe = self.foe(f.faction, self.element)
            if (f.alive && foe) {
              foes++
              if (Math.hypot(f.x - home.x, f.z - home.z) < 50) nearHeart++
            } else if (f.alive) heroes++
            else if (!foe) downed++
          }
          return {
            on: !!st,
            wave: st?.wave ?? 0,
            phase: st?.phase ?? '',
            cleared: st?.cleared ?? 0,
            toSpawn: st?.toSpawn ?? 0,
            foes,
            nearHeart,
            heroes,
            downed,
            revives: self.standRevives,
            returns: self.standReturns,
            heart: Math.round(self.coreState[self.element].hp),
            heartMax: self.coreMax,
            status: self.view.stand?.status ?? '',
            line: self.view.stand?.line ?? '',
            // the five heroes (9.3)
            team: self.fighters
              .filter((f) => !self.foe(f.faction, self.element))
              .map((f) => ({ hero: self.heroOf(f), city: f.faction, el: f.bendEl, alive: f.alive, hp: Math.round(f.hp), maxHp: Math.round(f.maxHp), x: +f.x.toFixed(1), z: +f.z.toFixed(1), full: !!f.figure.anim, revive: +(self.reviveP.get(f) ?? 0).toFixed(2), focus: self.minds.get(f)?.focus ?? null })),
            ring: +self.ringT.toFixed(2),
            horde: self.fighters.filter((f) => f.alive && self.foe(f.faction, self.element)).slice(0, 12).map((f) => ({ id: f.id, c: f.faction, x: Math.round(f.x), z: Math.round(f.z), role: f.role, legion: f.legion ?? null, hp: Math.round(f.hp), focus: self.minds.get(f)?.focus ?? null, stuck: +f.stuckT.toFixed(1), v: [+f.mv.vx.toFixed(1), +f.mv.vz.toFixed(1)], stun: +f.stunT.toFixed(1), near: self.nearCircles(f.x, f.z).filter((c) => Math.hypot(c.x - f.x, c.z - f.z) < c.r + 2).map((c) => [Math.round(c.x), Math.round(c.z), +c.r.toFixed(1)]) })),
            legion: (() => { const n: Record<string, number> = {}; for (const f of self.fighters) if (f.alive && f.legion) n[f.legion] = (n[f.legion] ?? 0) + 1; return n })(),
            // the announcer (9.7): every line called this match, and the music's mood now
            calls: self.callLog.slice(),
            endless: !!st?.endless,
            mood: { tension: +self.musicIntensity.toFixed(2) },
            warlordWave: self.warlordWave,
            warSlams: self.warSlams,
            warSlam: self.warSlam ? +self.warSlam.t.toFixed(2) : null,
            warlord: (() => { const w = self.fighters.find((f) => f.alive && f.legion === 'warlord'); return w ? { x: w.x, z: w.z, hp: Math.round(w.hp), yaw: w.yaw } : null })(),
            brutes: self.fighters.filter((f) => f.alive && f.legion === 'brute').map((f) => ({ x: f.x, z: f.z, yaw: f.yaw })),
            cards: document.querySelectorAll('#ebr-cards .ebr-card').length,
          }
        },
        /** Last Stand test: kill every foe on the field at once. */
        /** combat-depth 39: run the sim `seconds` in 0.1 s steps and report the longest any fighter was held
         *  stunned (down, staggered, grabbed, frozen) in one go; `keep` tops the player's health up */
        soak(seconds: number, keep = true) {
          const held = new Map<number, number>()
          let max = 0
          let who = ''
          let over = 0
          for (let t = 0; t < seconds && self.phase === 'play'; t += 0.1) {
            if (keep) {
              const p = self.player()
              if (p && p.alive) p.hp = p.maxHp
            }
            this.advanceSim(0.1)
            for (const f of self.fighters) {
              const h = f.alive && f.stunT > 0 ? (held.get(f.id) ?? 0) + 0.1 : 0
              if (h > 3 && (held.get(f.id) ?? 0) <= 3) over++
              held.set(f.id, h)
              if (h > max) {
                max = h
                who = `${f.role} ${f.faction} ${f.legion ?? ''}`.trim()
              }
            }
          }
          return { max: +max.toFixed(1), who, over3: over, t: +self.matchTime.toFixed(1), phase: self.phase }
        },
        /** Last Stand: jump to just before wave n (its break ends next tick). */
        standWave(n: number, cap: number | null = null) {
          const st = self.stand
          if (!st) return
          self.standCap = cap
          st.wave = n - 1
          st.cleared = n - 1
          st.phase = 'break'
          st.breakLeft = 0.01
          st.toSpawn = 0
        },
        /** Last Stand balance runs: set a number in HERO / STAND / LEGION (top level only) before a match starts. */
        tuneStand(table: 'hero' | 'stand' | 'legion', key: string, value: unknown) {
          const t = (table === 'hero' ? HERO : table === 'stand' ? STAND : LEGION) as unknown as Record<string, unknown>
          if (!(key in t)) return false
          t[key] = value
          return true
        },
        /** Last Stand balance runs: a hero bot takes the player's hero; the player waits off the field. */
        standIn() {
          const p = self.player()
          if (!self.stand || !p || self.standSub) return false
          const h = self.playerHero
          const at = resolveCircle(p.x + 1.5, p.z, 0.5, self.world.colliders)
          const f = self.spawnFighter(self.element, 'defend', at.x, at.z, p.yaw, h === 'harmonist' ? self.element : h)
          f.hero = h
          f.bendEl = HEROES[h].el
          f.homeX = at.x
          f.homeZ = at.z
          self.heroUp(f)
          self.standSub = f
          p.x = FIELD_LIMIT - 4
          p.z = FIELD_LIMIT - 4
          return true
        },
        clearFoes(r?: number) {
          const p = self.player()
          const near = (x: number, z: number) => !r || !p || Math.hypot(x - p.x, z - p.z) <= r
          for (const f of self.fighters) if (f.alive && self.foe(f.faction, self.element) && near(f.x, f.z)) self.fell(f, null)
          // the horde too (10.7): all of it, or those within r of you
          const h = self.horde
          if (h) for (let i = 0; i < h.n; i++) if (h.state[i] < H_DEAD && near(h.x[i], h.z[i])) hurtHorde(h, i, 9999, h.x[i], h.z[i], 0)
        },
        snapshot() {
          const player = self.player()
          return {
            state: self.phase,
            camera: {
              dist: player ? +Math.hypot(self.camera.position.x - player.x, self.camera.position.z - player.z).toFixed(2) : 0,
              fov: +self.camera.fov.toFixed(1),
              frame: +self.camFeel.frameW.toFixed(2),
              /** colliders the camera stands inside now, how far the walls let it back, its yaw and height over the player */
              inside: (self.circles.length ? self.circles : self.world.colliders).filter((c) => Math.hypot(self.camera.position.x - c.x, self.camera.position.z - c.z) < c.r + 0.1).length,
              reach: +self.camReach.toFixed(2),
              yaw: +self.camYaw.toFixed(4),
              aboveGround: +(self.camera.position.y - heightAt(self.camera.position.x, self.camera.position.z)).toFixed(2),
            },
            element: self.element,
            mode: self.mode.id,
            setup: { ...self.setup },
            teams: { ...self.view.teams },
            troops: { ...self.view.troops },
            fielded: { ...self.view.fielded },
            player: player
              ? {
                  x: player.x,
                  z: player.z,
                  hp: player.hp,
                  alive: player.alive,
                  yaw: player.yaw,
                  y: player.mv.y,
                  grounded: player.mv.grounded,
                  dodging: isDodging(player.mv),
                  flying: player.mv.flying,
                  flightMeter: player.mv.flightMeter,
                  blocking: player.grd.holding,
                  stunned: player.stunT > 0,
                }
              : null,
            cores: ORDER.map((id) => ({ faction: id, ...self.coreState[id] })),
            structures: self.structures
              .filter((s) => s.alive)
              .map((s) => ({
                faction: s.faction,
                kind: s.kind,
                starter: s.starter,
                x: s.x,
                z: s.z,
                hp: s.hp,
              })),
            soldiers: self.fighters
              .filter((f) => f.role !== 'player')
              .map((f) => ({
                faction: f.faction,
                role: f.role,
                x: f.x,
                z: f.z,
                hp: f.hp,
                alive: f.alive,
              })),
          }
        },
      },
    })
  }
}

const MATCH_KEY = 'eb_match'

/** The last pre-match choices (mode, teams, ally), or null. Validated by `normalizeSetup`. */
function loadMatchSetup(): unknown {
  let last: unknown = null
  try {
    const raw = localStorage.getItem(MATCH_KEY)
    last = raw ? JSON.parse(raw) : null
  } catch {
    last = null
  }
  // look plan Step 84.2: a link with ?map=<id> starts the setup on that map
  const asked = mapFromQuery(location.search)
  return asked ? { ...(last && typeof last === 'object' ? last : {}), map: asked } : last
}

/** The cities on the map being played, for routing through their gates. */
function citySpotsNow(): CitySpot[] {
  return ORDER.map((id) => ({ x: LAYOUTS[id].x, z: LAYOUTS[id].z, yaw: LAYOUTS[id].yaw }))
}

/** Each city gate's shut circles (world frame) on the map being played. */
function gateShutNow(): Record<ElementId, Circle[]> {
  return Object.fromEntries(
    ORDER.map((id) => [id, gateSpot(LAYOUTS[id].yaw).shut.map((c) => ({ x: LAYOUTS[id].x + c.x, z: LAYOUTS[id].z + c.z, r: c.r }))]),
  ) as Record<ElementId, Circle[]>
}

function saveMatchSetup(setup: MatchSetup): void {
  try {
    localStorage.setItem(MATCH_KEY, JSON.stringify(setup))
  } catch {
    // storage full or blocked: the choice just is not remembered
  }
}
