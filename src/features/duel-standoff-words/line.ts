// The standoff's words on the page. The game says its own in two places at once (`#ebb-stand`, `#ebd-call`); this listens to
// both and shows one. A change there is answered before the picture is painted, and nothing is asked in a frame but whether
// Punch is down, which `held` is told.
import { speak, type Says } from './rules.ts'
import { CSS } from './styles.ts'

const OUT = { attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true }

export class StandoffLine {
  private readonly style = document.createElement('style')
  private readonly box = document.createElement('div')
  private readonly title = document.createElement('b')
  private readonly hint = document.createElement('span')
  private readonly calm: () => boolean
  private readonly ear = new MutationObserver(() => this.listen())
  private stand: HTMLElement | null = null
  private call: HTMLElement | null = null
  private down = false
  private now: Says | null = null

  constructor(hud: HTMLElement, calm: () => boolean) {
    this.calm = calm
    this.style.id = 'ebdu-css'
    this.style.textContent = CSS
    this.box.id = 'ebdu-line'
    this.box.hidden = true
    this.box.append(this.title, this.hint)
    document.head.append(this.style)
    hud.append(this.box)
  }

  /** Every frame of a duel: the game makes its two lines when it first needs them. */
  find(): void {
    if (this.stand?.isConnected && this.call?.isConnected) return
    const stand = document.getElementById('ebb-stand')
    const call = document.getElementById('ebd-call')
    if (stand === this.stand && call === this.call) return
    this.stand = stand
    this.call = call
    this.ear.disconnect()
    if (stand) this.ear.observe(stand, OUT)
    if (call) this.ear.observe(call, OUT)
    this.listen()
  }

  /** Punch is down, or not. */
  held(down: boolean): void {
    if (down === this.down) return
    this.down = down
    if (this.now?.punch) this.listen()
  }

  private listen(): void {
    const { stand, call } = this
    this.show(speak(
      stand && !stand.hidden ? stand.querySelector('b')?.textContent ?? '' : '',
      call && !call.hidden ? call.textContent ?? '' : '',
      this.down,
    ))
  }

  private show(says: Says): void {
    const was = this.now
    this.now = says
    if (was && was.on === says.on && was.words === says.words && was.hush === says.hush && was.punch === says.punch) return
    const on = document.body.classList
    on.toggle('ebdu-on', says.on)
    on.toggle('ebdu-hush', says.hush)
    on.toggle('ebdu-press', says.punch === 'press')
    on.toggle('ebdu-hold', says.punch === 'hold')
    on.toggle('ebdu-calm', this.calm())
    if (says.words) {
      this.title.textContent = says.words.title
      this.hint.textContent = says.words.hint
    }
    this.box.hidden = !says.words
  }

  dispose(): void {
    this.ear.disconnect()
    document.body.classList.remove('ebdu-on', 'ebdu-hush', 'ebdu-press', 'ebdu-hold', 'ebdu-calm')
    this.box.remove()
    this.style.remove()
  }
}
