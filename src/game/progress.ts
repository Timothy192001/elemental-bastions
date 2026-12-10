// progress.ts — standalone lifetime stats and achievements (ChatGPT). Saved slightly compacted; logic unchanged.
export type ElementId = 'earth' | 'fire' | 'air' | 'water'
type EventType = 'kill' | 'wall_built' | 'tower_built' | 'summon' | 'art_used' | 'core_destroyed' | 'match_start' | 'match_end' | 'stand_end' | 'assault_end'
interface ProgressEvent { type: EventType; element: ElementId; won?: boolean; seconds?: number; waves?: number; gate?: boolean }
interface ElementStats {
  matches: number; wins: number; losses: number; kills: number; walls: number; towers: number
  summons: number; artsUsed: number; coresDestroyed: number; fastestWinSeconds: number | null
  currentWinStreak: number; bestWinStreak: number
  /** Last Stand (9.7): matches with all ten waves held, and the most waves held in one match. */
  standWins: number; bestWave: number
  /** Fortress Siege (10.12): sieges that got through the curtain wall's gate, and sieges won (the Throne broken). */
  gateBreaks: number; throneBreaks: number
}
interface Stats { total: ElementStats; byElement: Record<ElementId, ElementStats> }
interface StoredProgress { stats: Stats; unlocked: Record<string, string> }
interface Achievement { id: string; title: string; description: string; unlocked: (stats: Stats) => boolean }

const STORAGE_KEY = 'eb_progress'
const ELEMENTS: ElementId[] = ['earth', 'fire', 'air', 'water']

function emptyElementStats(): ElementStats {
  return { matches: 0, wins: 0, losses: 0, kills: 0, walls: 0, towers: 0, summons: 0, artsUsed: 0,
    coresDestroyed: 0, fastestWinSeconds: null, currentWinStreak: 0, bestWinStreak: 0, standWins: 0, bestWave: 0,
    gateBreaks: 0, throneBreaks: 0 }
}
function emptyStats(): Stats {
  const byElement = {} as Record<ElementId, ElementStats>
  for (const e of ELEMENTS) byElement[e] = emptyElementStats()
  return { total: emptyElementStats(), byElement }
}
function emptyProgress(): StoredProgress { return { stats: emptyStats(), unlocked: {} } }
function isElementId(v: unknown): v is ElementId { return v === 'earth' || v === 'fire' || v === 'air' || v === 'water' }
function finiteCount(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0
  return Math.max(0, Math.floor(v))
}
function validFastestWin(v: unknown): number | null {
  if (v === null) return null
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null
  return v
}
function normalizeElementStats(value: unknown): ElementStats {
  const s = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  return { matches: finiteCount(s.matches), wins: finiteCount(s.wins), losses: finiteCount(s.losses),
    kills: finiteCount(s.kills), walls: finiteCount(s.walls), towers: finiteCount(s.towers),
    summons: finiteCount(s.summons), artsUsed: finiteCount(s.artsUsed), coresDestroyed: finiteCount(s.coresDestroyed),
    fastestWinSeconds: validFastestWin(s.fastestWinSeconds), currentWinStreak: finiteCount(s.currentWinStreak),
    bestWinStreak: finiteCount(s.bestWinStreak), standWins: finiteCount(s.standWins), bestWave: finiteCount(s.bestWave),
    gateBreaks: finiteCount(s.gateBreaks), throneBreaks: finiteCount(s.throneBreaks) }
}
function readProgress(): StoredProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return emptyProgress()
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return emptyProgress()
    const src = parsed as Record<string, unknown>
    const st = typeof src.stats === 'object' && src.stats !== null ? (src.stats as Record<string, unknown>) : {}
    const be = typeof st.byElement === 'object' && st.byElement !== null ? (st.byElement as Record<string, unknown>) : {}
    const byElement = {} as Record<ElementId, ElementStats>
    for (const e of ELEMENTS) byElement[e] = normalizeElementStats(be[e])
    const unlocked: Record<string, string> = {}
    if (typeof src.unlocked === 'object' && src.unlocked !== null && !Array.isArray(src.unlocked)) {
      for (const [id, ts] of Object.entries(src.unlocked as Record<string, unknown>)) if (typeof ts === 'string') unlocked[id] = ts
    }
    return { stats: { total: normalizeElementStats(st.total), byElement }, unlocked }
  } catch { return emptyProgress() }
}
let progressCache: StoredProgress | undefined
function progress(): StoredProgress { if (!progressCache) progressCache = readProgress(); return progressCache }
function saveProgress(): void {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress())) } catch { /* in-memory only */ }
}
function cloneStats(stats: Stats): Stats {
  const byElement = {} as Record<ElementId, ElementStats>
  for (const e of ELEMENTS) byElement[e] = { ...stats.byElement[e] }
  return { total: { ...stats.total }, byElement }
}
const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_win', title: 'First Win', description: 'Win your first match.', unlocked: (s) => s.total.wins >= 1 },
  { id: 'all_elements', title: 'Fourfold', description: 'Win a match with every element.', unlocked: (s) => ELEMENTS.every((e) => s.byElement[e].wins > 0) },
  { id: 'streak_3', title: 'On a Roll', description: 'Win three matches in a row.', unlocked: (s) => s.total.bestWinStreak >= 3 },
  { id: 'streak_10', title: 'Unstoppable', description: 'Win ten matches in a row.', unlocked: (s) => s.total.bestWinStreak >= 10 },
  { id: 'kills_100', title: 'Hundred Down', description: 'Defeat 100 foes.', unlocked: (s) => s.total.kills >= 100 },
  { id: 'kills_500', title: 'Battle-Hardened', description: 'Defeat 500 foes.', unlocked: (s) => s.total.kills >= 500 },
  { id: 'fast_win_5', title: 'Swift Victory', description: 'Win a match in under five minutes.', unlocked: (s) => s.total.fastestWinSeconds !== null && s.total.fastestWinSeconds < 300 },
  { id: 'fast_win_3', title: 'Lightning Strike', description: 'Win a match in under three minutes.', unlocked: (s) => s.total.fastestWinSeconds !== null && s.total.fastestWinSeconds < 180 },
  { id: 'walls_50', title: 'Stone by Stone', description: 'Build 50 walls.', unlocked: (s) => s.total.walls >= 50 },
  { id: 'towers_50', title: 'High Ground', description: 'Build 50 towers.', unlocked: (s) => s.total.towers >= 50 },
  { id: 'summons_100', title: 'Raise the Host', description: 'Summon 100 soldiers.', unlocked: (s) => s.total.summons >= 100 },
  { id: 'arts_50', title: 'Elemental Force', description: 'Use your special ability 50 times.', unlocked: (s) => s.total.artsUsed >= 50 },
  { id: 'cores_10', title: 'Corebreaker', description: 'Destroy 10 rival cores.', unlocked: (s) => s.total.coresDestroyed >= 10 },
  { id: 'cores_50', title: 'Shatterpoint', description: 'Destroy 50 rival cores.', unlocked: (s) => s.total.coresDestroyed >= 50 },
  { id: 'stand_held', title: 'The Heartstone Stands', description: 'Hold all ten waves in Last Stand.', unlocked: (s) => s.total.standWins >= 1 },
  { id: 'stand_endless_15', title: 'Unbroken', description: 'Hold 15 waves in Last Stand Endless.', unlocked: (s) => s.total.bestWave >= 15 },
  { id: 'assault_gate', title: 'Through the Gate', description: 'Break into the Hollow Citadel past its curtain wall.', unlocked: (s) => s.total.gateBreaks >= 1 },
  { id: 'assault_throne', title: 'The Throne Is Broken', description: 'Win a Fortress Siege.', unlocked: (s) => s.total.throneBreaks >= 1 },
  { id: 'matches_25', title: 'Veteran', description: 'Play 25 matches.', unlocked: (s) => s.total.matches >= 25 },
]
let toastQueue: Achievement[] = []
let toastIsShowing = false
const A = 'var(--ebp-accent, #e2b84a)'
function ensureStyles(): void {
  if (document.getElementById('eb-progress-css')) return
  const style = document.createElement('style')
  style.id = 'eb-progress-css'
  style.textContent = `
.ebp-toast-stack{position:fixed;top:max(12px,env(safe-area-inset-top));left:50%;z-index:60;display:grid;justify-items:center;gap:8px;width:min(360px,calc(100vw - 24px));transform:translateX(-50%);pointer-events:none;font-family:system-ui,sans-serif}
.ebp-toast{width:100%;padding:12px 16px;border:1px solid rgba(226,184,74,.65);border-radius:12px;background:rgba(20,17,14,.94);color:#f3e6c8;box-shadow:0 8px 26px rgba(0,0,0,.4);animation:ebp-toast-in 220ms ease-out both}
.ebp-toast-title{display:block;margin-bottom:3px;color:#e2b84a;font-size:14px;font-weight:700}
.ebp-toast-description{display:block;font-size:12px;line-height:1.35}
@keyframes ebp-toast-in{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:translateY(0)}}
.ebp-overlay{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:rgba(8,7,6,.78);color:#f3e6c8;font-family:system-ui,sans-serif}
.ebp-modal{display:flex;flex-direction:column;width:min(900px,100%);height:min(720px,100%);min-height:0;overflow:hidden;border:1px solid ${A};border-radius:14px;background:rgba(20,17,14,.98);box-shadow:0 16px 50px rgba(0,0,0,.5)}
.ebp-header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px 0}
.ebp-title{margin:0;color:${A};font-size:22px;line-height:1.2}
.ebp-tabs{display:flex;gap:8px;padding:10px 16px;border-bottom:1px solid rgba(243,230,200,.15)}
.ebp-tab,.ebp-done{min-width:44px;min-height:44px;padding:9px 14px;border:1px solid rgba(243,230,200,.25);border-radius:9px;background:rgba(255,244,220,.04);color:#f3e6c8;font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.ebp-tab[aria-selected="true"]{border-color:${A};background:color-mix(in srgb,${A} 20%,#14110e)}
.ebp-content{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:12px 16px}
.ebp-footer{display:flex;justify-content:flex-end;padding:8px 16px max(10px,env(safe-area-inset-bottom));border-top:1px solid rgba(243,230,200,.15)}
.ebp-done{min-width:88px;border-color:${A};background:color-mix(in srgb,${A} 20%,#14110e)}
.ebp-stat-card{margin-bottom:10px;padding:10px;border:1px solid rgba(243,230,200,.14);border-radius:10px;background:rgba(255,244,220,.035)}
.ebp-stat-card-title{margin:0 0 8px;color:#f3e6c8;font-size:14px;font-weight:700}
.ebp-stat-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.ebp-stat{min-width:0;color:#cbbd9f;font-size:11px;line-height:1.25}
.ebp-stat strong{display:block;margin-top:2px;color:#f3e6c8;font-size:14px;font-variant-numeric:tabular-nums}
.ebp-achievement-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.ebp-achievement{padding:10px 12px;border:1px solid rgba(243,230,200,.15);border-radius:10px;background:rgba(255,244,220,.035)}
.ebp-achievement.ebp-locked{opacity:.45}
.ebp-achievement-title{margin:0 0 4px;color:${A};font-size:13px;font-weight:700}
.ebp-achievement-description{margin:0;color:#d7c9aa;font-size:11px;line-height:1.35}
.ebp-achievement-status{display:inline-block;margin-top:6px;color:#cbbd9f;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.ebp-achievement:not(.ebp-locked) .ebp-achievement-status{color:${A}}
.ebp-overlay button:focus-visible{outline:2px solid ${A};outline-offset:2px}
@media (max-width:520px){.ebp-header,.ebp-tabs,.ebp-content,.ebp-footer{padding-inline:12px}.ebp-stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ebp-achievement-list{grid-template-columns:1fr}}
@media (orientation:landscape) and (max-height:500px){.ebp-header{padding-top:6px}.ebp-title{font-size:19px}.ebp-tabs{padding-top:5px;padding-bottom:5px}.ebp-content{padding-top:8px;padding-bottom:8px}.ebp-footer{padding-top:5px;padding-bottom:max(6px,env(safe-area-inset-bottom))}.ebp-stat-card{margin-bottom:7px;padding:8px}.ebp-stat-grid{grid-template-columns:repeat(6,minmax(0,1fr))}.ebp-achievement-list{grid-template-columns:repeat(3,minmax(0,1fr))}}
`
  document.head.append(style)
}
function showAchievementToast(a: Achievement): void {
  ensureStyles()
  let stack = document.getElementById('ebp-toast-stack')
  if (!stack) {
    stack = document.createElement('div')
    stack.id = 'ebp-toast-stack'
    stack.className = 'ebp-toast-stack'
    stack.setAttribute('aria-live', 'polite')
    stack.setAttribute('aria-atomic', 'true')
    document.body.append(stack)
  }
  const toast = document.createElement('div')
  toast.className = 'ebp-toast'
  const title = document.createElement('span')
  title.className = 'ebp-toast-title'
  title.textContent = `Achievement unlocked: ${a.title}`
  const desc = document.createElement('span')
  desc.className = 'ebp-toast-description'
  desc.textContent = a.description
  toast.append(title, desc)
  stack.replaceChildren(toast)
  window.setTimeout(() => { toast.remove(); toastIsShowing = false; showNextToast() }, 3000)
}
function showNextToast(): void {
  if (toastIsShowing || toastQueue.length === 0) return
  toastIsShowing = true
  const next = toastQueue.shift()
  if (next) showAchievementToast(next)
}
function checkAchievements(): void {
  const stored = progress()
  const fresh: Achievement[] = []
  for (const a of ACHIEVEMENTS) {
    if (stored.unlocked[a.id] || !a.unlocked(stored.stats)) continue
    stored.unlocked[a.id] = new Date().toISOString()
    fresh.push(a)
  }
  if (fresh.length > 0) { saveProgress(); toastQueue.push(...fresh); showNextToast() }
}
function updateStats(s: ElementStats, e: ProgressEvent): void {
  switch (e.type) {
    case 'match_start': s.matches += 1; break
    case 'kill': s.kills += 1; break
    case 'wall_built': s.walls += 1; break
    case 'tower_built': s.towers += 1; break
    case 'summon': s.summons += 1; break
    case 'art_used': s.artsUsed += 1; break
    case 'core_destroyed': s.coresDestroyed += 1; break
    case 'stand_end':
      if (e.won === true) s.standWins += 1
      s.bestWave = Math.max(s.bestWave, finiteCount(e.waves))
      break
    case 'assault_end':
      if (e.gate === true || e.won === true) s.gateBreaks += 1
      if (e.won === true) s.throneBreaks += 1
      break
    case 'match_end': {
      if (e.won === true) {
        s.wins += 1
        s.currentWinStreak += 1
        s.bestWinStreak = Math.max(s.bestWinStreak, s.currentWinStreak)
        if (typeof e.seconds === 'number' && Number.isFinite(e.seconds)) {
          const sec = Math.max(0, e.seconds)
          s.fastestWinSeconds = s.fastestWinSeconds === null ? sec : Math.min(s.fastestWinSeconds, sec)
        }
      } else {
        s.losses += 1
        s.currentWinStreak = 0
      }
      break
    }
  }
}
export function recordEvent(event: ProgressEvent): void {
  if (!isElementId(event.element)) return
  const stored = progress()
  updateStats(stored.stats.total, event)
  updateStats(stored.stats.byElement[event.element], event)
  saveProgress()
  checkAchievements()
}
export function getProgress(): Stats { return cloneStats(progress().stats) }
export function resetProgress(): void {
  progressCache = emptyProgress()
  toastQueue = []
  saveProgress()
  const overlay = document.getElementById('ebp-overlay')
  if (overlay) {
    const content = overlay.querySelector<HTMLElement>('.ebp-content')
    const sel = overlay.querySelector<HTMLButtonElement>('.ebp-tab[aria-selected="true"]')
    if (content && sel?.dataset.tab === 'stats') renderStatsTab(content, progress().stats)
  }
}
function formatDuration(seconds: number | null): string {
  if (seconds === null) return '—'
  const w = Math.floor(seconds)
  return `${Math.floor(w / 60)}:${String(w % 60).padStart(2, '0')}`
}
function addStat(grid: HTMLElement, label: string, value: string | number): void {
  const item = document.createElement('div')
  item.className = 'ebp-stat'
  const name = document.createElement('span')
  name.textContent = label
  const amount = document.createElement('strong')
  amount.textContent = String(value)
  item.append(name, amount)
  grid.append(item)
}
function makeStatCard(titleText: string, s: ElementStats): HTMLElement {
  const card = document.createElement('section')
  card.className = 'ebp-stat-card'
  const title = document.createElement('h3')
  title.className = 'ebp-stat-card-title'
  title.textContent = titleText
  const grid = document.createElement('div')
  grid.className = 'ebp-stat-grid'
  addStat(grid, 'Matches', s.matches); addStat(grid, 'Wins', s.wins); addStat(grid, 'Losses', s.losses)
  addStat(grid, 'Kills', s.kills); addStat(grid, 'Walls', s.walls); addStat(grid, 'Towers', s.towers)
  addStat(grid, 'Summons', s.summons); addStat(grid, 'Arts used', s.artsUsed); addStat(grid, 'Cores destroyed', s.coresDestroyed)
  addStat(grid, 'Fastest win', formatDuration(s.fastestWinSeconds)); addStat(grid, 'Current streak', s.currentWinStreak)
  addStat(grid, 'Best streak', s.bestWinStreak)
  card.append(title, grid)
  return card
}
function renderStatsTab(content: HTMLElement, stats: Stats): void {
  content.replaceChildren()
  content.append(makeStatCard('Total', stats.total))
  for (const e of ELEMENTS) content.append(makeStatCard(e.charAt(0).toUpperCase() + e.slice(1), stats.byElement[e]))
}
function renderAchievementsTab(content: HTMLElement, unlocked: Record<string, string>): void {
  content.replaceChildren()
  const list = document.createElement('div')
  list.className = 'ebp-achievement-list'
  for (const a of ACHIEVEMENTS) {
    const ok = Boolean(unlocked[a.id])
    const card = document.createElement('article')
    card.className = ok ? 'ebp-achievement' : 'ebp-achievement ebp-locked'
    const title = document.createElement('h3')
    title.className = 'ebp-achievement-title'
    title.textContent = a.title
    const desc = document.createElement('p')
    desc.className = 'ebp-achievement-description'
    desc.textContent = a.description
    const status = document.createElement('span')
    status.className = 'ebp-achievement-status'
    status.textContent = ok ? 'Unlocked' : 'Locked'
    card.append(title, desc, status)
    list.append(card)
  }
  content.append(list)
}
export function openProgress(opts: { accent: string; onClose?: () => void }): void {
  if (document.getElementById('ebp-overlay')) return
  ensureStyles()
  const overlay = document.createElement('div')
  overlay.id = 'ebp-overlay'
  overlay.className = 'ebp-overlay'
  overlay.style.setProperty('--ebp-accent', opts.accent || '#e2b84a')
  const modal = document.createElement('section')
  modal.className = 'ebp-modal'
  modal.setAttribute('role', 'dialog')
  modal.setAttribute('aria-modal', 'true')
  modal.setAttribute('aria-labelledby', 'ebp-title')
  const header = document.createElement('header')
  header.className = 'ebp-header'
  const title = document.createElement('h2')
  title.id = 'ebp-title'
  title.className = 'ebp-title'
  title.textContent = 'Progress'
  header.append(title)
  const tabs = document.createElement('div')
  tabs.className = 'ebp-tabs'
  tabs.setAttribute('role', 'tablist')
  const content = document.createElement('div')
  content.className = 'ebp-content'
  content.tabIndex = 0
  const mkTab = (label: string, id: string): HTMLButtonElement => {
    const b = document.createElement('button')
    b.className = 'ebp-tab'; b.type = 'button'; b.textContent = label; b.dataset.tab = id
    b.setAttribute('role', 'tab')
    return b
  }
  const statsTab = mkTab('Stats', 'stats')
  const achTab = mkTab('Achievements', 'achievements')
  const renderTab = (tab: 'stats' | 'achievements'): void => {
    statsTab.setAttribute('aria-selected', String(tab === 'stats'))
    achTab.setAttribute('aria-selected', String(tab === 'achievements'))
    if (tab === 'stats') renderStatsTab(content, progress().stats)
    else renderAchievementsTab(content, progress().unlocked)
  }
  statsTab.addEventListener('click', () => renderTab('stats'))
  achTab.addEventListener('click', () => renderTab('achievements'))
  tabs.append(statsTab, achTab)
  const footer = document.createElement('footer')
  footer.className = 'ebp-footer'
  const done = document.createElement('button')
  done.className = 'ebp-done'; done.type = 'button'; done.textContent = 'Done'
  const onKeyDown = (event: KeyboardEvent): void => {
    event.stopImmediatePropagation()
    if (event.key === 'Escape') { event.preventDefault(); close() }
  }
  const close = (): void => {
    document.removeEventListener('keydown', onKeyDown, true)
    overlay.remove()
    opts.onClose?.()
  }
  done.addEventListener('click', close)
  footer.append(done)
  for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchmove'] as const) overlay.addEventListener(t, (ev) => ev.stopPropagation())
  overlay.addEventListener('wheel', (ev) => ev.stopPropagation(), { passive: true })
  modal.append(header, tabs, content, footer)
  overlay.append(modal)
  document.body.append(overlay)
  renderTab('stats')
  document.addEventListener('keydown', onKeyDown, true)
  done.focus({ preventScroll: true })
}
// ChatGPT hooks: match_start at match start; kill on foe defeat; wall_built/tower_built; summon; art_used; core_destroyed; match_end {won, seconds}.
