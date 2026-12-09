import './style.css'
import { Game } from './game/game.ts'

const canvas = document.querySelector<HTMLCanvasElement>('#view')
const boot = document.querySelector<HTMLElement>('#boot')

if (!canvas || !boot) {
  throw new Error('The page is missing its canvas.')
}

try {
  const game = new Game(canvas)
  game.init()
  boot.hidden = true
} catch (err) {
  boot.hidden = false
  boot.textContent = err instanceof Error ? err.message : 'The field could not be raised.'
}

// Production only. The scope is the site base (`./` at a host root, `/elemental-bastions/`
// on GitHub Pages) so the worker controls this game and not the rest of a github.io host.
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !import.meta.env.DEV) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {})
  })
}
