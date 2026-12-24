// The page over the walk-up: letterbox bars, the title card, the Skip button. Prefix `ebsw-`. It covers the page while
// it is up, so no touch or key reaches the game under it.
import { letterbox } from '../../../game/cinematic.ts'

const CSS = `
.ebsw-root{position:fixed;inset:0;z-index:17;overflow:hidden;color:#f3e6c8;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
body.ebsw-on #hud,body.ebsw-on #touch,body.ebsw-on .ebs-settings-button{visibility:hidden}
.ebsw-bar{position:absolute;left:0;right:0;height:var(--ebsw-bar);background:#000;animation:ebsw-bar .5s ease-out both}
.ebsw-bar.top{top:0;transform-origin:50% 0}
.ebsw-bar.bottom{bottom:0;transform-origin:50% 100%}
.ebsw-title{position:absolute;left:max(24px,env(safe-area-inset-left));right:max(24px,env(safe-area-inset-right));bottom:calc(var(--ebsw-bar) + 5vh);margin:0;
  text-align:center;text-wrap:balance;overflow-wrap:anywhere;font:600 clamp(26px,7.4vh,60px)/1.12 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;
  text-shadow:0 2px 3px rgba(0,0,0,.75),0 0 28px rgba(0,0,0,.65);opacity:0;transform:translateY(10px);transition:opacity .45s ease-out,transform .7s ease-out}
.ebsw-title.on{opacity:1;transform:none}
.ebsw-skip{position:absolute;right:max(18px,env(safe-area-inset-right));top:max(12px,env(safe-area-inset-top));min-width:84px;min-height:44px;padding:0 20px;
  border:1px solid rgba(243,230,200,.45);border-radius:10px;background:rgba(20,17,14,.72);color:inherit;font:600 16px/1 "Avenir Next","Segoe UI",sans-serif;cursor:pointer;touch-action:manipulation}
.ebsw-skip[hidden]{display:none}
.ebsw-skip:hover{background:rgba(48,41,33,.86)}
.ebsw-skip:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
@keyframes ebsw-bar{from{transform:scaleY(0)}}
@media (prefers-reduced-motion:reduce){.ebsw-bar{animation:none}.ebsw-title{transition:none}}
.ebsw-still .ebsw-bar{animation:none}.ebsw-still .ebsw-title{transition:none}
`

/** Bar height for a screen: the 2.39:1 frame, and on phones, which are nearly that wide, still enough to be seen. */
export const barHeight = (w: number, h: number): number => Math.max(letterbox(w, h), Math.round(h * 0.07))

export interface Overlay {
  title(on: boolean): void
  /** the Skip button is there to press */
  canSkip(): void
  remove(): void
}

export function showOverlay(title: string, onSkip: () => void, still: boolean): Overlay {
  if (!document.getElementById('ebsw-css')) {
    const css = document.createElement('style')
    css.id = 'ebsw-css'
    css.textContent = CSS
    document.head.append(css)
  }
  const root = document.createElement('div')
  root.className = still ? 'ebsw-root ebsw-still' : 'ebsw-root'
  // (a dialog: a controller finds Skip, and only Skip)
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', title)
  root.innerHTML = '<div class="ebsw-bar top"></div><div class="ebsw-bar bottom"></div><h2 class="ebsw-title"></h2><button type="button" class="ebsw-skip" hidden>Skip</button>'
  const card = root.querySelector('h2')!
  const skip = root.querySelector('button')!
  card.textContent = title
  skip.addEventListener('click', onSkip)
  const fit = (): void => root.style.setProperty('--ebsw-bar', `${barHeight(innerWidth, innerHeight)}px`)
  const key = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    if (!['Escape', 'Enter', 'Space'].includes(e.code)) return
    e.preventDefault()
    if (!skip.hidden && !e.repeat) onSkip()
  }
  fit()
  addEventListener('resize', fit)
  addEventListener('keydown', key, true)
  document.body.append(root)
  document.body.classList.add('ebsw-on')
  return {
    title: (on) => void card.classList.toggle('on', on),
    canSkip() {
      skip.hidden = false
      skip.focus({ preventScroll: true })
    },
    remove() {
      removeEventListener('resize', fit)
      removeEventListener('keydown', key, true)
      root.remove()
      document.body.classList.remove('ebsw-on')
    },
  }
}
