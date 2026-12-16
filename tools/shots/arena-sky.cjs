const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const run = await startMatch({ element: 'earth', map: 'steppe', mode: 'arena', quality: 'medium', port: 47400, duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  await B(() => window.__bastions.advanceSim(1))
  const info = await B(() => ({ tod: window.__bastions.lookInfo(), s: window.__bastions.snapshot().mode }))
  console.log(JSON.stringify(info).slice(0, 600))
  await B(() => { const H = window.__bastions; H.pinCamera([0, 2, -20], [0, 25, 100]); return H.frameCost(6) })
  await page.screenshot({ path: '/workspace/eb-duel/shots/m2_5/sky.png', timeout: 400000 })
  await run.close()
})()
