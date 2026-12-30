// What is on the page when an attack ends, worded as one battle: the end card's second number, and a last look over every
// line of the end (the end screen, the campaign's summary over it, the big word, the announcer) for a word that counts
// batches. It writes to the page only when something there has changed.
import { clean, counts, reachedFact, type Reach, type Story } from './rules.ts'

/** Where the end of a fight puts words: the end screen and what other features lay on or beside it. */
export const ROOTS = '#end,.ebcf-card,.ebtk-word,.ebps-wave,.ebbc-summary,.ebvs-end,#ebf-call'

/** Every text under `root` that counts batches, said again without. Returns how many were changed. */
export function sweep(root: ParentNode, reach: Reach): number {
  const doc = (root as Node).ownerDocument ?? (root as unknown as Document)
  const walk = doc.createTreeWalker(root as Node, 4 /* NodeFilter.SHOW_TEXT */)
  let n = 0
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const text = t.nodeValue ?? ''
    if (!counts(text)) continue
    t.nodeValue = clean(text, reach)
    n++
  }
  return n
}

/** The end card's three numbers (`siege-pacing-summary`): the one that counted batches says how far the attack came. */
export function fixFacts(p: { facts?: { label: string; value: string }[]; strip?: HTMLElement }, s: Story): boolean {
  const facts = p.facts
  if (!Array.isArray(facts)) return false
  let changed = false
  for (let i = 0; i < facts.length; i++) {
    if (!counts(facts[i].label) && !counts(facts[i].value)) continue
    const g = reachedFact(s)
    facts[i] = g
    changed = true
    const li = p.strip?.children[i]
    const b = li?.querySelector('b')
    if (!li || !b) continue
    b.textContent = g.value
    // (the label is the text after the number)
    while (b.nextSibling) b.nextSibling.remove()
    li.append(g.label)
  }
  return changed
}

/** Looks over the end while it is up: once when it comes, then whenever something is laid on it. */
export class EndSweep {
  private seen: MutationObserver | null = null
  private reach: Reach = 0
  /** lines changed so far, for the checks */
  changed = 0

  start(reach: Reach): void {
    this.reach = reach
    this.all()
    if (this.seen || typeof MutationObserver === 'undefined') return
    this.seen = new MutationObserver(() => this.all())
    this.seen.observe(document.body, { childList: true, subtree: true, characterData: true })
  }

  private all(): void {
    const roots = document.querySelectorAll(ROOTS)
    for (let i = 0; i < roots.length; i++) this.changed += sweep(roots[i], this.reach)
  }

  stop(): void {
    this.seen?.disconnect()
    this.seen = null
  }
}
