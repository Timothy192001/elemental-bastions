// The card at a duel's end: Victory or Defeat, the rounds, what was dealt and taken, and what to do next. The game's own end
// screen stays under it, unseen, with everything others put there; "Full record" shows it. Rematch and Return to Base press
// that screen's own buttons, so whatever listens to those hears them as ever.
import { getSettings } from '../../game/settings.ts'
import { formatTime } from '../../game/flow.ts'
import type { FeatureContext } from '../types.ts'
import type { Tally, Verdict } from './rules.ts'

/** A press this soon (ms) was still meant for the fight; the game holds back its rematch as long. */
export const EARLY = 500

export interface CardFacts {
  result: 'win' | 'loss'
  words: Verdict
  tally: Tally
  seconds: number
  pay: { xp: number; coins: number } | null
}

const MARK = { won: ['✓', 'won'], lost: ['✕', 'lost'], draw: ['=', 'drawn'] } as const
const n = (v: number): string => String(Math.round(v))

/** The card as HTML. All of it is numbers and words of our own. */
export function cardHtml({ words, tally: t, seconds, pay }: CardFacts): string {
  const stat = (name: string, v: string): string => `<div><dt>${name}</dt><dd>${v}</dd></div>`
  const earned = pay ? [pay.xp > 0 ? `+${pay.xp} mastery XP` : '', pay.coins > 0 ? `+${pay.coins} Coins` : ''].filter(Boolean).join(' · ') : ''
  return `<div class="ebdw-card"><h2 id="ebdw-title">${words.title}</h2><p class="ebdw-line">${words.line}</p>${words.tip ? `<p class="ebdw-tip">${words.tip}</p>` : ''}
    <ol class="ebdw-rounds" aria-label="Rounds">${t.rounds.map((r, i) => `<li class="${r}"><span aria-hidden="true">${MARK[r][0]}</span>Round ${i + 1} ${MARK[r][1]}</li>`).join('')}</ol>
    <dl>${stat('Damage dealt', n(t.dealt))}${stat('Damage taken', n(t.taken))}${stat('Hardest blow', n(t.best))}${stat('Time', formatTime(seconds))}</dl>
    ${earned ? `<p class="ebdw-pay">${earned}</p>` : ''}
    <div class="ebdw-row"><button type="button" class="ebdw-first" data-do="again">Rematch</button><button type="button" data-do="base">Return to Base</button><button type="button" class="ebdw-more" data-do="more">Full record</button></div></div>`
}

export class EndCard {
  private readonly root = document.createElement('section')
  private readonly shown = performance.now()
  private readonly ctx: FeatureContext

  constructor(ctx: FeatureContext, facts: CardFacts) {
    this.ctx = ctx
    this.root.className = 'ebdw'
    this.root.dataset.result = facts.result
    this.root.classList.toggle('ebdw-still', getSettings().reduceMotion)
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-labelledby', 'ebdw-title')
    this.root.innerHTML = cardHtml(facts)
    this.root.addEventListener('click', this.click)
    addEventListener('keydown', this.key, true)
    document.body.append(this.root)
    document.body.classList.add('ebdw-on')
    this.root.querySelector<HTMLElement>('.ebdw-first')!.focus({ preventScroll: true })
  }

  private readonly key = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.repeat) return
    e.preventDefault()
    e.stopImmediatePropagation()
    this.act('more')
  }

  private readonly click = (e: MouseEvent): void => {
    const what = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do
    if (what) this.act(what)
  }

  private act(what: string): void {
    if (performance.now() - this.shown < EARLY) return
    const press = (id: string): void => document.getElementById(id)?.click()
    if (what === 'again') press('rematch')
    else if (what === 'base') {
      press('rechoose')
      // (a fight that was started in the base has gone back to it already)
      if (this.ctx.mode === 'menu') this.ctx.hook('openCity')
    } else {
      this.dispose()
      document.getElementById('rematch')?.focus({ preventScroll: true })
    }
  }

  dispose(): void {
    removeEventListener('keydown', this.key, true)
    this.root.remove()
    document.body.classList.remove('ebdw-on')
  }
}
