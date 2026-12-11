// usage: node map-previews.cjs [outDir] -- look plan Step 84: bakes the setup's Map row pictures.
// For each map: start a match on it, still the foes, hide the HUD, pin the camera at the map's spot and save a
// 640x360 PNG to outDir (default /tmp/map-previews). Then shrink each to public/maps/<id>.jpg (320x180, under 60 KB),
// e.g. with PIL: Image.open(p).resize((320, 180), Image.LANCZOS).save(out, quality=78, optimize=True).
// env PORT (a built game served there), QUALITY (default high), ONLY (one map id).
const { chromium } = require('playwright')
const fs = require('fs')

// camera [from, to] per map (heights are above the ground), mode to start it in
const MAPS = {
  bastions: { mode: 'siege', cam: [[-30, 70, -150], [10, 0, 10]] },
  'ruined-plain': { mode: 'stand', cam: [[70, 45, -95], [0, 0, 5]] },
  'hollow-citadel': { mode: 'assault', cam: [[-160, 140, -60], [0, 0, 120]] },
  'kagami-caldera': { mode: 'conquest', cam: [[-95, 60, -120], [0, 0, 10]] },
  'mars-hill': { mode: 'chaos', cam: [[95, 30, 60], [-10, 4, -60]] },
}

;(async () => {
  const out = process.argv[2] || '/tmp/map-previews'
  fs.mkdirSync(out, { recursive: true })
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const [id, m] of Object.entries(MAPS)) {
    if (process.env.ONLY && process.env.ONLY !== id) continue
    const p = await b.newPage({ viewport: { width: 640, height: 360 } })
    const errs = []
    p.on('pageerror', (e) => errs.push('pageerror ' + e.message))
    await p.addInitScript((a) => {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_controls_hide', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: a.q, damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: a.id, mode: a.mode }))
    }, { id, mode: m.mode, q: process.env.QUALITY || 'high' })
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
    // the menu picks the mode first, then the bastion (Tim, 11 Dec)
    await p.waitForFunction(() => !document.getElementById('menu').hidden, null, { timeout: 180000 })
    await p.evaluate((mode) => document.querySelector(`#modes .choice[data-mode="${mode}"]`)?.click(), m.mode)
    await p.evaluate(() => document.querySelector('#choices .choice[data-faction="earth"]').click())
    await p.waitForFunction(() => window.__bastions.warmed(), null, { timeout: 600000, polling: 1000 })
    await p.evaluate(() => document.querySelector('.ebq-start').click())
    await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 900000, polling: 250 })
    await p.evaluate(() => window.__bastions.skipIntro())
    await p.clock.install()
    await p.addStyleTag({ content: '#hud, #touch, button, .ebm-radar, #ebx-brief, #fps, .eb-fps, .ebc-feed, #ebf-call { visibility: hidden !important }' })
    const [from, to] = m.cam
    await p.evaluate(([from, to]) => { const h = window.__bastions; h.warp(from[0], from[2]); h.stillFoes(60, true); h.pinCamera(from, to) }, [from, to])
    for (let k = 0; k < 40; k++) await p.clock.runFor(33)
    await p.screenshot({ path: `${out}/${id}.png` })
    console.log(id, 'errors', JSON.stringify(errs))
    await p.close()
  }
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
