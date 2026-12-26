// The one-on-one HUD on a phone: puts phone-layout.ts on the page, and says when the Dojo's read-out is up. No element and
// no button of its own; a frame in which nothing changed writes nothing.
import { phoneCss } from './phone-layout.ts'

/** how often the read-out is looked for until the game has made it (s) */
const LOOK = 0.5

export class PhoneHud {
  private readonly style = document.createElement('style')
  private dojo: HTMLElement | null = null
  private look = 0
  private on = false

  constructor() {
    this.style.id = 'ebfh-css'
    this.style.textContent = phoneCss()
    document.head.append(this.style)
  }

  update(dt: number): void {
    if (!this.dojo && (this.look -= dt) <= 0) {
      this.look = LOOK
      this.dojo = document.getElementById('ebj-dojo')
    }
    this.mark(!!this.dojo && !this.dojo.hidden)
  }

  /** Another screen: the read-out may be another one the next time. */
  leave(): void {
    this.dojo = null
    this.look = 0
    this.mark(false)
  }

  private mark(on: boolean): void {
    if (on !== this.on) document.body.classList.toggle('ebfh-dojo', (this.on = on))
  }

  dispose(): void {
    this.leave()
    this.style.remove()
  }
}
