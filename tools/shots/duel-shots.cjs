// Combat depth Step 38: pictures of Duel mode (the opening standoff, a round in play, the round's end), the Dojo
// read-out and How to play's Fighting chapter. Built game in dist/. Writes <OUT>-N-<name>.jpg.
// env: PORT (47439), PHONE=1 (844x390 touch phone), OUT (prefix, default /tmp/g-duel), ELEMENT (earth), FOE (fire)
const { startMatch } = require('./combat-common.cjs')
const OUT = process.env.OUT || '/tmp/g-duel'
const ELEMENT = process.env.ELEMENT || 'earth'
const FOE = process.env.FOE || 'fire'
;(async () => {
  const shots = []
  const snap = async (page, B, name) => {
    await B(() => { window.__bastions.frameCost(1, false) })
    const path = `${OUT}-${shots.length + 1}-${name}.jpg`
    await page.screenshot({ path, type: 'jpeg', quality: 80 })
    shots.push(path)
  }
  // 1. Duel, Best of 3 with the opening standoff
  let run = await startMatch({ element: ELEMENT, port: Number(process.env.PORT) || 47439, map: 'ruined-plain', mode: 'duel', duel: { foe: FOE, rounds: 3, standoff: true, dojo: null } })
  let { B, page } = run
  await B(() => { window.__bastions.hold({}); window.__bastions.advanceSim(0.6) })
  await snap(page, B, 'round-start')
  await B(() => { window.__bastions.hold({ attack: true }); window.__bastions.advanceSim(1.2) })
  await snap(page, B, 'standoff')
  const d = await B(() => { const h = window.__bastions; h.advanceSim(4); h.hold({}); return h.duelInfo() })
  for (let s = 0; s < 6; s++) {
    await B(() => {
      const h = window.__bastions
      const i = h.duelInfo()
      if (!i.player || !i.foe) return
      const yaw = Math.atan2(i.foe.x - i.player.x, i.foe.z - i.player.z)
      const dist = Math.hypot(i.foe.x - i.player.x, i.foe.z - i.player.z)
      h.hold({ yaw, forward: dist > 2.2 ? 1 : 0, attack: true })
      h.advanceSim(1)
    })
  }
  await snap(page, B, 'fight')
  const info = await B(() => window.__bastions.duelInfo())
  console.log('duel', JSON.stringify({ before: d.phase, after: { phase: info.phase, round: info.round, wins: info.wins, status: info.status } }))
  const errors = [...run.errors]
  await run.close()
  // 2. the Dojo: the dummy attacks every 2 s; the player blocks a little early, then parries
  run = await startMatch({ element: ELEMENT, port: Number(process.env.PORT) || 47439, map: 'ruined-plain', mode: 'duel', duel: { foe: FOE, rounds: 1, standoff: false, dojo: 'attack2s' } })
  ;({ B, page } = run)
  await B(() => {
    const h = window.__bastions
    h.hold({})
    h.advanceSim(0.5)
    for (let k = 0; k < 4; k++) h.press('block', 0.6 + k * 2 + 0.25 + k * 0.05, 0.4)
    h.advanceSim(8.5)
  })
  await snap(page, B, 'dojo')
  // 3. How to play, Fighting chapter
  await page.evaluate(() => { document.getElementById('ebt-help')?.click() })
  await page.waitForSelector('.ebt-chapter', { timeout: 10000 })
  await page.click('.ebt-chapter')
  await page.screenshot({ path: `${OUT}-${shots.length + 1}-fighting.jpg`, type: 'jpeg', quality: 80 })
  shots.push(`${OUT}-${shots.length + 1}-fighting.jpg`)
  const fit = await page.evaluate(() => { const c = document.querySelector('.ebt-card'); const r = c.getBoundingClientRect(); return { h: Math.round(r.height), scroll: c.scrollHeight, vh: innerHeight } })
  console.log('card', JSON.stringify(fit))
  errors.push(...run.errors)
  await run.close()
  console.log('shots', JSON.stringify(shots))
  console.log(JSON.stringify({ errors }))
})()
