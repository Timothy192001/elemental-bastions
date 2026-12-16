// Arena Duel pictures (m1: map and look). Built game in dist/. env: OUT (shots dir), PHONE=1, VIEW=WxH, PORT, QUALITY, LABEL
const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const out = process.env.OUT || '/workspace/eb-duel/shots/m1'
  const label = process.env.LABEL || 'desktop'
  const run = await startMatch({ element: 'earth', map: 'steppe', mode: 'arena', quality: process.env.QUALITY || 'high', port: 47400, duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  await B(() => window.__bastions.duelSetup({ standoff: false }))
  await B(() => window.__bastions.advanceSim(3))
  const d = await B(() => window.__bastions.duelInfo())
  console.log(JSON.stringify({ d, mode: await B(() => window.__bastions.snapshot().mode) }))
  // the game's own camera
  for (let i = 0; i < 3; i++) { await B(() => window.__bastions.frameCost(20)); await page.waitForTimeout(200) }
  await page.screenshot({ path: `${out}/${label}-gameplay.png`, timeout: 400000 })
  if (!process.env.PHONE) {
    const mx = (d.player.x + d.foe.x) / 2, mz = (d.player.z + d.foe.z) / 2
    for (const [name, from, to] of [['wide', [mx, 70, mz - 110], [mx, 0, mz + 30]], ['low', [mx - 30, 6, mz - 30], [mx, 3, mz + 20]]]) {
      await B((a) => { const H = window.__bastions; H.pinCamera(a.from, a.to); return H.frameCost(8) }, { from, to })
      await page.screenshot({ path: `${out}/${label}-${name}.png`, timeout: 400000 })
    }
  }
  console.log(JSON.stringify({ errors: run.errors.slice(0, 8) }))
  await run.close()
})()
