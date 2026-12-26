import './style.css'
import { initArtwork } from './art/menu-art.ts'
import { Game } from './game/game.ts'
import { bootStage, bootTip, liftLoad } from './game/loading-screen.ts'
import { liveUpdate, watchBuild } from './live-update.ts'

const canvas = document.querySelector<HTMLCanvasElement>('#view')
const boot = document.querySelector<HTMLElement>('#boot')

if (!canvas || !boot) {
  throw new Error('The page is missing its canvas.')
}

// A new build behind an open page, or a part of the old one that is gone: loaded anew once, never in a fight.
watchBuild(liveUpdate)

// Online 1v1 (src/net): a menu button and invitation links, in a file of its own that never holds the game up.
const toDuel = import('./net/entry.ts').then((m) => m.mountOnline()).catch(() => false)

// The loading screen (load-plan.ts) is already up from index.html. The field is built on the next frame, so the
// screen's lines and tip are painted first; the screen lifts once the game has warmed up (or after a cap).
initArtwork()
bootStage('script')
bootTip()
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    try {
      bootStage('field')
      const game = new Game(canvas)
      game.init()
      void game.bootLoad().then(async () => {
        // (a link to an online duel that is slow to come does not hold the menu back)
        await Promise.race([toDuel, new Promise((r) => setTimeout(r, 2000))])
        await liftLoad()
        game.lifted()
      })
    } catch (err) {
      const name = boot.querySelector('.ebl-name')
      const step = boot.querySelector('.ebl-step')
      if (name) name.textContent = 'The field could not be raised.'
      if (step) step.textContent = err instanceof Error ? err.message : ''
    }
  }),
)

// Production only. The scope is the site base (`./` at a host root, `/elemental-bastions/`
// on GitHub Pages) so the worker controls this game and not the rest of a github.io host.
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !import.meta.env.DEV) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {})
  })
}
