// The rewards in the character designer: a purse in its head, and the four rewards and the day's bounties under the
// accessories. A first tap on one that is not owned shows it on the fighter, a second pays for it.

import * as THREE from 'three'
import type { ElementId } from '../game/elements.ts'
import { Cosmetics, GOLD_RIM } from './cosmetics.ts'
import { REWARDS, bountyViews, buyReward, dayKey, rankOf, rewardOf, rollDay, toggleReward, type RewardId } from './rules.ts'
import { getProgression, readProgression, saveProgression } from './store.ts'
import { COIN, bountyList, ensureStyles } from './style.ts'

export interface RewardsPanel {
  /** every frame: `root` the fighter shown (null while it is getting dressed) */
  frame(dt: number, root: THREE.Object3D | null): void
  /** another element is looked at */
  paint(): void
  dispose(): void
}

export function mountRewards(overlay: HTMLElement, table: THREE.Object3D, el: () => ElementId, opts: { live: boolean; focus: boolean }): RewardsPanel {
  ensureStyles()
  readProgression()
  // (a running match keeps the bounties it began with)
  if (!opts.live) saveProgression(rollDay(getProgression(), dayKey(new Date())))
  let asking: RewardId | null = null
  const purse = document.createElement('button')
  purse.type = 'button'
  purse.className = 'ebpg-purse'
  overlay.querySelector('.ebcd-head')!.append(purse)
  const box = document.createElement('div')
  box.innerHTML = '<p class="ebcd-label"></p><div class="ebpg-shop" role="group" aria-label="Mastery rewards"></div><p class="ebcd-note"></p><p class="ebcd-label">Today\'s bounties</p><ul class="ebpg-list"></ul>'
  overlay.querySelector('.ebcd-body')!.append(box)
  const [label, note] = [box.querySelector('.ebcd-label')!, box.querySelector('.ebcd-note')!]
  const shop = box.querySelector('.ebpg-shop')!
  const cells = REWARDS.map((r) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.reward = r.id
    b.append(r.name, document.createElement('small'))
    b.addEventListener('click', () => tap(r.id))
    shop.append(b)
    return b
  })
  const show = (): void => box.scrollIntoView({ block: 'start' })
  purse.addEventListener('click', show)

  function tap(id: RewardId): void {
    const p = getProgression()
    if (p.owned.includes(id)) {
      saveProgression(toggleReward(p, id))
      asking = null
    } else if (asking === id && p.coins >= rewardOf(id).price) {
      saveProgression(buyReward(p, id))
      asking = null
    } else asking = id
    paint()
  }

  function paint(): void {
    const p = getProgression()
    const rank = rankOf(p.xp[el()])
    purse.innerHTML = `${COIN}${p.coins}`
    purse.setAttribute('aria-label', `${p.coins} Mastery Coins. Show the rewards.`)
    label.textContent = `Mastery rewards · ${rank.name}${rank.need ? ` ${rank.into}/${rank.need} XP` : ''}`
    REWARDS.forEach((r, i) => {
      const b = cells[i]
      const owned = p.owned.includes(r.id)
      const worn = p.worn.includes(r.id)
      const can = p.coins >= r.price
      b.setAttribute('aria-pressed', String(worn))
      b.classList.toggle('ask', asking === r.id)
      b.classList.toggle('can', !owned && can)
      b.classList.toggle('short', !owned && !can && asking !== r.id)
      const say = b.querySelector('small')!
      if (owned) say.textContent = worn ? 'Worn' : 'Tap to wear'
      else say.innerHTML = asking === r.id && can ? `Tap again to unlock · ${COIN}${r.price}` : `${COIN}${r.price}`
    })
    const a = asking && rewardOf(asking)
    note.textContent = a ? `${a.note}${p.coins >= a.price ? '' : ` ${a.price - p.coins} more coins: bounties pay them.`}` : 'Bounties pay Mastery Coins. Tap a reward to see it on your fighter.'
    box.querySelector('.ebpg-list')!.innerHTML = bountyList(bountyViews(p))
  }

  const looks = new Cosmetics(() => 0)
  looks.addTo(table)
  paint()
  if (opts.focus) requestAnimationFrame(show)
  return {
    paint,
    frame(dt, root) {
      const p = getProgression()
      const on = asking ? [...p.worn, asking] : p.worn
      const rim = root?.userData.rimU as { value: THREE.Vector4 } | undefined
      if (rim) {
        if (on.includes('golden-trim')) rim.value.set(...GOLD_RIM)
        else rim.value.set(0, 0, 0, 0)
      }
      looks.update(dt, root ? { x: 0, y: 0, z: 0, speed: 3, alive: true } : null, on)
    },
    dispose: () => looks.dispose(),
  }
}
