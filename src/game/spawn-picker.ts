// Fortress Siege: the spawn picker (Tim, 13 Dec: "spawn choice among held bases", then "make it more detailed").
// While the player is down, a card lists every base the war band holds (assault.ts `openSpawns`, camp first, up the
// road) as buttons; a tap (or its number key) picks where they come back. "Furthest" (the default) follows the front.
// The pick holds for later deaths until that base is lost or another is picked.
// Detail per base (assault.ts `spawnDetails`): how it stands (Quiet / Held / Fighting / Under attack), metres and
// seconds of running to the fight, foes and friends within 40 m, and a "Best" tag on the suggested base
// (`suggestSpawn`). Above the buttons a strip of the way up: each base as a dot in its tone, the fight's flag at the
// right end, a cross where the player fell. Page layer only (`eby-` CSS); the game owns the choice and the timing
// (`game.ts` `spawnPick`, `updateSpawnPicker`, `maybeRespawn` through `playerSpawn`).
import { SPAWN_TONE_TEXT, type SpawnDetail, type SpawnSpot } from './assault.ts'

const CSS = `
#eby-pick{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;
  display:none;flex-direction:column;align-items:stretch;gap:6px;width:max-content;max-width:min(96vw,820px);pointer-events:auto;
  padding:8px 10px 9px;border-radius:14px;background:linear-gradient(#14110ee6,#0d0b09f0);border:1px solid #d8bf7a40;
  box-shadow:0 6px 24px #0008;font:600 13px/1.2 system-ui,-apple-system,sans-serif;color:#f3ead7;text-shadow:0 1px 2px #000a}
#eby-pick.on{display:flex}
#eby-pick .eby-head{display:flex;align-items:baseline;justify-content:space-between;gap:14px;font-size:13px}
#eby-pick .eby-left{font-size:15px;color:#ffd98a}
#eby-pick .eby-front{font-size:12px;opacity:.85;font-weight:500}
#eby-pick .eby-front b{color:#ff9a7a;font-weight:700}
#eby-pick .eby-strip{position:relative;height:16px;margin:0 10px}
#eby-pick .eby-way{position:absolute;left:0;right:0;top:7px;height:2px;border-radius:1px;
  background:linear-gradient(90deg,#d8bf7a55,#d8bf7aaa 85%,#ff6b4acc)}
#eby-pick .eby-dot{position:absolute;top:3px;width:10px;height:10px;margin-left:-5px;border-radius:50%;border:1.5px solid #0009;
  box-sizing:border-box;transition:left .3s}
#eby-pick .eby-dot.sel{box-shadow:0 0 0 2px #e7c26b}
#eby-pick .eby-flag{position:absolute;right:-8px;top:-1px;font-size:13px;line-height:1}
#eby-pick .eby-fell{position:absolute;top:0;margin-left:-5px;font-size:12px;line-height:16px;color:#ff8a7a;font-weight:800}
#eby-pick .eby-row{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}
#eby-pick button{min-height:48px;min-width:44px;padding:5px 11px 6px;border-radius:10px;border:1px solid #d8bf7a55;
  background:#1f1c18e6;color:#f3ead7;font:600 13px/1.15 system-ui,-apple-system,sans-serif;cursor:pointer;text-align:left;
  display:flex;flex-direction:column;justify-content:center;gap:3px;touch-action:manipulation;position:relative}
#eby-pick .eby-top{display:flex;align-items:center;gap:6px;white-space:nowrap}
#eby-pick .eby-k{font-size:10px;opacity:.6;border:1px solid #f3ead755;border-radius:4px;padding:0 4px}
#eby-pick .eby-sub{font-size:11px;font-weight:500;opacity:.82;white-space:nowrap}
#eby-pick .eby-tone{font-size:10px;font-weight:700;padding:1px 6px;border-radius:8px;letter-spacing:.02em}
#eby-pick .t-quiet{background:#8a8a8a40;color:#d8d2c6}
#eby-pick .t-held{background:#3e8f5a55;color:#9fe3b2}
#eby-pick .t-contested{background:#c78a2a55;color:#ffd27a}
#eby-pick .t-attack{background:#c0392b77;color:#ffb3a8;animation:eby-pulse 1s ease-in-out infinite}
#eby-pick .d-quiet{background:#b8b0a0}#eby-pick .d-held{background:#5fd08a}
#eby-pick .d-contested{background:#f0b440}#eby-pick .d-attack{background:#ff5a45}
#eby-pick .eby-best{position:absolute;top:-7px;right:6px;font-size:9px;font-weight:800;padding:0 5px;border-radius:6px;
  background:#e7c26b;color:#1c1408;text-shadow:none;letter-spacing:.04em}
#eby-pick button.sel{background:#5d451ae6;border-color:#e7c26b;box-shadow:0 0 0 1px #e7c26b66}
#eby-pick button.front{border-style:dashed}
#eby-pick button.hot:not(.sel){border-color:#ff6b5a88}
@keyframes eby-pulse{50%{opacity:.55}}
body.eb-phone #eby-pick .eby-k{display:none}
@media (max-height:420px){
  #eby-pick{bottom:calc(6px + env(safe-area-inset-bottom));padding:5px 8px 6px;gap:4px;
    left:max(10px,env(safe-area-inset-left));transform:none;max-width:calc(100vw - 250px - env(safe-area-inset-left))}
  #eby-pick .eby-row{flex-wrap:nowrap;overflow-x:auto;justify-content:flex-start;padding-top:6px;scrollbar-width:none}
  #eby-pick .eby-row::-webkit-scrollbar{display:none}
  #eby-pick button{min-height:44px;padding:4px 9px;font-size:12px;flex:none}
  #eby-pick .eby-left{font-size:13px}
}
@media (prefers-reduced-motion:reduce){#eby-pick .t-attack{animation:none}#eby-pick .eby-dot{transition:none}}
`

export interface PickView {
  spots: readonly SpawnSpot[]
  /** detail per spot, same order */
  details: readonly SpawnDetail[]
  /** the player's pick (null = Furthest) and the base the card suggests */
  chosen: string | null
  suggest: string | null
  /** seconds to the respawn */
  left: number
  /** the line being fought for ("The ford stockade") */
  front: string
  /** where the player fell on the strip (0..1), or null */
  fell: number | null
}

export interface SpawnPicker {
  /** show the card (null hides it) */
  update(view: PickView | null): void
  hide(): void
  /** a number key while shown: 1 = Furthest, 2.. = the spawns in order; true when it picked */
  key(n: number): boolean
  readonly shown: boolean
}

interface Slot {
  id: string | null
  btn: HTMLButtonElement
  sub: HTMLElement
  tone: HTMLElement | null
  best: HTMLElement
}

const metres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`)

export function initSpawnPicker(parent: HTMLElement, onPick: (id: string | null) => void): SpawnPicker {
  if (!document.getElementById('eby-css')) {
    const st = document.createElement('style')
    st.id = 'eby-css'
    st.textContent = CSS
    document.head.appendChild(st)
  }
  const root = document.createElement('div')
  root.id = 'eby-pick'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Choose where you come back')
  const head = document.createElement('div')
  head.className = 'eby-head'
  const left = document.createElement('span')
  left.className = 'eby-left'
  const front = document.createElement('span')
  front.className = 'eby-front'
  head.append(left, front)
  const strip = document.createElement('div')
  strip.className = 'eby-strip'
  const way = document.createElement('div')
  way.className = 'eby-way'
  const flag = document.createElement('span')
  flag.className = 'eby-flag'
  flag.textContent = '⚑'
  flag.title = 'The fight'
  const fell = document.createElement('span')
  fell.className = 'eby-fell'
  fell.textContent = '✕'
  fell.title = 'Where you fell'
  strip.append(way, flag, fell)
  const row = document.createElement('div')
  row.className = 'eby-row'
  root.append(head, strip, row)
  parent.appendChild(root)
  // stop taps and clicks here from reaching the field (a click there would punch or grab the mouse)
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'click']) root.addEventListener(ev, (e) => e.stopPropagation())

  let key = ''
  let slots: Slot[] = []
  let dots: HTMLElement[] = []
  let shown = false
  // number keys while the card shows (1 = Furthest); the move wheel's numbers are its own and it is shut while down
  window.addEventListener('keydown', (e) => {
    if (!shown || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const m = /^Digit([1-9])$/.exec(e.code)
    if (!m) return
    const n = Number(m[1])
    if (n > slots.length) return
    onPick(slots[n - 1].id)
    e.preventDefault()
  })

  const build = (spots: readonly SpawnSpot[]) => {
    row.textContent = ''
    for (const d of dots) d.remove()
    dots = spots.map((s) => {
      const d = document.createElement('span')
      d.className = 'eby-dot'
      d.title = s.name
      strip.insertBefore(d, flag)
      return d
    })
    const ids = [null, ...spots.map((s) => s.id)]
    slots = ids.map((id, i) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      const top = document.createElement('span')
      top.className = 'eby-top'
      const k = document.createElement('span')
      k.className = 'eby-k'
      k.textContent = String(i + 1)
      const name = document.createElement('span')
      name.textContent = id === null ? 'Furthest' : spots[i - 1].name
      top.append(k, name)
      let tone: HTMLElement | null = null
      if (id !== null) {
        tone = document.createElement('span')
        tone.className = 'eby-tone'
        top.append(tone)
      } else btn.classList.add('front')
      const sub = document.createElement('span')
      sub.className = 'eby-sub'
      const best = document.createElement('span')
      best.className = 'eby-best'
      best.textContent = 'BEST'
      best.hidden = true
      btn.append(top, sub, best)
      btn.addEventListener('click', () => onPick(id))
      row.appendChild(btn)
      return { id, btn, sub, tone, best }
    })
  }

  return {
    get shown() {
      return shown
    },
    update(v) {
      if (!v) {
        this.hide()
        return
      }
      const k = v.spots.map((s) => s.id).join(',')
      if (k !== key) {
        key = k
        build(v.spots)
      }
      const t = Math.max(0, Math.ceil(v.left))
      left.textContent = t > 0 ? `Back in ${t}` : 'Coming back…'
      front.innerHTML = ''
      front.append('The fight: ')
      const b = document.createElement('b')
      b.textContent = v.front
      front.append(b)
      const furthest = v.details[v.details.length - 1]
      for (const s of slots) {
        const d = s.id === null ? furthest : v.details.find((q) => q.id === s.id)
        const spot = s.id === null ? v.spots[v.spots.length - 1] : v.spots.find((q) => q.id === s.id)
        s.btn.classList.toggle('sel', s.id === v.chosen)
        if (!d || !spot) continue
        s.btn.classList.toggle('hot', d.tone === 'attack')
        if (s.tone) {
          s.tone.className = `eby-tone t-${d.tone}`
          s.tone.textContent = SPAWN_TONE_TEXT[d.tone]
        }
        const fight = d.toFront > 0 ? `${metres(d.toFront)} · ~${d.run} s run` : 'at the fight'
        s.sub.textContent = s.id === null ? `${spot.name} · ${metres(d.toFront)}` : `${fight} · ⚔${d.foes} ⛨${d.allies}`
        s.btn.title = `${spot.name}: ${SPAWN_TONE_TEXT[d.tone]}, ${d.foes} foes and ${d.allies} of the war band within 40 m`
        s.best.hidden = s.id === null || s.id !== v.suggest
      }
      v.details.forEach((d, i) => {
        const dot = dots[i]
        if (!dot) return
        dot.style.left = `${(d.along * 100).toFixed(1)}%`
        dot.className = `eby-dot d-${d.tone}${d.id === v.chosen ? ' sel' : ''}`
      })
      fell.hidden = v.fell === null
      if (v.fell !== null) fell.style.left = `${(v.fell * 100).toFixed(1)}%`
      if (!shown) {
        shown = true
        root.classList.add('on')
      }
    },
    hide() {
      if (!shown) return
      shown = false
      root.classList.remove('on')
    },
    key(n) {
      if (!shown || n < 1 || n > slots.length) return false
      onPick(slots[n - 1].id)
      return true
    },
  }
}
