// usage: node horde-siege.cjs [outDir] -- Fortress Siege 10.7: the horde as the garrison on the Long Road. Walks
// you up to the border tower, lets the fight run, and prints the horde (alive, kills, arrows, drawn) and the war
// band every few seconds, with pictures and a frame's cost. QUALITY (default high), PORT (default 47322),
// W / H (default 1280 x 720), FIGHT=1 lets you swing (held attack) while the horde comes on.
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: Number(process.env.W || 1280), height: Number(process.env.H || 720) } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript((q) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
    } catch {}
  }, process.env.QUALITY || 'high')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  const H = (name, ...a) => p.evaluate(([n, a]) => window.__bastions[n](...a), [name, a])
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  const info = async (label) => {
    const i = await H('assaultInfo')
    const posts = i.garrison.filter((g) => g.alive || g.horde).map((g) => `${g.id}:${g.horde}+${g.alive}`).join(' ')
    const band = i.band.reduce((n, s) => n + s.alive, 0)
    console.log(`${label}: line ${i.line} tickets ${i.tickets} band ${band} lost ${i.bandLost} | horde ${JSON.stringify(i.horde)} | ${posts}`)
    return i
  }
  const shot = async (name, from, to) => {
    if (from) await H('pinCamera', from, to)
    await frames(6)
    await p.screenshot({ path: `${out}/10.7-${name}.png` })
  }
  // a player starts after the menu warm-up has baked the crowd soldiers (the horde wears earth and water)
  await p.waitForFunction(() => window.__bastions.warmed(), null, { timeout: 900000, polling: 1000 })
  console.log('map', await H('fortressPreview', 'fire'))
  await H('skipIntro')
  await H('advanceSim', 0.5)
  await info('start')
  await shot('ranks', [20, 9, -712], [40, 1, -676])
  // you stand short of the tower; the band marches up
  await H('warp', 40, -706)
  if (process.env.FIGHT) await H('hold', { attack: true, forward: true })
  for (let t = 0; t < 4; t++) {
    await H('advanceSim', 4)
    await info(`${(t + 1) * 4} s`)
  }
  await shot('melee', [28, 7, -716], [42, 1, -690])
  await H('pinCamera', null)
  await frames(4)
  await shot('player-view')
  const cost = await p.evaluate(() => window.__bastions.frameCost?.(20, false))
  console.log('frame cost', JSON.stringify(cost))
  await H('clearFoes')
  await frames(4)
  console.log('frame cost, horde cleared', JSON.stringify(await p.evaluate(() => window.__bastions.frameCost?.(20, false))))
  console.log(errors.length ? errors.slice(0, 10).join('\n') : '0 errors')
  await b.close()
})()
