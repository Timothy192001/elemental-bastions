// The upgrade banner: what was built and what it brings, at the top of the page. It lets every touch through and takes
// no key; only its Skip button, there while the work goes on, can be pressed. CSS prefix ebup-.
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { emblemSvg } from '../../factions/picker/index.ts'
import type { BannerText } from './news.ts'

/** How long a banner stays: long enough to read it. */
export const bannerSeconds = (text: BannerText): number => Math.min(6, 2.4 + text.line.length * 0.028)
const LEAVING = 0.3

const CSS = `
.ebup-root{position:fixed;z-index:42;left:0;right:0;top:var(--ebup-top,calc(env(safe-area-inset-top) + 64px));display:flex;flex-direction:column;align-items:center;gap:8px;box-sizing:border-box;
  padding:0 max(12px,env(safe-area-inset-right)) 0 max(12px,env(safe-area-inset-left));pointer-events:none;color:#f3e6c8;font-family:"Avenir Next","Segoe UI",sans-serif;
  user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.ebup-root *{box-sizing:border-box}
.ebup-root [hidden]{display:none}
.ebup-banner{display:flex;align-items:center;gap:12px;max-width:min(680px,100%);padding:9px 20px 9px 13px;border:1px solid var(--ebup-line);border-radius:12px;background:rgba(20,17,14,.93);
  box-shadow:0 6px 22px rgba(0,0,0,.4);animation:ebup-in .38s cubic-bezier(.2,1.2,.4,1) both}
.ebup-banner.out{opacity:0;transform:translateY(-8px);transition:opacity .28s ease-in,transform .28s ease-in;animation:none}
.ebup-mark{flex:none;width:34px;height:34px;color:var(--ebup-c)}
.ebup-mark svg{display:block;width:100%;height:100%}
.ebup-title{font-size:18px;font-weight:700;line-height:23px;text-wrap:balance}
.ebup-detail{font-size:14px;line-height:19px;color:#dccfae;text-wrap:balance}
.ebup-work{display:flex;align-items:center;gap:12px;padding:0 0 0 16px;min-height:44px;border:1px solid rgba(243,230,200,.2);border-radius:12px;background:rgba(20,17,14,.84);font-size:15px;line-height:18px}
.ebup-root .ebup-skip{pointer-events:auto;align-self:stretch;min-width:76px;min-height:44px;margin:0;padding:0 18px;border:0;border-left:1px solid rgba(243,230,200,.2);border-radius:0 11px 11px 0;background:none;
  color:#f3e6c8;font:600 15px/1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebup-root .ebup-skip:hover{background:rgba(243,230,200,.12)}
.ebup-root .ebup-skip:focus-visible{outline:2px solid #f3e6c8;outline-offset:-3px}
@keyframes ebup-in{from{opacity:0;transform:translateY(-14px) scale(.97)}}
@media (max-width:640px){.ebup-root{top:var(--ebup-top,calc(env(safe-area-inset-top) + 104px))}.ebup-title{font-size:16px;line-height:20px}.ebup-detail{font-size:13px;line-height:17px}}
@media (prefers-reduced-motion:reduce){.ebup-banner{animation:none}.ebup-banner.out{transform:none}}
.ebup-still .ebup-banner{animation:none}.ebup-still .ebup-banner.out{transform:none}
`

/** What the sequence needs of a banner; a host may bring its own. */
export interface UpgradeToast {
  /** The work goes on: its name and the Skip button. */
  working(text: string): void
  /** Show a banner, in place of any that is up; the work is over. */
  show(text: BannerText, faction: FactionId): void
  /** Put away the line of the work, if it is still there. */
  rest(): void
  update(dt: number): void
  dispose(): void
}

export interface ToastOptions {
  /** The page's body by default. */
  parent?: HTMLElement
  onSkip?: () => void
  reduceMotion?: boolean
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  return e
}

export function createUpgradeToast(options: ToastOptions = {}): UpgradeToast {
  if (!document.getElementById('ebup-css')) {
    const css = el('style', '')
    css.id = 'ebup-css'
    css.textContent = CSS
    document.head.append(css)
  }
  const root = el('div', options.reduceMotion ? 'ebup-root ebup-still' : 'ebup-root')

  const work = el('div', 'ebup-work')
  const doing = el('span', 'ebup-doing')
  const skip = el('button', 'ebup-skip')
  skip.type = 'button'
  skip.textContent = 'Skip'
  skip.addEventListener('click', () => options.onSkip?.())
  work.append(doing, skip)
  work.hidden = true

  // (always on the page: what is put into a live region is read out, a live region that appears often is not)
  const said = el('div', 'ebup-said')
  said.setAttribute('role', 'status')
  root.append(said, work)
  ;(options.parent ?? document.body).append(root)

  let banner: HTMLElement | null = null
  let left = 0

  function drop(): void {
    banner?.remove()
    banner = null
  }

  return {
    working(text) {
      drop()
      doing.textContent = text
      work.hidden = false
    },
    show(text, faction) {
      drop()
      work.hidden = true
      banner = el('div', 'ebup-banner')
      const c = FACTION_COLORS[faction]
      const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
      banner.style.setProperty('--ebup-c', hex(c.accent))
      banner.style.setProperty('--ebup-line', `${hex(c.accent)}88`)
      const mark = el('span', 'ebup-mark')
      mark.innerHTML = emblemSvg(faction)
      const words = el('div', 'ebup-words')
      const title = el('div', 'ebup-title')
      title.textContent = text.title
      words.append(title)
      if (text.detail) {
        const detail = el('div', 'ebup-detail')
        detail.textContent = text.detail
        words.append(detail)
      }
      banner.append(mark, words)
      said.append(banner)
      left = bannerSeconds(text)
    },
    rest() {
      work.hidden = true
    },
    update(dt) {
      if (!banner) return
      left -= dt
      if (left <= -LEAVING) drop()
      else if (left <= 0) banner.classList.add('out')
    },
    dispose() {
      root.remove()
    },
  }
}
