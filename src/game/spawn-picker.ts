// Fortress Siege: the spawn picker (Tim, 13 Dec, chat A's list: "spawn choice among held bases"). While the player
// is down, a small card lists every base the war band holds (assault.ts `openSpawns`, camp first, up the road) as
// buttons; a tap (or its number key) picks where they come back. "Furthest" (the default) follows the front. The
// pick holds for later deaths until that base is lost or another is picked. Page layer only (`eby-` CSS); the game
// owns the choice and the timing (`game.ts` `spawnPick`, `maybeRespawn` through `playerSpawn`).
import type { SpawnSpot } from './assault.ts'

const CSS = `
#eby-pick{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;
  display:none;flex-direction:column;align-items:center;gap:6px;max-width:min(94vw,760px);pointer-events:auto;
  font:600 13px/1.2 system-ui,-apple-system,sans-serif;color:#f3ead7;text-shadow:0 1px 2px #000a}
#eby-pick.on{display:flex}
#eby-pick .eby-head{font-size:13px;opacity:.92;letter-spacing:.02em}
#eby-pick .eby-row{display:flex;flex-wrap:wrap;justify-content:center;gap:6px}
#eby-pick button{min-height:44px;min-width:44px;padding:6px 12px;border-radius:10px;border:1px solid #d8bf7a55;
  background:#1c1a17d9;color:#f3ead7;font:600 13px/1.15 system-ui,-apple-system,sans-serif;cursor:pointer;
  display:flex;align-items:center;gap:6px;touch-action:manipulation}
#eby-pick button .eby-k{font-size:11px;opacity:.6;border:1px solid #f3ead755;border-radius:4px;padding:0 4px}
#eby-pick button.sel{background:#6b4f1dd9;border-color:#e7c26b;box-shadow:0 0 0 1px #e7c26b66}
#eby-pick button.front{border-style:dashed}
body.eb-phone #eby-pick .eby-k{display:none}
@media (max-height:420px){#eby-pick button{padding:5px 9px;font-size:12px}#eby-pick{bottom:calc(8px + env(safe-area-inset-bottom))}}
`

export interface SpawnPicker {
  /** show the card with these spawns (`chosen` null = Furthest) and seconds left; hidden when `spots` is null */
  update(spots: readonly SpawnSpot[] | null, chosen: string | null, left: number): void
  hide(): void
  /** a number key while shown: 1 = Furthest, 2.. = the spawns in order; true when it picked */
  key(n: number): boolean
  readonly shown: boolean
}

export function initSpawnPicker(parent: HTMLElement, onPick: (id: string | null) => void): SpawnPicker {
  if (!document.getElementById('eby-css')) {
    const st = document.createElement('style')
    st.id = 'eby-css'
    st.textContent = CSS
    document.head.appendChild(st)
  }
  const root = document.createElement('div')
  root.id = 'eby-pick'
  root.setAttribute('aria-label', 'Choose where you come back')
  const head = document.createElement('div')
  head.className = 'eby-head'
  const row = document.createElement('div')
  row.className = 'eby-row'
  root.append(head, row)
  parent.appendChild(root)
  // stop taps and clicks here from reaching the field (a click there would punch or grab the mouse)
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'click']) root.addEventListener(ev, (e) => e.stopPropagation())

  let key = ''
  let ids: (string | null)[] = []
  let shown = false
  // number keys while the card shows (1 = Furthest); the move wheel's numbers are its own and it is shut while down
  window.addEventListener('keydown', (e) => {
    if (!shown || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    const m = /^Digit([1-9])$/.exec(e.code)
    if (!m) return
    const n = Number(m[1])
    if (n > ids.length) return
    onPick(ids[n - 1])
    e.preventDefault()
  })
  const build = (spots: readonly SpawnSpot[], chosen: string | null) => {
    row.textContent = ''
    ids = [null, ...spots.map((s) => s.id)]
    ids.forEach((id, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      const name = id === null ? 'Furthest' : spots[i - 1].name
      const k = document.createElement('span')
      k.className = 'eby-k'
      k.textContent = String(i + 1)
      b.append(k, document.createTextNode(name))
      if (id === null) b.classList.add('front')
      if (id === chosen) b.classList.add('sel')
      b.addEventListener('click', () => onPick(id))
      row.appendChild(b)
    })
  }
  return {
    get shown() {
      return shown
    },
    update(spots, chosen, left) {
      if (!spots) {
        this.hide()
        return
      }
      const k = spots.map((s) => s.id).join(',') + '|' + chosen
      if (k !== key) {
        key = k
        build(spots, chosen)
      }
      const t = Math.max(0, Math.ceil(left))
      head.textContent = t > 0 ? `Back in ${t}. Come back at:` : 'Coming back at:'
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
      if (!shown || n < 1 || n > ids.length) return false
      onPick(ids[n - 1])
      return true
    },
  }
}
