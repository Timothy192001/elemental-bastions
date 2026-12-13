// Frame strip (look-and-move plan rule 10): a few frames in a row while the captain runs, the camera following as in
// play, cropped round the captain. Used to check for shimmering shadows (Step 7), flicker (Step 15) and movement steps.
// usage: node strip.cjs <label> [quality] [map]
// env: PORT (default 47321), FRAMES (pictures, default 6), STEP (game frames between pictures, default 1),
//      PLAYER=x,z,yaw (where to run from; default the Four Bastions' open field), VIEW desktop | phone,
//      CROP=w,h (default 560,340, round the screen centre a little low), SIDE (strafe: hold right instead of forward)
// Out: shots/look/<label>/strip-<map>-<quality>-<n>.jpg and ../../docs/look/<label>/strip-<map>-<quality>-<view>.jpg
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { sheet } = require('./look-sheet.cjs')

const label = process.argv[2]
if (!label) {
  console.log('usage: node strip.cjs <label> [quality] [map]')
  process.exit(1)
}
const quality = process.argv[3] || 'medium'
const map = process.argv[4] || 'bastions'
const MODE = { bastions: 'siege', 'ruined-plain': 'stand', 'hollow-citadel': 'assault' }[map] || 'siege'
const PORT = process.env.PORT || 47321
const FRAMES = +(process.env.FRAMES || 6)
const STEP = +(process.env.STEP || 1)
const VIEW = process.env.VIEW || 'desktop'
const [cw, ch] = (process.env.CROP || '560,340').split(',').map(Number)
const player = (process.env.PLAYER || '-60,-20,0.6').split(',').map(Number)
const outDir = path.join(__dirname, 'shots', 'look', label)
const sheetDir = path.join(__dirname, '..', '..', 'docs', 'look', label)
fs.mkdirSync(outDir, { recursive: true })
fs.mkdirSync(sheetDir, { recursive: true })

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const vp = VIEW === 'phone' ? { viewport: { width: 844, height: 390 }, hasTouch: true } : { viewport: { width: 1280, height: 720 } }
  const ctx = await browser.newContext(vp)
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript(([Q, M, MODE]) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: Q }))
      localStorage.setItem('eb_match', JSON.stringify({ map: M, mode: MODE }))
    } catch {}
  }, [quality, map, MODE])
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), process.env.ELEMENT || 'earth', { timeout: 120000, polling: 200 })
  await p.click('.ebq-start', { timeout: 120000 })
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 600000, polling: 200 })
  const B = (f, a) => p.evaluate(f, a)
  await B(() => window.__bastions.skipIntro())
  await p.clock.install()
  const frames = async (n) => { for (let i = 0; i < n; i++) await p.clock.runFor(1000 / 30) }
  await p.addStyleTag({ content: '#hud, #touch, button, .ebm-radar, #ebx-brief, #fps, .eb-fps { visibility: hidden !important }' })
  await B(() => window.__bastions.stillFoes && window.__bastions.stillFoes(3600))
  await B(([x, z, yaw]) => { window.__bastions.warp(x, z); window.__bastions.hold({ yaw }) }, player)
  await frames(10)
  const move = process.env.SIDE ? { right: 1 } : { forward: 1 }
  await B(([m, yaw]) => window.__bastions.hold({ ...m, yaw }), [move, player[2]])
  await frames(24)
  const vw = vp.viewport.width
  const vh = vp.viewport.height
  const clip = { x: Math.round((vw - cw) / 2), y: Math.round(vh * 0.56 - ch / 2), width: cw, height: ch }
  const made = []
  for (let i = 0; i < FRAMES; i++) {
    const file = path.join(outDir, `strip-${map}-${quality}-${VIEW}-${i}.jpg`)
    await p.screenshot({ path: file, type: 'jpeg', quality: 85, clip })
    made.push({ name: `frame ${i + 1}`, file })
    await frames(STEP)
  }
  await B(() => window.__bastions.hold({}))
  const out = path.join(sheetDir, `strip-${map}-${quality}-${VIEW}.jpg`)
  const kb = await sheet(browser, made, out, `${label} · ${map} · ${quality} · ${VIEW} · running, ${STEP} frame(s) apart`)
  console.log(`${FRAMES} frames`, `sheet ${path.relative(process.cwd(), out)} ${kb} KB`, 'errors', JSON.stringify(errors))
  await browser.close()
  process.exit(errors.length ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
