// The champion's banner and bar on the page. Decides nothing; writes only what has changed.
import type { FactionId } from '../../bases/core/index.ts'
import { INTRO, LateShare, MARKS, NUMERAL, lineOf, nameOf, phaseCall, phaseOf, shareOf, type ChampionNow, type Line, type Phase } from './rules.ts'
import { addStyles } from './styles.ts'

/** A crest a faction, 24 x 24. */
const CREST: Readonly<Record<FactionId, string>> = {
  flame: '<path d="M12 2.5c.6 3.6 5.6 6 5.600 11.300A5.600 5.600 0 0 1 12 19.500a5.600 5.600 0 0 1-5.600-5.700c0-2.700 1.300-4.100 2.300-5.900.7 1.300 1.300 1.800 1.900 2.200C11.200 7.600 10.700 5.200 12 2.500z"/><path d="M12 19.500c-1.600 0-2.500-1.200-2.500-2.600s1.300-2.200 2.500-4.200c1.200 2 2.500 2.800 2.500 4.200s-.9 2.600-2.500 2.600zM5 22h14"/>',
  tide: '<path d="M2 15c3-7 9-10 14-7.500-3 .2-4.700 2-4.700 4.200 0 2.500 2.300 4 4.900 3.300M2 15c2.300 0 2.300 2 4.600 2s2.400-2 4.700-2M11.300 19c2.300 0 2.300-1.700 4.700-1.700S18.400 19 22 19M3 21.500h8"/>',
  stone: '<path d="M2.500 20.500 9 6.500l3.800 7 2.400-3.800 6.300 10.800zM9 6.500l.8 6.300-2.300 7.700M15.200 9.700l-.8 10.800M12.800 13.500l1.900 2"/>',
  gale: '<path d="M3 9h11.500a3.200 3.200 0 1 0-3.200-3.200M3 13h15a3 3 0 1 1-3 3M3 17h7.200a2.300 2.300 0 1 1-2.300 2.300"/>',
}
/** The filled part of the bar. */
const FILL: Readonly<Record<FactionId, string>> = { tide: '#2f8fc4', stone: '#6f9a35', flame: '#cf3f16', gale: '#6d8fb5' }

/** Sets a scale, if it is another one than last time (a string is only made then). */
class Gauge {
  private was = -1
  private readonly el: HTMLElement
  constructor(el: HTMLElement) {
    this.el = el
  }
  set(k: number): void {
    const v = Math.round(k * 500)
    if (v === this.was) return
    this.was = v
    this.el.style.transform = `scaleX(${v / 500})`
  }
}

export class ChampionPage {
  private readonly city: HTMLElement
  private readonly root = document.createElement('div')
  private readonly banner: HTMLElement
  private readonly bar: HTMLElement
  private readonly badge: HTMLElement
  private readonly callText: HTMLElement
  private readonly track: HTMLElement
  private readonly line: HTMLElement
  private readonly lineText: Text
  private readonly marks: HTMLElement[]
  private readonly hp: Gauge
  private readonly late: Gauge
  private readonly strain: Gauge
  private readonly wound: Gauge
  private readonly unstyle: () => void
  private readonly lateShare = new LateShare()
  private readonly now: Line = { kind: '', text: '', k: 0 }
  private kind = ''
  private text = ''
  private percent = -1
  private phase: Phase = 1
  private calling = 0
  private fallen = false

  constructor(city: HTMLElement, faction: FactionId, still: boolean) {
    this.city = city
    this.unstyle = addStyles()
    const { root } = this
    const { name, title, glow } = nameOf(faction)
    const crest = `<svg viewBox="0 0 24 24" aria-hidden="true">${CREST[faction]}</svg>`
    root.className = still ? 'ebbi ebbi-still' : 'ebbi'
    root.style.setProperty('--c', glow)
    root.style.setProperty('--fill', FILL[faction])
    root.innerHTML = `
      <div class="ebbi-banner" role="status"><div class="ebbi-band"><div class="ebbi-cloth"></div><div class="ebbi-crest">${crest}</div>
        <small>Siege Champion</small><b>${name}</b><i>${title}</i><div class="ebbi-shine"></div></div></div>
      <div class="ebbi-bar" data-phase="1" hidden>
        <div class="ebbi-head"><div class="ebbi-who">${crest}<span>${name}</span><em>${NUMERAL[1]}</em></div><div class="ebbi-call" role="status"></div></div>
        <div class="ebbi-track" role="progressbar" aria-label="${name}, siege champion: health" aria-valuemin="0" aria-valuemax="100">
          <div class="ebbi-late"></div><div class="ebbi-hp"></div>${MARKS.map((m) => `<i style="--at:${m * 100}%"></i>`).join('')}<div class="ebbi-flash"></div></div>
        <div class="ebbi-strain"><span></span></div>
        <div class="ebbi-line"><span></span></div></div>`
    const $ = (s: string): HTMLElement => root.querySelector<HTMLElement>(s)!
    this.banner = $('.ebbi-banner')
    this.bar = $('.ebbi-bar')
    this.badge = $('.ebbi-who em')
    this.callText = $('.ebbi-call')
    this.track = $('.ebbi-track')
    this.line = $('.ebbi-line')
    this.lineText = document.createTextNode('')
    this.line.prepend(this.lineText)
    this.marks = [...root.querySelectorAll<HTMLElement>('.ebbi-track i')]
    this.hp = new Gauge($('.ebbi-hp'))
    this.late = new Gauge($('.ebbi-late'))
    this.strain = new Gauge($('.ebbi-strain span'))
    this.wound = new Gauge($('.ebbi-line span'))
    city.append(root)
    city.classList.add('ebbi-live', 'ebbi-on')
  }

  /** The banner has stood long enough: the bar takes its place. */
  showBar(): void {
    this.banner.remove()
    this.city.classList.remove('ebbi-on')
    this.city.classList.add('ebbi-up')
    this.bar.hidden = false
  }

  /** Once a frame while the bar is up. */
  update(dt: number, f: ChampionNow): void {
    const share = shareOf(f)
    this.hp.set(share)
    this.late.set(this.lateShare.step(dt, share))
    this.strain.set(f.state === 'broken' ? 0 : f.strain)
    const percent = Math.ceil(share * 100)
    if (percent !== this.percent) {
      this.percent = percent
      this.track.setAttribute('aria-valuenow', String(percent))
    }
    const phase = phaseOf(f)
    if (!f.alive) {
      if (!this.fallen) {
        this.fallen = true
        this.call('Champion fallen', Infinity)
      }
    } else if (phase !== this.phase) {
      this.phase = phase
      this.bar.dataset.phase = String(phase)
      this.badge.textContent = NUMERAL[phase]
      this.marks.forEach((m, i) => m.classList.toggle('ebbi-past', i < phase - 1))
      this.call(phaseCall(phase), INTRO.call)
    } else if (this.calling > 0 && (this.calling -= dt) <= 0) this.bar.classList.remove('ebbi-calls')
    const { kind, text, k } = lineOf(f, this.now)
    if (text && text !== this.text) this.lineText.data = this.text = text
    if (kind !== this.kind) {
      this.kind = kind
      if (kind) this.line.dataset.kind = kind
      else delete this.line.dataset.kind
    }
    if (kind) this.wound.set(k)
  }

  private call(text: string, seconds: number): void {
    this.callText.textContent = text
    this.calling = seconds
    this.bar.classList.add('ebbi-calls')
  }

  dispose(): void {
    this.root.remove()
    this.city.classList.remove('ebbi-live', 'ebbi-on', 'ebbi-up')
    this.unstyle()
  }
}
