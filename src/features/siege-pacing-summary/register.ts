// Siege pacing and summary: Attack and Defend in tighter waves. A base siege says when a wave begins and when it is over, its
// shields go up where the guns reach and each wave inside begins with fresh men (pace.ts); and the end of a siege or of a raid
// on the city shows damage, waves and time at once, with Rematch and Return to Base. Nothing stays on the page during a
// fight. See README.md.
import { stage2 } from '../../bases/integration/stage2/index.ts'
import { Stage3, joinSieges, type SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { getSettings } from '../../game/settings.ts'
import relics from '../siege-loot-relics/register.ts'
import { running } from '../siege-victory-summary/register.ts'
import type { FeaturePlugin } from '../types.ts'
import { WaveBanner } from './banner.ts'
import { SiegePace } from './pace.ts'
import { SiegePage, raidPage } from './page.ts'
import { Toll, WaveStory, raidFacts, siegeFacts, wonBy } from './rules.ts'
import { addStyles } from './styles.ts'

/** The base siege that is on: its tempo, and what has been said of its waves. */
let siege: { m: SiegeMatch; pace: SiegePace; story: WaveStory } | null = null
let banner: WaveBanner | null = null
let page: SiegePage | null = null
let phase = ''
/** the raid whose score is being kept, the health its men have lost, and whether its card has been seen to */
let raid: ReturnType<typeof running> = null
let toll = new Toll()
let carded = false

/** A fight that follows at once on the last: its end card would still name the relic of that one, which waits for a walk-up or
 *  another screen to go. */
const hush = (): void => relics.running?.words.hush()

function leave(): void {
  siege?.pace.dispose()
  siege = null
  banner?.clear()
}

function unpage(): void {
  page?.dispose()
  page = null
}

/** A siege against a rival can be fought again as an Arena fight can: the same two armies, and it counts like the first. The
 *  base asks "again?" of Arena fights only, so for that one question it is given as one. Returns what takes it back. */
function rivalsAgain(): () => void {
  const { again } = stage2
  const mine = (): void => {
    const fight = stage2.info().fight
    const what = fight?.state === 'over' && fight.what.kind === 'siege' ? (fight.what as { kind: string }) : null
    if (what) what.kind = 'arena'
    try {
      again.call(stage2)
    } finally {
      if (what) what.kind = 'siege'
    }
  }
  stage2.again = mine
  return () => {
    if (stage2.again === mine) stage2.again = again
  }
}

/** A siege's champion comes by a count of its own and enters as "Wave 3", also while the wall still stands and the page says
 *  wave 1: here it goes by its name. Returns what takes it back. */
function plainFoe(): () => void {
  const was = Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')!
  const get = function (this: Stage3): Stage3['foe'] {
    const foe = was.get!.call(this) as Stage3['foe']
    if (foe?.name.startsWith('Wave ')) foe.name = foe.name.slice(foe.name.indexOf('\u00b7') + 1).trim()
    return foe
  }
  Object.defineProperty(Stage3.prototype, 'foe', { ...was, get })
  return () => {
    if (Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')?.get === get) Object.defineProperty(Stage3.prototype, 'foe', was)
  }
}

function followRaid(): void {
  const now = running()
  if (now !== raid) {
    if (now) hush()
    raid = now
    toll = new Toll()
    carded = false
  }
  if (!raid || carded) return
  if (!raid.result) return toll.look(raid.keeper.defense.raid.raiders)
  const card = document.querySelector('.ebvs-end>div')
  if (!card) return
  carded = true
  raidPage(card, raidFacts(raid.result.score, toll.total))
}

const plugin: FeaturePlugin = {
  id: 'siege-pacing-summary',
  label: 'Siege pacing and summary',

  mount() {
    banner = new WaveBanner(() => getSettings().reduceMotion)
    const undo = [
      addStyles(),
      joinSieges((m) => {
        leave()
        hush()
        const { player } = m.o
        if (!player) return null
        siege = { m, pace: new SiegePace(m), story: new WaveStory(player === 'attacker' ? 'attack' : 'defend') }
        return siege.pace
      }),
      rivalsAgain(),
      plainFoe(),
    ]
    return () => {
      for (const off of undo.reverse()) off()
      unpage()
      leave()
      banner = raid = null
      phase = ''
    }
  },

  update(ctx, dt) {
    if (ctx.mode !== 'siege') return followRaid()
    if (ctx.phase !== phase) {
      phase = ctx.phase
      unpage()
      if (phase === 'ended') {
        banner?.clear()
        if (siege?.m.result) {
          const { m, story } = siege
          const { damage } = ctx.hook<{ stats: { damage: number } }>('flow').stats
          page = new SiegePage(siegeFacts(story.side, m, story.wave, damage), wonBy(story.side, m), stage2.kind === 'siege')
        }
      }
    }
    page?.update()
    if (!siege || phase === 'ended') return
    const cue = siege.story.look(siege.m, ctx.paused ? 0 : dt)
    // (the War Gate's tactics have a last word of their own)
    if (cue && !(siege.m.result && document.querySelector('.ebtk-word'))) banner?.show(cue)
  },

  onModeChange(_ctx, mode) {
    if (mode === 'siege') return
    unpage()
    leave()
    phase = ''
  },
}

export default plugin
