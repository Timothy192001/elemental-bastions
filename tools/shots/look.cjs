// Look spots (look-and-move plan, Step 2): fixed-camera pictures of one map for before / after sheets.
// usage: node look.cjs <label> [quality] [map]      quality low | medium | high (default medium), map id (default bastions)
// env: VIEWS=desktop,phone (default both), ONLY=spot,spot (some spots), PORT (default 47321), TOD (time of day id),
//      WEATHER (clear | rain), ELEMENT (the player's bastion, default earth), MARK=element[,share] (element marks on the player), LOADWAIT (s to wait for play, 600), SPOTS (spot file name in spots/, e.g. phaseC)
// Needs the dev server (npm run dev). Run from this folder. Each picture: HUD hidden, the sim frozen (freezeSim) and the
// camera pinned (pinCamera), so a before and an after of the same spot match exactly. Spots live in
// spots/look-<map>.json: { name: { from, to, player?, run?, rel?, crowd? } }
//   from / to  [x, height above the ground, z]; with rel, x / z are offsets from the player
//   player     [x, z, yaw]: warp the player there first; run: hold forward for ~0.7 s first (a mid-run picture)
//   crowd      [x, z]: two armies of 24 stood facing each other round that point (army hook + placeBots)
// Pictures: shots/look/<label>/<map>-<quality>-<view>-<spot>.jpg (git ignores shots/). One contact sheet per view:
// ../../docs/look/<label>/<map>-<quality>-<view>.jpg (kept under 400 KB).
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { sheet } = require('./look-sheet.cjs')

const label = process.argv[2]
if (!label) {
  console.log('usage: node look.cjs <label> [quality] [map]')
  process.exit(1)
}
const quality = process.argv[3] || 'medium'
const map = process.argv[4] || 'bastions'
const MODE = { bastions: 'siege', 'ruined-plain': 'stand', 'hollow-citadel': 'assault', 'kagami-caldera': 'conquest' }[map] || 'siege'
const PORT = process.env.PORT || 47321
const VIEWS = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: { viewport: { width: 844, height: 390 }, hasTouch: true },
}
const views = (process.env.VIEWS || 'desktop,phone').split(',')
const spotFile = path.join(__dirname, 'spots', process.env.SPOTS ? `${process.env.SPOTS}.json` : `look-${map}.json`)
let spots = JSON.parse(fs.readFileSync(spotFile, 'utf8'))
if (process.env.ONLY) {
  const only = process.env.ONLY.split(',')
  spots = Object.fromEntries(Object.entries(spots).filter(([k]) => only.includes(k)))
}
const outDir = path.join(__dirname, 'shots', 'look', label)
const sheetDir = path.join(__dirname, '..', '..', 'docs', 'look', label)
fs.mkdirSync(outDir, { recursive: true })
fs.mkdirSync(sheetDir, { recursive: true })

async function shootView(browser, view) {
  const ctx = await browser.newContext(VIEWS[view])
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 200)) })
  await p.addInitScript(([Q, M, MODE]) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: Q }))
      localStorage.setItem('eb_match', JSON.stringify({ map: M, mode: MODE }))
    } catch {}
  }, [quality, map, MODE])
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), `${process.env.ELEMENT || 'earth'}`, { timeout: 120000, polling: 200 })
  await p.click('.ebq-start', { timeout: 120000 })
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: +(process.env.LOADWAIT || 600) * 1000, polling: 200 })
  const B = (f, a) => p.evaluate(f, a)
  const on = await B(() => window.__bastions.mapInfo().map)
  if (on !== map) throw new Error(`asked for map ${map} but the match is on ${on}`)
  await B(() => window.__bastions.skipIntro())
  await p.clock.install()
  const frames = async (n) => { for (let i = 0; i < n; i++) await p.clock.runFor(1000 / 30) }
  if (process.env.TOD) await B((t) => window.__bastions.timeOfDay(t), process.env.TOD)
  if (process.env.WEATHER) await B((w) => window.__bastions.weather(w), process.env.WEATHER)
  if (process.env.TONE) await B((t) => window.__bastions.toneCurve(t), process.env.TONE)
  await p.addStyleTag({ content: '#hud, #touch, button, .ebm-radar, #ebx-brief, #ebr-cards, #ebw-bar, #ebz-row, #fps, .eb-fps { visibility: hidden !important }' })
  // the bots stand still for the pictures (they would walk out of the spots between frames)
  await B(() => window.__bastions.stillFoes && window.__bastions.stillFoes(3600))
  await frames(10)
  const made = []
  for (const [name, s] of Object.entries(spots)) {
    await B(() => { window.__bastions.freezeSim(false); window.__bastions.pinCamera(null) })
    if (s.crowd) {
      const [cx, cz] = s.crowd
      await B(([cx, cz]) => {
        const h = window.__bastions
        h.army(25)
        const lines = []
        for (const el of ['earth', 'fire', 'air', 'water']) {
          const side = lines.length === 0 ? -1 : 1
          const spots = []
          for (let i = 0; i < 24; i++) spots.push([cx + ((i % 8) - 3.5) * 2.2, cz + side * (4 + Math.floor(i / 8) * 2.2), side < 0 ? 0 : Math.PI])
          if (h.placeBots(el, spots) > 0) lines.push(el)
          if (lines.length === 2) break
        }
        return lines
      }, [cx, cz])
      await frames(6)
    }
    let base = [0, 0]
    if (s.player) {
      await B(([x, z, yaw]) => { window.__bastions.warp(x, z); window.__bastions.hold({ yaw }) }, s.player)
      await frames(4)
      if (s.run) {
        await B((yaw) => window.__bastions.hold({ forward: 1, yaw }), s.player[2])
        await frames(21)
      }
      const pl = await B(() => window.__bastions.snapshot().player)
      base = [pl.x, pl.z]
    }
    await B(() => window.__bastions.freezeSim(true))
    // MARK=element[,share]: element marks on the player's armour (Step 22 close-ups)
    if (process.env.MARK) await B(([el, k]) => window.__bastions.markPlayer(el, k), [process.env.MARK.split(',')[0], +(process.env.MARK.split(',')[1] || 1)])
    const at = (v) => (s.rel ? [base[0] + v[0], v[1], base[1] + v[2]] : v)
    await B(([f, t]) => window.__bastions.pinCamera(f, t), [at(s.from), at(s.to)])
    await frames(3)
    const file = path.join(outDir, `${map}-${quality}-${view}-${name}.jpg`)
    await p.screenshot({ path: file, type: 'jpeg', quality: 82 })
    made.push({ name, file })
    if (s.run) await B(() => window.__bastions.hold({}))
  }
  await ctx.close()
  return { made, errors }
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  let failed = false
  for (const view of views) {
    const { made, errors } = await shootView(browser, view)
    const out = path.join(sheetDir, `${map}-${quality}-${view}.jpg`)
    const kb = await sheet(browser, made, out, `${label} · ${map} · ${quality} · ${view}`)
    console.log(view, `${made.length} spots`, `sheet ${path.relative(process.cwd(), out)} ${kb} KB`, 'errors', JSON.stringify(errors))
    if (errors.length) failed = true
  }
  await browser.close()
  process.exit(failed ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
