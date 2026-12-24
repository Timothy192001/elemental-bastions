// The Arena doors and the Front War Gate with a host behind them that starts matches (in the game nothing does yet):
// every mode's match and its pay, walking out, Attack, and Defend in both stances.
const { check, say, env } = require('./common.cjs')

check(async ({ page, shot, click, fits }) => {
  await page.goto(`${env.VITE_URL}/tools/shots/elemental-bases/lab/`)
  await page.waitForFunction(() => window.qaLab)
  await page.evaluate(() => window.qaLab.base('flame', false))
  const open = (place) => page.evaluate((p) => window.qaLab.hub.open(p), place)
  const building = () => page.evaluate(() => window.qaLab.hub.building)
  const last = (n = 1) => page.evaluate((n) => window.qaLab.events.slice(-n), n)
  const finish = (o) => page.evaluate((o) => window.qaLab.hub.finishArena(o), o)

  // fighters beside you, foes, and what each door pays for a win on Easy .. Master
  const doors = [['1v1', 0, 1, 10, 0], ['2v2', 1, 2, 24, 1], ['3v3', 2, 3, 48, 2], ['training', 0, 1, 0, 3]]
  for (const [i, [mode, allies, foes, win, level]] of doors.entries()) {
    say(await open('arena'), `arena ${mode}: the doors open`)
    if (i === 0) await fits('arena', '.ebag-root')
    await click(`.ebag-door:nth-child(${i + 1})`)
    await click(`.ebag-level:nth-child(${level + 1})`)
    await shot(`arena-${mode}`)
    await click('.ebag-enter')
    const [e] = await last()
    const c = e?.data
    say(e?.what === 'launch' && c.mode === mode && c.faction === 'flame' && c.allies === allies && c.foes === foes && c.reward.win === win, `arena ${mode}: starts the right match`, c)
    const outcome = ['win', 'draw', 'loss', 'win'][i]
    await finish(outcome)
    const [r] = await last()
    say(r.what === 'return' && r.data.outcome === outcome && r.data.points === c.reward[outcome], `arena ${mode}: back with ${r.data?.points} Skill Points for a ${outcome}`)
    await finish('win')
    say((await page.evaluate(() => window.qaLab.events.filter((e) => e.what === 'return').length)) === i + 1, `arena ${mode}: pays once`)
  }
  await open('arena')
  await click('.ebag-enter')
  await finish('left')
  say((await last())[0].data?.points === 0, 'arena: walking out pays nothing')

  await open('war-gate')
  await fits('war gate', '.ebwg-root')
  await shot('war-gate')
  const ready = await page.evaluate(() => !document.querySelector('.ebwg-attack .ebwg-go').disabled)
  say(!ready, 'war gate: no attack without soldiers')
  await page.keyboard.press('Escape')
  await open('army')
  await click('.ebtr-train')
  await page.keyboard.press('Escape')
  // (a soldier's training time passes)
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 3600e3 })
  await open('war-gate')
  await shot('war-gate-ready')
  await click('.ebwg-attack .ebwg-go')
  say((await last())[0].what === 'attack' && (await building()) === null, 'war gate: Attack goes out once a soldier is trained')
  const names = await page.evaluate(() => [...document.querySelectorAll('.ebwg-stance')].map((b) => b.textContent))
  for (const [i, name] of names.entries()) {
    await open('war-gate')
    await click(`.ebwg-stance:nth-child(${i + 1})`)
    await shot(`war-gate-stance-${i + 1}`)
    await click('.ebwg-defend .ebwg-go')
    const [e] = await last()
    say(e.what === 'defend' && ['sally', 'lockdown'].includes(e.data), `war gate: Defend with ${name}`, e)
  }
  const stances = await page.evaluate(() => new Set(window.qaLab.events.filter((e) => e.what === 'defend').map((e) => e.data)).size)
  say(names.length === 2 && stances === 2, 'war gate: two different stances')
})
