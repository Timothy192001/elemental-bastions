// The QA bar (`ebqa-`), only with `?qa=1` in the address: one tap to the places that take many to reach, from wherever
// the game is, and a live badge of frames and draw calls a second look can trust on every screen.
import { toElement } from '../../bases/core/index.ts'
import { loadBasesSave } from '../../bases/factions/save/index.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'

/** Last Stand's first wave with a warlord (legion.ts). */
const BOSS_WAVE = 5
/** Seconds between two readings of the badge. */
const READ = 0.5

const CSS = `
.ebqa{position:fixed;z-index:70;top:calc(max(8px,env(safe-area-inset-top)) + 54px);left:max(8px,env(safe-area-inset-left));display:flex;flex-wrap:wrap;gap:4px;max-width:min(390px,calc(100vw - 16px));pointer-events:none;font:600 12px/1.15 system-ui,sans-serif}
.ebqa button{pointer-events:auto;min-width:44px;min-height:44px;padding:4px 9px;border:1px solid #7fe0c4;border-radius:9px;background:#08110fe0;color:#dffcf3;font:inherit;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.ebqa button:disabled{opacity:.5}
.ebqa .ebqa-badge{font-variant-numeric:tabular-nums;text-align:left;white-space:pre}
.ebqa.small .ebqa-go{display:none}
.ebqa.small .ebqa-badge{opacity:.78}
body:has(.ebct-defend) .ebqa{left:calc(max(8px,env(safe-area-inset-left)) + 164px)}
.ebqa.bad .ebqa-badge{border-color:#ff8a7a}
`

const OVERLAYS = '#ebs-settings-overlay, #ebt-tutorial, #eba-overlay, #ebcd-overlay'
const DRAWS = ['drawArrays', 'drawElements', 'drawRangeElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const

/** Counts every draw call of the page, whichever of the game's renderers makes it (menu, match, city, designer). */
function countDraws(): { take(): number; stop(): void } {
  let n = 0
  const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>
  const were = DRAWS.map((k) => [k, gl[k]] as const)
  for (const [k, was] of were)
    gl[k] = function (this: unknown, ...a: unknown[]) {
      n++
      return was.apply(this, a)
    }
  return {
    take: () => {
      const was = n
      n = 0
      return was
    },
    stop: () => {
      for (const [k, was] of were) gl[k] = was
    },
  }
}

const wait = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms))
const faction = () => loadBasesSave().faction ?? 'stone'

interface City {
  ready: boolean
  failed: string
  defense: unknown
}

/** Out of the match and of every overlay, to the main menu. `city`: the walkable base may stay. */
function home(ctx: FeatureContext, city = false): void {
  for (let i = 0; i < 4 && document.querySelector(OVERLAYS); i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
  if (ctx.phase !== 'menu') ctx.hook('pauseAction', 'quit')
  ctx.hook('leaveVisit')
  ctx.hook('closeBase')
  if (!city) ctx.hook('closeCity')
}

/** Into the walkable base; done once its gates are open. */
async function walk(ctx: FeatureContext): Promise<void> {
  home(ctx, true)
  const info = () => ctx.hook<City | null>('cityInfo')
  if (!info()) ctx.hook('openCity', faction())
  for (let c = info(); !c?.ready; c = info()) {
    if (!c || c.failed) throw new Error(c?.failed || 'the base did not open')
    await wait(150)
  }
}

const PLACES: readonly { id: string; name: string; go(ctx: FeatureContext): Promise<void> | void }[] = [
  {
    id: 'base',
    name: 'Walkable Base',
    go: async (ctx) => {
      await walk(ctx)
      if (ctx.hook<City>('cityInfo').defense) ctx.hook('cityDefend', false)
    },
  },
  {
    id: 'wall',
    name: 'Upper Wall Defense',
    go: async (ctx) => {
      await walk(ctx)
      await ctx.hook<Promise<void>>('cityDefend', true)
      if (!ctx.hook<City | null>('cityInfo')?.defense) throw new Error('the walls could not be manned')
    },
  },
  {
    id: 'boss',
    name: 'Boss Wave',
    go: async (ctx) => {
      home(ctx)
      await ctx.hook<Promise<void>>('startMode', toElement(faction()), { mode: 'stand', map: 'ruined-plain' })
      ctx.hook('skipIntro')
      ctx.hook('standWave', BOSS_WAVE)
    },
  },
  {
    id: 'wardrobe',
    name: 'Wardrobe',
    go: (ctx) => {
      home(ctx)
      ctx.hook('openDesigner')
    },
  },
  {
    id: 'duel',
    name: '1v1 Duel',
    go: async (ctx) => {
      home(ctx)
      await ctx.hook<Promise<void>>('startMode', toElement(faction()), { mode: 'duel', map: 'ruined-plain' })
    },
  },
]

let bar: { root: HTMLElement; badge: HTMLElement; buttons: HTMLButtonElement[]; draws: ReturnType<typeof countDraws> } | null = null
let going = false
let frames = 0
let since = 0

const plugin: FeaturePlugin = {
  id: 'qa-bar',
  label: 'QA bar',

  mount(ctx) {
    if (new URLSearchParams(location.search).get('qa') !== '1') return
    const style = document.createElement('style')
    style.textContent = CSS
    const root = document.createElement('div')
    root.className = 'ebqa'
    root.setAttribute('role', 'toolbar')
    root.setAttribute('aria-label', 'QA')
    const button = (cls: string, text: string, press: () => void): HTMLButtonElement => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = cls
      b.textContent = text
      b.addEventListener('click', () => {
        // (Space and Enter belong to the game again, not to the button)
        b.blur()
        press()
      })
      root.append(b)
      return b
    }
    const fold = (small: boolean): void => {
      root.classList.toggle('small', small)
      badge.setAttribute('aria-expanded', String(!small))
    }
    const badge = button('ebqa-badge', 'QA', () => fold(!root.classList.contains('small')))
    const buttons = PLACES.map((p) => {
      const b = button('ebqa-go', p.name, () => void go(p))
      b.dataset.qa = p.id
      return b
    })
    const go = async (p: (typeof PLACES)[number]): Promise<void> => {
      if (going) return
      going = true
      root.classList.remove('bad')
      root.title = ''
      fold(true)
      try {
        await p.go(ctx)
      } catch (e) {
        console.error(`QA bar: ${p.name}`, e)
        root.classList.add('bad')
        root.title = `${p.name}: ${e instanceof Error ? e.message : String(e)}`
        fold(false)
      }
      going = false
    }
    fold(false)
    // a tap on the bar is not also a look, a walk or a punch
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchend', 'touchmove', 'mousedown', 'mouseup', 'click']) root.addEventListener(ev, (e) => e.stopPropagation())
    document.head.append(style)
    document.body.append(root)
    const draws = countDraws()
    since = performance.now()
    frames = 0
    bar = { root, badge, buttons, draws }
    return () => {
      draws.stop()
      root.remove()
      style.remove()
      bar = null
    }
  },

  update(ctx) {
    if (!bar) return
    frames++
    const now = performance.now()
    const took = (now - since) / 1000
    if (took < READ) return
    bar.badge.textContent = `${Math.round(frames / took)} FPS\n${Math.round(bar.draws.take() / frames)} draws`
    since = now
    frames = 0
    const load = ctx.hook<{ up: boolean; launching: boolean }>('loadInfo')
    for (const b of bar.buttons) b.disabled = going || load.up || load.launching
  },
}

export default plugin
