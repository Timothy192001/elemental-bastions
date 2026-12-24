// The retention loop's one door to the game: mastery XP and ranks per element, win streaks, style, the day's bounties,
// Mastery Coins and what they buy. game.ts calls the few functions of `progression`; everything else is in here.
//   rules.ts (pure) · store.ts · purse.ts (one wallet with the shop) · end-panel.ts · pop.ts (HUD) · rewards-panel.ts (character designer) · cosmetics.ts

import type * as THREE from 'three'
import type { ElementId } from '../game/elements.ts'
import { surfaceAt } from '../game/terrain.ts'
import { Cosmetics, GOLD_RIM } from './cosmetics.ts'
import { repaintEndFoot, showEndPanel } from './end-panel.ts'
import { StylePop } from './pop.ts'
import { joinPurse } from './purse.ts'
import { StyleWatch, applyMatch, bountyViews, dayKey, rankOf, rollDay, type MatchReward, type MatchSample } from './rules.ts'
import { getProgression, readProgression, saveProgression } from './store.ts'

/** What the match shows each frame. */
export interface FrameView extends MatchSample {
  /** the fight is on: nothing pops up over a pause or the end */
  live: boolean
  /** the player's figure as drawn (null: there is none) */
  at: THREE.Vector3 | null
  speed: number
  alive: boolean
}

joinPurse()

let element: ElementId = 'fire'
let fresh = false
let watch: StyleWatch | null = null
let looks: Cosmetics | null = null
let pop: StylePop | null = null
let met = new Set<string>()
let last: MatchReward | null = null
let endedAt = 0
/** the designer opens at the rewards the next time */
let toRewards = false

function today(): void {
  saveProgression(rollDay(readProgression(), dayKey(new Date())))
}

export const progression = {
  /** A match begins (again): counting starts over, on today's bounties. */
  begin(el: ElementId, scene: THREE.Scene, hud: HTMLElement): void {
    today()
    element = el
    watch = null
    fresh = true
    met = new Set(bountyViews(getProgression()).filter((b) => b.done).map((b) => b.id))
    pop ??= new StylePop(hud)
    pop.clear()
    if (!looks) (looks = new Cosmetics(surfaceAt)).addTo(scene)
    looks.clear()
  },

  frame(dt: number, v: FrameView): void {
    if (fresh) {
      watch = new StyleWatch(v)
      fresh = false
    }
    // (the blow that ends the match counts too, it only says nothing)
    const got = watch?.step(v) ?? []
    if (watch && v.live) {
      for (const id of got) pop?.style(id)
      for (const b of bountyViews(getProgression(), watch.tally)) {
        if (!b.done || met.has(b.id)) continue
        met.add(b.id)
        pop?.met(b)
      }
    }
    pop?.frame(dt, v.live)
    looks?.update(dt, v.at && { x: v.at.x, y: v.at.y, z: v.at.z, speed: v.speed, alive: v.alive }, getProgression().worn)
  },

  /** The player threw one of their element's great moves. */
  signature(): void {
    if (!watch) return
    watch.signature()
    pop?.style('signatures')
  },

  /** The end screen is up: pay the match out and show it. `design` opens the character designer. */
  finish(end: HTMLElement, won: boolean, design: (back: () => void) => void): void {
    if (!watch) return
    const { state, reward } = applyMatch(readProgression(), element, { ...watch.tally, won })
    saveProgression(state)
    watch = null
    last = reward
    endedAt = performance.now()
    const open = (): void => {
      toRewards = true
      design(() => repaintEndFoot(getProgression(), open))
    }
    showEndPanel(end, state, reward, open)
  },

  /** A key still held from the fight must not skip the end screen. */
  endSeen: (): boolean => performance.now() - endedAt > 450,

  /** The line on the menu's designer card. */
  card(card: HTMLElement | null, el: ElementId): void {
    today()
    const p = getProgression()
    const line = card?.querySelector('small')
    if (!line || !p.matches) return
    const done = bountyViews(p).filter((b) => b.done).length
    const title = p.worn.includes('grandmaster-crest') ? 'Grandmaster · ' : ''
    line.textContent = `${title}${el[0].toUpperCase()}${el.slice(1)} ${rankOf(p.xp[el]).name} · ${p.coins} coins · bounties ${done}/3`
  },

  /** The player's rim light, gold when Golden Trim is worn. */
  rim(v: THREE.Vector4): void {
    if (getProgression().worn.includes('golden-trim')) v.set(...GOLD_RIM)
  },

  /** For the designer: is a match counting now, and is it to open at the rewards (once)? */
  designer(): { live: boolean; focus: boolean } {
    const focus = toRewards
    toRewards = false
    return { live: !!watch, focus }
  },

  /** For the test hook. */
  info: () => ({ ...getProgression(), tally: watch?.tally ?? null, last }),
}
