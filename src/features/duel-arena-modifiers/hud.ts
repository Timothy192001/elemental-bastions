// What the match shows of it: small signs in the middle of the duel's own bar, and the purse on the end screen.
import { icon } from './icons.ts'
import { MODIFIERS, times, type ModifierId, type Payout } from './rules.ts'

/** Puts the signs up (they belong to the duel's bar and come and go with it) and returns what takes them down. */
export function showLive(on: readonly ModifierId[]): () => void {
  const mid = document.querySelector('#ebd-hud .ebd-mid')
  if (!mid) return () => {}
  const row = document.createElement('div')
  row.className = 'ebam-live'
  row.setAttribute('role', 'img')
  const has = MODIFIERS.filter((m) => on.includes(m.id))
  row.setAttribute('aria-label', `Arena: ${has.map((m) => m.name).join(', ')}`)
  row.innerHTML = has.map((m) => `<span style="--m:${m.color};display:flex">${icon(m.id)}</span>`).join('')
  mid.append(row)
  return () => row.remove()
}

/** The line beside the Mastery Coins. `got` null: today's purses are spent. */
export function showPaid(got: (Payout & { total: number }) | null): void {
  const p = document.querySelector('#ebpg-end .ebpg-foot p')
  if (!p) return
  const line = document.createElement('span')
  line.className = 'ebam-paid'
  if (got) {
    // (the sum was written before this purse was in it)
    const sum = [...p.querySelectorAll('b')].find((b) => b.textContent === String(got.total - got.coins))
    if (sum) sum.textContent = String(got.total)
    line.innerHTML = ` · <b>+${got.coins}</b> Arena ${times(got.k)}`
  } else line.textContent = ' · No arena purses left today'
  p.append(line)
}
