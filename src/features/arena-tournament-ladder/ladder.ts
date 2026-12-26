// The ladder in the running game: the board at the Arena doors, the way from a bout into its match, and the medal after it.
//
// A bout is an Arena match like any other: we pick its door and difficulty and press the screen's own button, so the base
// pays, rematches and brings the player home as always, and `arena-team-modes` makes the teams. Only the foe is not the
// doors' to choose: the base draws one at random as the button is pressed, and that one draw is given (`givenDraw`).
import type { ArenaConfig } from '../../bases/arena-gate/index.ts'
import { ARENA_DIFFICULTIES, ARENA_MODE_IDS } from '../../bases/arena-gate/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import type { FeatureContext } from '../types.ts'
import { Board } from './board.ts'
import { Callout } from './callout.ts'
import { drawFor, foeOf, resultLine, winBout, type Bout } from './rules.ts'
import { keepWon, loadWon } from './save.ts'

interface What { kind: string; faction: FactionId; foe?: FactionId; config?: ArenaConfig }
interface BaseInfo { fight: { state: string; what: What } | null }

/** Does `what` with its first random number being `value`; every one after it, and after this, is random again. */
export function givenDraw(value: number, what: () => void): void {
  const own = Math.random
  Math.random = () => {
    Math.random = own
    return value
  }
  try {
    what()
  } finally {
    Math.random = own
  }
}

export class Ladder {
  board: Board | null = null
  /** the bout that is on, by the base's own fight: a rematch keeps it, any other match is another one */
  run: { bout: Bout; what: What } | null = null
  private readonly ctx: FeatureContext
  // (a live list: the screen is made the first time the doors are opened)
  private readonly gates = document.getElementsByClassName('ebag-root') as HTMLCollectionOf<HTMLElement>
  private shown = false
  private phase = 'menu'
  private begun = false
  private greet = false
  private callout: Callout | null = null

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
  }

  private get own(): FactionId {
    return loadBasesSave().faction ?? 'stone'
  }

  readonly key = (e: KeyboardEvent): void => {
    if (this.board?.isVisible) this.board.key(e)
  }

  update(dt: number): void {
    this.gate()
    const { phase } = this.ctx
    if (phase !== this.phase) this.turn((this.phase = phase))
    // (the match stands still behind the loading screen)
    if (this.greet && this.run && document.getElementById('boot')?.hidden !== false) {
      this.greet = false
      this.callout = new Callout(this.run.bout, this.run.what.faction)
    }
    if (this.callout && !this.ctx.paused && !this.callout.update(dt)) this.callout = null
  }

  private gate(): void {
    const root = this.gates.length ? this.gates[0] : null
    if (root !== (this.board?.root ?? null)) {
      this.board?.dispose()
      this.board = root && new Board(root, { won: loadWon, own: () => this.own, fight: (b) => this.fight(b) })
      this.shown = false
    }
    if (!this.board) return
    const visible = this.board.isVisible
    if (visible === this.shown) return
    this.shown = visible
    if (visible) this.board.label()
    else this.board.close()
  }

  private fight(bout: Bout): void {
    const { board } = this
    const enter = board?.root.querySelector<HTMLElement>('.ebag-enter')
    if (!board || !enter) return
    const { own } = this
    const pick = (q: string, i: number): (() => void) => {
      const all = [...board.root.querySelectorAll<HTMLElement>(q)]
      const was = all.findIndex((b) => b.getAttribute('aria-checked') === 'true')
      all[i]?.click()
      return () => all[was]?.click()
    }
    board.close()
    const back = [pick('.ebag-door', ARENA_MODE_IDS.indexOf(bout.mode)), pick('.ebag-level', ARENA_DIFFICULTIES.indexOf(bout.tier.difficulty))]
    const foe = foeOf(bout, own)
    givenDraw(drawFor(own, foe), () => enter.click())
    // (the doors are as they were picked by the player)
    for (const b of back) b()
    const { fight } = this.ctx.hook<BaseInfo>('baseInfo')
    const c = fight?.state === 'queued' ? fight.what.config : null
    const right = c && fight?.what.foe === foe && c.mode === bout.mode && c.difficulty === bout.tier.difficulty
    this.begun = false
    this.run = right ? { bout, what: fight!.what } : null
    // (null: a match was on already, and the base has said so)
    if (c && !right) console.error('arena-tournament-ladder: another match began than the bout, so it does not count')
  }

  private turn(phase: string): void {
    if (phase !== 'ended') document.getElementById('eblt-end')?.remove()
    const { run } = this
    if (!run) return
    if (phase === 'intro' || phase === 'play') {
      if (this.begun) return
      // (somebody may have started another match since)
      if (this.ctx.hook<BaseInfo>('baseInfo').fight?.what !== run.what) this.run = null
      else this.greet = this.begun = true
      return
    }
    this.callout?.dispose()
    this.callout = null
    this.greet = false
    if (phase === 'ending') return
    this.begun = false
    if (phase === 'ended') this.finish(run)
    // home again: the bout is over for good
    else if (phase === 'menu') this.run = null
  }

  private finish({ bout, what }: { bout: Bout; what: What }): void {
    const end = document.getElementById('end')
    const { fight } = this.ctx.hook<BaseInfo>('baseInfo')
    // (Restart goes through 'ended' too, with the end screen of the match before: only a fight that was settled counts)
    if (!end || fight?.what !== what || fight.state !== 'over') return
    const victory = end.dataset.result === 'win'
    const before = loadWon()
    const after = victory ? winBout(before, bout) : before
    if (after !== before) keepWon(after)
    const line = document.createElement('p')
    line.id = 'eblt-end'
    line.setAttribute('role', 'status')
    line.textContent = resultLine(before, after, bout, victory)
    ;(end.querySelector('#ebst-end') ?? end.querySelector('#endbody'))?.after(line)
  }

  dispose(): void {
    this.board?.dispose()
    this.callout?.dispose()
    document.getElementById('eblt-end')?.remove()
    this.board = this.callout = this.run = null
  }
}
