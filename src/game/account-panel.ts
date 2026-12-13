// The player account on the menu (step 3 of Tim's list): a card above the bastion choices with your name,
// crest, rank and experience, and a panel to rename yourself, pick a crest, see your record and move the
// account to another device with a transfer code. Rules live in account.ts; this file is DOM and storage.
// CSS prefix `eba-`. Stored in localStorage `eb_account`.

import { ELEMENTS, ORDER, type ElementId } from './elements.ts'
import {
  afterMatch,
  beatRival,
  decodeAccount,
  encodeAccount,
  levelFor,
  nameProblem,
  newAccount,
  normalizeAccount,
  tidyName,
  type Account,
  type MatchResult,
} from './account.ts'

const KEY = 'eb_account'
let cache: Account | null = null
const listeners = new Set<(a: Account) => void>()

/** The account on this device; made (and saved) the first time. */
export function getAccount(): Account {
  if (cache) return cache
  let a: Account | null = null
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) a = normalizeAccount(JSON.parse(raw))
  } catch {
    a = null
  }
  cache = a ?? newAccount(Math.random)
  if (!a) saveAccount(cache)
  return cache
}

function saveAccount(a: Account): void {
  cache = a
  try {
    localStorage.setItem(KEY, JSON.stringify(a))
  } catch {
    /* in memory only */
  }
  for (const f of listeners) f(a)
}

/** Add a finished match to the account. */
/** combat-depth 32: note a rival beaten */
export function recordRival(el: ElementId): void {
  saveAccount(beatRival(getAccount(), el))
}

export function recordMatch(r: MatchResult): ReturnType<typeof afterMatch> {
  const out = afterMatch(getAccount(), r)
  saveAccount(out.account)
  return out
}

function ensureStyles(): void {
  if (document.getElementById('eb-account-css')) return
  const style = document.createElement('style')
  style.id = 'eb-account-css'
  style.textContent = `
.eba-card{display:flex;align-items:center;gap:10px;width:100%;margin:0 0 10px;padding:8px 12px;border:1px solid rgba(243,230,200,.22);border-radius:10px;background:rgba(255,244,220,.05);color:#f3e6c8;font:inherit;text-align:left;cursor:pointer;touch-action:manipulation;min-height:44px}
.eba-card:hover,.eba-card:focus-visible{border-color:#e2b84a}
.eba-crest{flex:none;width:28px;height:28px;border-radius:50%;border:2px solid rgba(243,230,200,.6);box-shadow:inset 0 0 0 3px rgba(0,0,0,.35)}
.eba-who{flex:1;min-width:0;display:grid;gap:3px}
.eba-who b{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.eba-who small{color:#cbbd9f;font-size:11px;letter-spacing:.04em}
.eba-bar{height:4px;border-radius:2px;background:rgba(243,230,200,.15);overflow:hidden}
.eba-bar i{display:block;height:100%;background:#e2b84a}
.eba-edit{flex:none;color:#e2b84a;font-size:12px;font-weight:700}
.eba-overlay{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:rgba(8,7,6,.78);color:#f3e6c8;font-family:system-ui,sans-serif}
.eba-modal{display:flex;flex-direction:column;width:min(640px,100%);max-height:100%;min-height:0;overflow:hidden;border:1px solid #e2b84a;border-radius:14px;background:rgba(20,17,14,.98);box-shadow:0 16px 50px rgba(0,0,0,.5)}
.eba-head{display:flex;align-items:center;gap:12px;padding:12px 16px}
.eba-head h2{margin:0;color:#e2b84a;font-size:20px}
.eba-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:0 16px 12px;display:grid;gap:12px}
.eba-label{margin:0 0 6px;color:#cbbd9f;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.eba-input,.eba-code{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid rgba(243,230,200,.3);border-radius:9px;background:rgba(0,0,0,.3);color:#f3e6c8;font:15px/1.3 system-ui,sans-serif}
.eba-code{font:12px/1.35 ui-monospace,monospace;resize:vertical;min-height:58px}
.eba-input:focus,.eba-code:focus{outline:none;border-color:#e2b84a}
.eba-msg{min-height:16px;margin:4px 0 0;color:#ff9b7a;font-size:12px}
.eba-msg.ok{color:#9fd98a}
.eba-crests{display:flex;gap:8px;flex-wrap:wrap}
.eba-crests button,.eba-btn{min-height:44px;padding:8px 12px;border:1px solid rgba(243,230,200,.25);border-radius:9px;background:rgba(255,244,220,.04);color:#f3e6c8;font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;touch-action:manipulation;display:inline-flex;align-items:center;gap:8px}
.eba-crests button[aria-checked="true"]{border-color:#e2b84a;background:rgba(226,184,74,.18)}
.eba-crests i{width:14px;height:14px;border-radius:50%}
.eba-rank{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.eba-rank strong{font-size:17px}
.eba-rank span{color:#cbbd9f;font-size:12px;font-variant-numeric:tabular-nums}
.eba-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.eba-stats div{color:#cbbd9f;font-size:11px}
.eba-stats b{display:block;margin-top:2px;color:#f3e6c8;font-size:15px;font-variant-numeric:tabular-nums}
.eba-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.eba-note{margin:0;color:#a99d84;font-size:11px;line-height:1.4}
.eba-foot{display:flex;justify-content:flex-end;padding:8px 16px max(10px,env(safe-area-inset-bottom));border-top:1px solid rgba(243,230,200,.15)}
.eba-btn.main{min-width:88px;justify-content:center;border-color:#e2b84a;background:rgba(226,184,74,.2)}
.eba-end{margin:8px 0 10px;color:#e2b84a;font-weight:700;font-size:14px}
@media (max-height:430px){.eba-card{margin-bottom:6px;padding:5px 10px}.eba-stats{grid-template-columns:repeat(4,minmax(0,1fr))}}
`
  document.head.append(style)
}

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`
}

/** The account card for the menu; it keeps itself up to date and opens the panel on click. */
export function makeAccountCard(): HTMLButtonElement {
  ensureStyles()
  const card = document.createElement('button')
  card.type = 'button'
  card.id = 'eba-card'
  card.className = 'eba-card'
  card.innerHTML = '<span class="eba-crest"></span><span class="eba-who"><b></b><small></small><span class="eba-bar"><i></i></span></span><span class="eba-edit">Account</span>'
  const paint = (a: Account) => {
    const lv = levelFor(a.xp)
    card.querySelector<HTMLElement>('.eba-crest')!.style.background = hex(ELEMENTS[a.crest].armor)
    card.querySelector('b')!.textContent = a.name
    card.querySelector('small')!.textContent = `${lv.rank} · Level ${lv.level}`
    card.querySelector<HTMLElement>('.eba-bar i')!.style.width = `${Math.round((100 * lv.into) / lv.need)}%`
    card.setAttribute('aria-label', `Account: ${a.name}, ${lv.rank}, level ${lv.level}. Open account.`)
  }
  paint(getAccount())
  listeners.add(paint)
  card.addEventListener('click', () => openAccount({ onClose: () => card.focus({ preventScroll: true }) }))
  return card
}

/** The account panel (modal). */
export function openAccount(opts: { onClose?: () => void } = {}): void {
  if (document.getElementById('eba-overlay')) return
  ensureStyles()
  let a = getAccount()
  const overlay = document.createElement('div')
  overlay.id = 'eba-overlay'
  overlay.className = 'eba-overlay'
  overlay.innerHTML = `
    <section class="eba-modal" role="dialog" aria-modal="true" aria-labelledby="eba-title">
      <header class="eba-head"><span class="eba-crest"></span><h2 id="eba-title">Your account</h2></header>
      <div class="eba-body">
        <div>
          <p class="eba-label"><label for="eba-name">Name</label></p>
          <input id="eba-name" class="eba-input" maxlength="24" autocomplete="nickname" spellcheck="false">
          <p class="eba-msg" data-msg="name" aria-live="polite"></p>
        </div>
        <div>
          <p class="eba-label">Crest</p>
          <div class="eba-crests" role="radiogroup" aria-label="Crest"></div>
        </div>
        <div>
          <div class="eba-rank"><strong></strong><span></span></div>
          <div class="eba-bar" style="margin-top:6px"><i></i></div>
        </div>
        <div class="eba-stats"></div>
        <div>
          <p class="eba-label">Move to another device</p>
          <p class="eba-note">Your account lives on this device. Copy your code here, then paste it on the other phone or computer under "Use a code".</p>
          <div class="eba-row">
            <button type="button" class="eba-btn" data-act="copy">Copy my code</button>
          </div>
          <textarea class="eba-code" data-code="mine" readonly hidden aria-label="Your account code"></textarea>
          <p class="eba-label" style="margin-top:12px"><label for="eba-paste">Use a code</label></p>
          <textarea id="eba-paste" class="eba-code" placeholder="EB1-…" spellcheck="false"></textarea>
          <div class="eba-row"><button type="button" class="eba-btn" data-act="use">Use this code</button></div>
          <p class="eba-msg" data-msg="code" aria-live="polite"></p>
        </div>
      </div>
      <footer class="eba-foot"><button type="button" class="eba-btn main" data-act="done">Done</button></footer>
    </section>`
  const q = <T extends HTMLElement>(sel: string) => overlay.querySelector<T>(sel)!
  const nameIn = q<HTMLInputElement>('#eba-name')
  const nameMsg = q('[data-msg="name"]')
  const codeMsg = q('[data-msg="code"]')
  const crests = q('.eba-crests')
  const mine = q<HTMLTextAreaElement>('[data-code="mine"]')
  const paste = q<HTMLTextAreaElement>('#eba-paste')
  let confirmUse = ''

  const paint = () => {
    const lv = levelFor(a.xp)
    q('.eba-head .eba-crest').style.background = hex(ELEMENTS[a.crest].armor)
    q('.eba-rank strong').textContent = `${lv.rank} · Level ${lv.level}`
    q('.eba-rank span').textContent = `${lv.into} / ${lv.need} XP`
    q('.eba-modal .eba-bar i').style.width = `${Math.round((100 * lv.into) / lv.need)}%`
    const stats: [string, string | number][] = [
      ['Matches', a.matches],
      ['Wins', a.wins],
      ['Foes defeated', a.kills],
      ['Since', a.created],
    ]
    q('.eba-stats').innerHTML = ''
    for (const [k, v] of stats) {
      const d = document.createElement('div')
      d.textContent = k
      const b = document.createElement('b')
      b.textContent = String(v)
      d.append(b)
      q('.eba-stats').append(d)
    }
    for (const b of crests.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-checked', String(b.dataset.crest === a.crest))
  }

  for (const id of ORDER) {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.crest = id
    b.setAttribute('role', 'radio')
    b.innerHTML = `<i style="background:${hex(ELEMENTS[id].armor)}"></i>${ELEMENTS[id].name}`
    b.addEventListener('click', () => {
      a = { ...a, crest: id as ElementId }
      saveAccount(a)
      paint()
    })
    crests.append(b)
  }
  nameIn.value = a.name
  nameIn.addEventListener('input', () => {
    const problem = nameProblem(nameIn.value)
    nameMsg.textContent = problem ?? ''
    if (!problem && tidyName(nameIn.value) !== a.name) {
      a = { ...a, name: tidyName(nameIn.value) }
      saveAccount(a)
    }
  })

  const close = () => {
    document.removeEventListener('keydown', onKey, true)
    overlay.remove()
    opts.onClose?.()
  }
  const onKey = (e: KeyboardEvent) => {
    // capture phase: keys typed here never reach the game (WASD in the name box)
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }
  overlay.addEventListener('click', async (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act
    if (act === 'done') close()
    if (act === 'copy') {
      mine.value = encodeAccount(a)
      mine.hidden = false
      mine.select()
      try {
        await navigator.clipboard.writeText(mine.value)
        codeMsg.textContent = 'Copied. Paste it on your other device.'
        codeMsg.className = 'eba-msg ok'
      } catch {
        codeMsg.textContent = 'Select the code above and copy it.'
        codeMsg.className = 'eba-msg ok'
      }
    }
    if (act === 'use') {
      const got = decodeAccount(paste.value)
      if ('error' in got) {
        codeMsg.textContent = got.error
        codeMsg.className = 'eba-msg'
        confirmUse = ''
        return
      }
      if (got.account.id === a.id && confirmUse !== paste.value) {
        // the same account: just take the newer numbers
        confirmUse = paste.value
      }
      if (confirmUse !== paste.value) {
        confirmUse = paste.value
        codeMsg.textContent = `This replaces ${a.name} on this device with ${got.account.name} (level ${levelFor(got.account.xp).level}). Press again to confirm.`
        codeMsg.className = 'eba-msg'
        return
      }
      a = got.account
      saveAccount(a)
      nameIn.value = a.name
      paste.value = ''
      confirmUse = ''
      codeMsg.textContent = `Welcome back, ${a.name}.`
      codeMsg.className = 'eba-msg ok'
      paint()
    }
  })
  for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchmove'] as const) overlay.addEventListener(t, (ev) => ev.stopPropagation())
  overlay.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true })
  document.body.append(overlay)
  paint()
  document.addEventListener('keydown', onKey, true)
  q<HTMLButtonElement>('[data-act="done"]').focus({ preventScroll: true })
}
