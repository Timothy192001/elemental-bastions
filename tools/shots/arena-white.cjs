// Why did the earth fighter look white? Close-ups with no aura, then right after a Water + ice hit (Chilled / frost).
const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const out = process.env.OUT || '/workspace/eb-duel/shots/m3_5'
  const run = await startMatch({ element: 'earth', map: 'steppe', mode: 'arena', quality: 'medium', port: Number(process.env.PORT || 47400), duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  await B(() => window.__bastions.duelSetup({ standoff: false }))
  await B(() => window.__bastions.advanceSim(2))
  const shot = async (name) => {
    const d = await B(() => window.__bastions.duelInfo())
    await B((a) => { const H = window.__bastions; H.pinCamera([a.x + 2.2, 1.7, a.z + 2.6], [a.x, 1.1, a.z]); return H.frameCost(8) }, { x: d.player.x, z: d.player.z })
    await page.screenshot({ path: `${out}/${name}.png`, timeout: 400000 })
  }
  await shot('close-earth-idle')
  const before = await B(() => JSON.stringify(window.__bastions.combatInfo().player))
  console.log('before', before.slice(0, 300))
  await B(() => { try { window.__bastions.labStrike(1, 'water', true, 5) } catch (e) { return String(e) } })
  await B(() => window.__bastions.advanceSim(0.1))
  console.log('after', (await B(() => JSON.stringify(window.__bastions.combatInfo().player))).slice(0, 300))
  await shot('close-earth-frozen')
  await run.close()
})()
