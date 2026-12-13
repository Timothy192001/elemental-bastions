// usage: node siege-break.cjs [outDir] -- Fortress Siege 10.9 by force, by the test hook: the curtain wall blocks
// (the player walks into the shut gate and stops), the war band routes to the gate and weak sections and breaks
// one, the way opens; then each part's look stage by stage (siegeBreak). Prints assaultInfo().breaches as it goes;
// pictures when SHOTS=1. QUALITY (default low), PORT (default 47322), SECONDS (default 150) of war band time.
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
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
    } catch {}
  }, process.env.QUALITY || 'low')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  const H = (fn, ...a) => p.evaluate(([f, a]) => window.__bastions[f](...a), [fn, a])
  const breaches = async (label) => {
    const i = await H('assaultInfo')
    const band = i.band.map((s) => `${s.alive}@${s.x},${s.z}`).join(' ')
    console.log(`${label}: t ${i.time}s line ${i.line} | ${i.breaches.map((q) => `${q.id} ${q.hp}/${q.max} s${q.stage}${q.alive ? '' : ' OPEN'}`).join(', ')} | open [${i.open}] fields ${i.fields} | band ${band}`)
    return i
  }
  const shot = async (name) => {
    if (!process.env.SHOTS) return
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await p.screenshot({ path: `${out}/10.9-${name}.jpg`, quality: 85 })
  }
  console.log('map', await H('fortressPreview', 'fire'))
  await H('skipIntro')
  await H('advanceSim', 1)
  const i0 = await breaches('start')
  const gate = i0.breaches.find((q) => q.id === 'gate')
  // the gate's line: jump there
  const yard = i0.zones.find((z) => z.id === 'gate-yard')
  await H('assaultLineTo', yard.line)
  // the player walks north into the shut gate: stopped at the wall
  await H('warp', gate.x, gate.z - 14)
  await H('advanceSim', 0.5)
  await H('hold', { forward: 1, yaw: 0 })
  await H('advanceSim', 4)
  const at1 = (await H('snapshot')).player
  console.log('walking into the shut gate: z', at1.z.toFixed(1), '(wall line at', gate.z + ')')
  await H('hold', {})
  // the war band, left to it (the player stands back by the redoubt); NEAR=1 starts it before the outer works
  await H('warp', gate.x + 30, gate.z - 70)
  if (process.env.NEAR) console.log('band moved', await H('warpBand', gate.x, gate.z - 230))
  const secs = Number(process.env.SECONDS || 150)
  let iN = i0
  for (let t = 0; t < secs; t += 15) {
    await H('advanceSim', 15)
    iN = await breaches(`+${t + 15}s`)
    if (iN.open.length) break
  }
  const brokeByBand = iN.open.length > 0
  // the look, stage by stage, from in front of the gate
  if (process.env.SHOTS) {
    await H('pinCamera', [gate.x + 14, 9, gate.z - 30], [gate.x, 6, gate.z])
    for (const share of [0, 0.4, 0.7]) {
      const g = (await H('assaultInfo')).breaches.find((q) => q.id === 'gate')
      if (g.alive) await H('siegeBreak', 'gate', Math.max(0, share - (1 - g.hp / g.max)))
      await H('advanceSim', 0.2)
      await shot(`gate-${Math.round(share * 100)}`)
    }
  }
  // break the gate (if the band has not) and walk through
  if ((await H('assaultInfo')).breaches.find((q) => q.id === 'gate').alive) await H('siegeBreak', 'gate', 1)
  await H('advanceSim', 0.5)
  await shot('gate-broken')
  await H('pinCamera', null)
  await H('warp', gate.x, gate.z - 14)
  await H('advanceSim', 0.5)
  await H('hold', { forward: 1, yaw: 0 })
  await H('advanceSim', 5)
  const at2 = (await H('snapshot')).player
  await H('hold', {})
  console.log('walking through the broken gate: z', at2.z.toFixed(1))
  const iE = await breaches('after')
  const ok = at1.z < gate.z - 1 && at2.z > gate.z + 2 && iE.open.includes('gate')
  console.log('band broke in by itself:', brokeByBand)
  console.log(ok ? 'ALL OK' : 'CHECK FAILED')
  console.log(errors.length ? errors.slice(0, 10).join('\n') : '0 errors')
  await b.close()
})()
