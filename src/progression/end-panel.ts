// What the match earned, on the end screen: the element's mastery, the day's bounties, and the next reward.

import { ELEMENTS } from '../game/elements.ts'
import { bountyViews, nextReward, rankOf, type MatchReward, type Progression } from './rules.ts'
import { COIN, bountyList, elColor, ensureStyles } from './style.ts'

export function showEndPanel(end: HTMLElement, p: Progression, r: MatchReward, openRewards: () => void): void {
  ensureStyles()
  let box = end.querySelector<HTMLElement>('#ebpg-end')
  if (!box) {
    box = document.createElement('section')
    box.id = 'ebpg-end'
    box.setAttribute('aria-label', 'Mastery and bounties')
    end.querySelector('#endstats')?.before(box)
  }
  box.style.setProperty('--el', elColor(r.element))
  const after = r.after
  const streak = p.streak > 1 ? `Win streak <b>${p.streak}</b> (+${r.streakXp} XP)` : r.won ? 'Win again to start a streak' : p.bestStreak ? `Best streak <b>${p.bestStreak}</b>` : 'A win starts a streak'
  box.innerHTML = `
    <div>
      <h3><span>${ELEMENTS[r.element].name} ${after.name}</span><b>+${r.xp} XP</b></h3>
      <div class="ebpg-bar"><i></i></div>
      <p class="ebpg-small">${r.rankUp ? `<span class="ebpg-up">New rank: ${after.name}!</span>` : after.need ? `${after.into} / ${after.need} to ${rankOf(p.xp[r.element] - after.into + after.need).name}` : 'The highest rank'}</p>
      <p class="ebpg-small">Style <b>+${r.style}</b> · ${streak}</p>
    </div>
    <ul class="ebpg-list" aria-label="Today's bounties">${bountyList(bountyViews(p))}</ul>
    <div class="ebpg-foot"></div>`
  const bar = box.querySelector<HTMLElement>('.ebpg-bar i')!
  bar.style.setProperty('--k', String(r.rankUp ? 0 : r.before.share))
  requestAnimationFrame(() => requestAnimationFrame(() => bar.style.setProperty('--k', String(after.share))))
  paintFoot(box, p, r, openRewards)
}

/** The purse and the way to the rewards; again when the player comes back from them. */
function paintFoot(box: HTMLElement, p: Progression, r: MatchReward | null, openRewards: () => void): void {
  const foot = box.querySelector('.ebpg-foot')!
  const next = nextReward(p)
  const can = !!next && p.coins >= next.price
  foot.innerHTML = `<p class="ebpg-small">${p.worn.includes('grandmaster-crest') ? '<b>Grandmaster</b> · ' : ''}${COIN}<b>${p.coins}</b> Mastery Coins${r?.coins ? ` · <b>+${r.coins}</b> ${r.coinsFor.join(', ')}` : ''}</p><button type="button" class="${can ? 'ready' : ''}">${!next ? 'Rewards' : can ? `Unlock ${next.name}` : `${next.name} · ${next.price - p.coins} to go`}</button>`
  foot.querySelector('button')!.addEventListener('click', openRewards)
}

export function repaintEndFoot(p: Progression, openRewards: () => void): void {
  const box = document.getElementById('ebpg-end')
  if (box) paintFoot(box, p, null, openRewards)
}
