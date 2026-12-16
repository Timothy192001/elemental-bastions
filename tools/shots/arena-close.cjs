const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const run = await startMatch({ element: 'earth', map: 'steppe', mode: 'arena', quality: 'medium', port: Number(process.env.PORT || 47400), duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  await B(() => window.__bastions.duelSetup({ standoff: false }))
  await B(() => window.__bastions.advanceSim(2))
  const d = await B(() => window.__bastions.duelInfo())
  for (const [n, who, off] of [['earth', d.player, 1], ['water', d.foe, 1]]) {
    await B((a) => { const H = window.__bastions; H.pinCamera([a.x + 2.2, 1.7, a.z + 2.6], [a.x, 1.1, a.z]); return H.frameCost(8) }, { x: who.x, z: who.z })
    await page.screenshot({ path: (process.env.OUT || '/workspace/eb-duel/shots/m2_5') + '/close-' + n + '.png', timeout: 400000 })
  }
  await run.close()
})()
