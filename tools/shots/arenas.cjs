// Every arena at fight height, for before / after pictures of the ground, light and scenery.
// usage: node arenas.cjs <label>   env: ROOT (dist, from the repo root), PORT, MAPS=id,id, QUALITY (high), PHONE=1 (844x390 touch), VIEWS=game,pool (all)
// For each map: the game's own camera behind the player, a low look along the ground, a look across at head height,
// straight down, and the way out over the field. Pictures: shots/arenas/<label>/<map>-<view>.jpg, one sheet per map.
const { startMatch } = require('./combat-common.cjs')
// load at a thumbnail size (software WebGL pays per pixel); the pictures get the full size
const SIZE = process.env.PHONE ? { width: 844, height: 390 } : { width: 1120, height: 630 }
process.env.VIEW = process.env.PHONE ? '211x98' : '160x90'
const { sheet } = require('./look-sheet.cjs')
const fs = require('fs')
const path = require('path')
const label = process.argv[2] || 'now'
const ARENAS = {
  'drowned-field': { mode: 'trial', element: 'fire', duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } },
  'tide-meadow': { mode: 'trial2', element: 'earth', duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } },
  'ruined-plain': { mode: 'duel', element: 'earth', duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } },
  bastions: { mode: 'siege', element: 'earth' },
  'kagami-caldera': { mode: 'conquest', element: 'water' },
  'hollow-citadel': { mode: 'assault', element: 'fire' },
}
const out = path.join(__dirname, 'shots', 'arenas', label)
fs.mkdirSync(out, { recursive: true })
;(async () => {
  for (const id of (process.env.MAPS || Object.keys(ARENAS).join(',')).split(',')) {
    const a = ARENAS[id]
    const t0 = Date.now()
    const run = await startMatch({ map: id, quality: process.env.QUALITY || 'high', port: 47437, ...a })
    const { B, page } = run
    const loaded = ((Date.now() - t0) / 1000) | 0
    await page.addStyleTag({ content: 'body > *:not(canvas):not(#app):not(#game) { visibility: hidden !important } #hud, #touch, button, .ebm-radar { visibility: hidden !important } canvas { visibility: visible !important }' })
    await B(() => { const H = window.__bastions; H.stillFoes && H.stillFoes(3600); H.advanceSim(1.5) })
    const p = await B(() => window.__bastions.snapshot().player)
    const yaw = p.yaw ?? 0
    const s = Math.sin(yaw), c = Math.cos(yaw)
    // [ahead, side, height] round the player
    const v = (f, l, h) => [p.x + s * f + c * l, h, p.z + c * f - s * l]
    const views = {
      game: null,
      low: [v(-5, 2, 0.9), v(6, -1, 0.7)],
      across: [v(2, -9, 2.2), v(2, 6, 1.4)],
      face: [v(5, 1.2, 1.7), v(0, 0, 1.25)],
      down: [v(-2, 0, 11), v(3, 0, 0)],
      out: [v(-14, 5, 7), v(30, -4, 3)],
      // the Trial maps' nearest pool (a flooded crater inside the ring)
      ...(id === 'drowned-field' || id === 'tide-meadow' ? { pool: [[-9.5, 1.9, 9.6], [-14.5, -0.3, 4.8]] } : {}),
    }
    const only = (process.env.VIEWS || Object.keys(views).join(',')).split(',')
    await page.setViewportSize(SIZE)
    const made = []
    for (const [name, cam] of Object.entries(views)) {
      if (!only.includes(name)) continue
      await B((cam) => { const H = window.__bastions; if (cam) H.pinCamera(cam[0], cam[1]); return H.frameCost(3, !cam) }, cam)
      const file = path.join(out, `${id}-${name}.jpg`)
      await page.screenshot({ path: file, type: 'jpeg', quality: 90, timeout: 180000 })
      made.push({ name, file })
    }
    const kb = await sheet(run.browser, made, path.join(out, `${id}.jpg`), `${label} · ${id}`)
    const cost = await B(() => { const H = window.__bastions; H.pinCamera(null); return H.frameCost(3) })
    console.log(id, `loaded ${loaded} s, all ${((Date.now() - t0) / 1000) | 0} s`, kb + ' KB', JSON.stringify(cost), 'errors', JSON.stringify(run.errors.slice(0, 5)))
    await run.close()
  }
})().catch((e) => { console.error(e); process.exit(1) })
