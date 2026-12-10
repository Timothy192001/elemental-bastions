// usage: node assault.cjs [outDir] -- MASTER_PLAN 10.6 Fortress Siege by the test hook: the war band and the
// garrison at the start, taking the west watch fort by standing in it, a forward spawn, tickets for deaths, a jump
// to the last line and breaking the Throne, the end screen. Prints assaultInfo() at each step; pictures when
// SHOTS=1 (the camp, the fort being taken, the HUD, the end screen). QUALITY (default low), PORT (default 47322).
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
  const info = async (label) => {
    const i = await H('assaultInfo')
    const z = i.zones.filter((q) => q.progress > 0 || q.taken).map((q) => `${q.id}:${q.taken ? 'taken' : q.progress}`).join(' ')
    console.log(`${label}: line ${i.line} (${i.lines} taken) tickets ${i.tickets} t ${i.time}s ${i.phase} spawn ${i.spawn} | ${i.objective}`)
    console.log(`  band ${i.band.map((s) => `${s.name}[${s.element}/${s.cls}/${s.order}] ${s.alive}/${s.share} @${s.x},${s.z}`).join('; ')} lost ${i.bandLost}`)
    console.log(`  garrison ${i.garrison.map((g) => `${g.id}:${g.alive}`).join(' ')} | throne ${JSON.stringify(i.throne)}`)
    if (z) console.log(`  zones ${z}`)
    return i
  }
  const shot = async (name) => {
    if (!process.env.SHOTS) return
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await p.screenshot({ path: `${out}/${process.env.TAG || '10.6'}-${name}.png` })
  }
  console.log('map', await H('fortressPreview', 'fire'))
  await H('skipIntro')
  await H('advanceSim', 1)
  await info('start')
  await shot('camp')
  // the band marches; 20 s on
  await H('advanceSim', 20)
  const i1 = await info('after 20 s')
  if (i1.lastLine) console.log('lines', i1.lastLine)
  // the player stands in each zone of the first line in turn, the garrison cleared there (the Long Road: the
  // border tower; the citadel alone: the two watch forts)
  const first = i1.zones.filter((z) => z.line === i1.line && z.id !== 'throne')
  const before0 = i1.tickets
  let i2 = i1
  let i3 = i1
  for (const [k, z] of first.entries()) {
    await H('warp', z.x, z.z)
    await H('advanceSim', 0.2)
    await H('clearFoes')
    await H('advanceSim', 6)
    await info(`6 s in ${z.id}`)
    if (k === 0) await shot('taking')
    await H('advanceSim', 10)
    i2 = await info(`16 s in ${z.id}`)
    if (k === 0) {
      // a death costs a ticket and brings you back at the forward spawn
      await H('hurtPlayer', 99999, 0)
      await H('advanceSim', 8)
      i3 = await info('after the player fell')
      console.log('ticket for the death:', i2.tickets - i3.tickets, 'snapshot', JSON.stringify((await H('snapshot')).player))
    }
  }
  const i4 = await info('first line done')
  const takenFirst = first.every((z) => i4.zones.find((q) => q.id === z.id).taken)
  console.log('first line', first.map((z) => z.id).join(', '), 'taken', takenFirst, 'tickets', before0, '->', i4.tickets)
  // the second line's zones, to look at the next base
  for (const z of i4.zones.filter((q) => q.line === i4.line)) console.log(`  next: ${z.id} @${z.x},${z.z}`)
  // jump to the last line, break the Throne
  await H('assaultLineTo', i4.lastLine ?? 5)
  await H('advanceSim', 0.5)
  await info('last line')
  const t = (await H('assaultInfo')).throne
  await H('warp', t.x, t.z - 4)
  await shot('hud')
  const hits = await H('strikeCore', t.owner, 2000)
  console.log('hits on the Throne', hits)
  await H('advanceSim', 2)
  const end = await info('end')
  // the end screen comes up after the ending's 1.3 s, on rendered frames
  await p.evaluate(() => new Promise((res) => { const t0 = performance.now(); const f = () => { if (!document.getElementById('end').hidden || performance.now() - t0 > 120000) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }))
  const screen = await p.evaluate(() => ({ title: document.getElementById('endtitle')?.textContent, rows: [...document.querySelectorAll('#endstats .stat')].map((d) => d.textContent) }))
  console.log('end screen', JSON.stringify(screen))
  await shot('end')
  const ok = i1.band.length > 0 && takenFirst && i3.tickets < i2.tickets && i4.line === 2 && end.phase === 'won' && screen.rows.length > 0
  console.log(ok ? 'ALL OK' : 'CHECK FAILED')
  console.log(errors.length ? errors.slice(0, 10).join('\n') : '0 errors')
  await b.close()
})()
