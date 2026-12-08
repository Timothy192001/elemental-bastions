// Cinematic look (MASTER_PLAN 3.2, Settings "Cinematic"): letterbox bars to a 2.39:1 film frame and
// a fine moving film grain. Both are page overlays (CSS), so they cost almost nothing on phones and
// work on every quality tier. They sit above the 3D view and below the touch controls and HUD.

const ASPECT = 2.39
let root: HTMLDivElement | null = null

function build(): HTMLDivElement {
  const style = document.createElement('style')
  style.textContent = `
    .ebn-cine { position: fixed; inset: 0; pointer-events: none; z-index: 2; display: none; }
    .ebn-cine.on { display: block; }
    body:not([data-state='play']) .ebn-cine { display: none; }
    .ebn-bar { position: absolute; left: 0; right: 0; height: var(--ebn-bar, 0px); background: #000; }
    .ebn-bar.top { top: 0; }
    .ebn-bar.bottom { bottom: 0; }
    .ebn-grain { position: absolute; inset: -50%; opacity: 0.09; mix-blend-mode: overlay;
      background-image: var(--ebn-noise); background-size: 160px 160px;
      animation: ebn-grain 0.6s steps(6) infinite; }
    @keyframes ebn-grain {
      0% { transform: translate(0, 0); } 20% { transform: translate(-7%, 4%); } 40% { transform: translate(5%, -6%); }
      60% { transform: translate(-3%, 8%); } 80% { transform: translate(8%, 2%); } 100% { transform: translate(0, 0); }
    }
    @media (prefers-reduced-motion: reduce) { .ebn-grain { animation: none; } }
  `
  document.head.append(style)
  const el = document.createElement('div')
  el.className = 'ebn-cine'
  el.innerHTML = '<div class="ebn-grain"></div><div class="ebn-bar top"></div><div class="ebn-bar bottom"></div>'
  // a small tile of grey noise for the grain
  const c = document.createElement('canvas')
  c.width = c.height = 160
  const ctx = c.getContext('2d')
  if (ctx) {
    const img = ctx.createImageData(160, 160)
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (Math.random() - 0.5) * 255
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    el.style.setProperty('--ebn-noise', `url(${c.toDataURL()})`)
  }
  document.body.append(el)
  const fit = () => {
    const w = window.innerWidth
    const h = window.innerHeight
    el.style.setProperty('--ebn-bar', `${Math.max(0, Math.round((h - w / ASPECT) / 2))}px`)
  }
  window.addEventListener('resize', fit)
  fit()
  return el
}

/** Letterbox bar height (px, top and bottom) for a screen of w × h. */
export function letterbox(w: number, h: number): number {
  return Math.max(0, Math.round((h - w / ASPECT) / 2))
}

export function setCinematic(on: boolean): void {
  if (!root) {
    if (!on) return
    root = build()
  }
  root.classList.toggle('on', on)
}
