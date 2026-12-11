// The Credits screen (realism upgrade, Stage 1): a plain list of every outside asset the game uses, read from
// public/credits.json (built from tools/assets/sources.json by tools/assets/build-credits.mjs). No tracking, no
// network but that one small file, loaded only when the screen opens. `ebcr-` CSS.
// Hook: game.ts appends `creditsButton()` to the menu next to the trophies button.

interface CreditLine {
  by: string
  from: string
  license: string
  what: string
  url?: string
  ai?: boolean
}

const CSS = `
.ebcr-btn{position:fixed;pointer-events:auto;top:max(12px,env(safe-area-inset-top));right:calc(124px + env(safe-area-inset-right));height:44px;padding:0 14px;border-radius:22px;border:1px solid rgba(226,184,74,.35);background:rgba(20,17,14,.72);color:#e8dcc2;font:600 13px/1 system-ui,sans-serif;letter-spacing:.04em;cursor:pointer;z-index:21}
.ebcr-btn:hover,.ebcr-btn:focus-visible{border-color:#e2b84a;color:#fff}
body:not([data-state='menu']) .ebcr-btn{display:none}
.ebcr-wrap{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;background:rgba(8,7,6,.72);padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.ebcr-card{width:min(640px,100%);max-height:100%;display:flex;flex-direction:column;background:#17130f;border:1px solid rgba(226,184,74,.35);border-radius:14px;color:#e8dcc2;font:14px/1.45 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.6)}
.ebcr-head{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid rgba(226,184,74,.2)}
.ebcr-head h2{margin:0;font:600 18px/1.2 Georgia,serif;color:#f3e6c4}
.ebcr-x{min-width:44px;height:36px;border-radius:18px;border:1px solid rgba(226,184,74,.35);background:none;color:inherit;font:600 13px system-ui;cursor:pointer}
.ebcr-list{overflow:auto;padding:8px 16px 14px;margin:0;list-style:none}
.ebcr-list li{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.06)}
.ebcr-what{color:#f3e6c4}
.ebcr-meta{font-size:12px;color:#b9ab8f}
.ebcr-meta a{color:#e2b84a}
.ebcr-note{font-size:12px;color:#b9ab8f;padding:8px 16px 0;margin:0}
`

let styled = false
function style(): void {
  if (styled) return
  styled = true
  const s = document.createElement('style')
  s.textContent = CSS
  document.head.append(s)
}

function licenseText(l: string): string {
  if (l === 'CC0-1.0') return 'CC0 (public domain)'
  if (l.startsWith('CC-BY')) return l.replace('CC-BY', 'CC BY')
  if (l === 'PROJECT-OWN-UNVERIFIED') return 'made for this game'
  return l
}

/** One credit line as text (exported for the test). */
export function creditText(c: CreditLine): string {
  return `${c.what} by ${c.by} (${c.from}), ${licenseText(c.license)}${c.ai ? ', AI-assisted' : ''}`
}

export function openCredits(back?: HTMLElement): void {
  style()
  const wrap = document.createElement('div')
  wrap.className = 'ebcr-wrap'
  wrap.setAttribute('role', 'dialog')
  wrap.setAttribute('aria-modal', 'true')
  wrap.setAttribute('aria-label', 'Credits')
  wrap.innerHTML = `<div class="ebcr-card"><div class="ebcr-head"><h2>Credits</h2><button type="button" class="ebcr-x">Close</button></div><p class="ebcr-note">Free assets made by other people. Thank you.</p><ul class="ebcr-list"><li>Loading…</li></ul></div>`
  const list = wrap.querySelector('ul')!
  const close = (): void => {
    document.removeEventListener('keydown', onKey, true)
    wrap.remove()
    back?.focus({ preventScroll: true })
  }
  const onKey = (e: KeyboardEvent): void => {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }
  document.addEventListener('keydown', onKey, true)
  // keep taps and clicks from reaching the game under the screen
  for (const t of ['pointerdown', 'pointerup', 'touchstart', 'click', 'wheel']) wrap.addEventListener(t, (e) => e.stopPropagation())
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) close()
  })
  wrap.querySelector<HTMLButtonElement>('.ebcr-x')!.addEventListener('click', close)
  document.body.append(wrap)
  wrap.querySelector<HTMLButtonElement>('.ebcr-x')!.focus({ preventScroll: true })
  fetch('./credits.json')
    .then((r) => r.json() as Promise<{ credits: CreditLine[] }>)
    .then(({ credits }) => {
      list.textContent = ''
      for (const c of credits) {
        const li = document.createElement('li')
        const what = document.createElement('div')
        what.className = 'ebcr-what'
        what.textContent = c.what
        const meta = document.createElement('div')
        meta.className = 'ebcr-meta'
        meta.textContent = `${c.by} · ${c.from} · ${licenseText(c.license)}${c.ai ? ' · AI-assisted' : ''} `
        if (c.url && /^https:\/\//.test(c.url)) {
          const a = document.createElement('a')
          a.href = c.url
          a.target = '_blank'
          a.rel = 'noopener noreferrer'
          a.textContent = 'source'
          meta.append(a)
        }
        li.append(what, meta)
        list.append(li)
      }
    })
    .catch(() => {
      list.innerHTML = '<li>The credits list could not be loaded (offline?).</li>'
    })
}

export function creditsButton(): HTMLButtonElement {
  style()
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'ebcr-btn'
  b.textContent = 'Credits'
  b.setAttribute('aria-label', 'Credits')
  b.addEventListener('click', () => openCredits(b))
  return b
}
