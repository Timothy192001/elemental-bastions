// The challenger's words as a bout begins: a card low in the middle, gone by itself. It takes no touch and holds nothing up.
import { stampSvg } from '../../art/faction-crests.ts'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { boutName, challengers, type Bout } from './rules.ts'

/** Seconds it stays. */
export const STAY = 4.5

export class Callout {
  private readonly root = document.createElement('div')
  private left = STAY

  constructor(b: Bout, own: FactionId) {
    const { foe, names, line } = challengers(b, own)
    this.root.className = 'eblt-callout'
    this.root.setAttribute('role', 'status')
    this.root.style.setProperty('--l', FACTION_TOKENS[foe].hud.accent)
    this.root.innerHTML = `${stampSvg(foe)}<div><small></small><b></b><p></p></div>`
    const put = (q: string, text: string): void => void (this.root.querySelector(q)!.textContent = text)
    put('small', `Championship: ${boutName(b)}`)
    put('b', names)
    put('p', `\u201c${line}\u201d`)
    document.body.append(this.root)
  }

  /** False once it is gone. */
  update(dt: number): boolean {
    if ((this.left -= dt) > 0) return true
    this.dispose()
    return false
  }

  dispose(): void {
    this.root.remove()
  }
}
