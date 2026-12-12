// usage: node big-ground.cjs <outdir> <label>  -- Fortress Siege 10.15: the ground in chunks with levels of detail.
// Pictures of Bastions and the Hollow Citadel from fixed cameras (compare a run on main's build, PORT=..., with
// this one: the small maps must look the same) and of a 1.6 km copy of the citadel (BIG=800): close, mid and far
// views, the ground's chunks per level, triangles and frame cost. QUALITY (default high).
const { chromium } = require('playwright')
const [out = '/tmp', label = 'x'] = process.argv.slice(2)
const BIG = +(process.env.BIG || 0)
const SPOTS = {
  bastions: {
    field: [[-40, 14, -60], [30, 2, 40]],
    hills: [[0, 60, -150], [0, 0, 60]],
  },
  citadel: {
    trench: [[-60, 6, -185], [-20, 0, -140]],
    air: [[0, 140, -260], [0, 0, 0]],
  },
  big: {
    camp: [[0, 3, -225], [0, 6, 100]],
    low: [[-90, 25, -200], [40, 0, 60]],
    air: [[0, 260, -700], [0, 0, 200]],
    edge: [[0, 40, -600], [0, 0, 760]],
  },
}
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript((q) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege', weather: 'clear' }))
    } catch {}
  }, process.env.QUALITY || 'high')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  const H = (name, ...a) => p.evaluate(([n, a]) => window.__bastions[n](...a), [name, a])
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  const shoot = async (set, name, [from, to]) => {
    await H('pinCamera', from, to)
    await frames(6)
    const g = await p.evaluate(() => window.__bastions.groundInfo?.() ?? null)
    if (g) console.log(`  ${set}-${name}: levels ${g.levels.join('/')} tris ${g.triangles} built ${g.built} waiting ${g.waiting}`)
    await p.screenshot({ path: `${out}/10.15-${label}-${set}-${name}.png` })
  }
  const run = async (set) => {
    await H('stillFoes', 9999)
    for (const [name, spot] of Object.entries(SPOTS[set])) await shoot(set, name, spot)
    await H('pinCamera', null)
  }
  if (!BIG) {
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click('#choices .choice[data-faction="fire"]', { timeout: 180000 })
    await p.click('.ebq-start', { timeout: 600000 })
    await H('skipIntro')
    await H('advanceSim', 0.5)
    await run('bastions')
    // the citadel on a fresh page, from the menu (a second start from inside a match is not what players do)
    await p.reload()
    await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
    await H('fortressPreview', 'fire')
    await H('skipIntro')
    await H('advanceSim', 0.5)
    await run('citadel')
  } else {
    const t0 = Date.now()
    console.log('map', await H('fortressPreview', 'fire', BIG), 'start ms', Date.now() - t0)
    await H('skipIntro')
    await H('advanceSim', 0.5)
    console.log('after prime', JSON.stringify(await H('groundInfo')))
    await run('big')
    // walk the camera up the valley: chunks refine on the way, a few a frame
    for (let z = -700; z <= 700; z += 140) {
      await H('pinCamera', [0, 4, z], [0, 2, z + 60])
      await frames(3)
    }
    const g = await H('groundInfo')
    console.log('after the walk', JSON.stringify(g))
    const cost = await p.evaluate(() => window.__bastions.frameCost?.(20, false))
    if (cost) console.log('frame cost', JSON.stringify(cost))
  }
  console.log(errors.length ? errors.slice(0, 10).join('\n') : '0 errors')
  await b.close()
})()
