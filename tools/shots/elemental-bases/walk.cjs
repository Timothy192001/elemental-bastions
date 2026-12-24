// Base walk: every faction's starter base walked with real keys (or a real thumb): along the streets to each building,
// its prompt, its screen, back out, and against the walls. The faction in FACTION (stone) is walked by its own fighter.
const { check, say, env, phone } = require('./common.cjs')
const ROOT = { army: '.ebtr-root', blacksmith: '.ebbs-root', arena: '.ebag-root', 'war-gate': '.ebwg-root' }
const L = (page, f, ...a) => page.evaluate(([f, a]) => window.qaLab[f](...a), [f, a])

check(async ({ page, cdp, shot, fits }) => {
  await page.goto(`${env.VITE_URL}/tools/shots/elemental-bases/lab/`)
  await page.waitForFunction(() => window.qaLab)
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const go = async () => {
    if (!phone) return page.keyboard.down('KeyW')
    await touch('touchStart', [{ x: 160, y: 300, id: 1 }])
    for (let y = 290; y >= 235; y -= 11) { await touch('touchMove', [{ x: 160, y, id: 1 }]); await page.waitForTimeout(16) }
  }
  // (a thumb rests before it lifts: one that jumps and lets go is a fling to Chrome, which then swallows the next tap)
  const halt = async () => {
    if (!phone) return page.keyboard.up('KeyW')
    for (let n = 0; n < 2; n++) { await page.waitForTimeout(60); await touch('touchMove', [{ x: 160, y: 234 + n, id: 1 }]) }
    await touch('touchEnd', [])
  }

  const own = env.FACTION || 'stone'
  for (const faction of ['stone', 'tide', 'flame', 'gale']) {
    const made = await L(page, 'base', faction, faction === own)
    if (faction === own) say(made.hero, `${faction}: the hero stands in the base`)
    await L(page, 'step', 0.5)
    await shot(`walk-${faction}-spawn`)
    const routes = await L(page, 'routes')
    say(routes.length === 4, `${faction}: four buildings to go to`, routes.map((r) => r.id).join(', '))
    for (const { id, points } of routes) {
      await go()
      const r = await L(page, 'follow', points)
      await halt()
      say(r.there && r.prompt === id && !r.through, `${faction}: walks to ${id}, never through a wall`, `${r.seconds.toFixed(1)} s, top ${r.top.toFixed(1)} m/s, prompt ${r.prompt}`)
      await L(page, 'step', 0.6)
      if (faction === own) await shot(`walk-${faction}-${id}`)
      if (phone) await page.tap('.ebwk-prompt')
      else await page.keyboard.press('KeyE')
      const inside = await L(page, 'step', 0.1)
      say(inside.building === id, `${faction}: the prompt opens ${id}`, String(inside.building))
      if (faction === own) { await fits(`${faction}: ${id}`, ROOT[id]); await shot(`walk-${faction}-${id}-open`) }
      await go()
      const held = await L(page, 'step', 0.5)
      await halt()
      say(held.speed < 0.05, `${faction}: stands still while ${id} is open`)
      await page.keyboard.press('Escape')
      await go()
      const back = await L(page, 'follow', [points[1], points[0]])
      await halt()
      say(back.building === null && back.there, `${faction}: walks back from ${id}`)
    }
    const w = await L(page, 'walls')
    await go()
    for (const [side, p] of Object.entries({ left: { x: w.minX - 9, z: -3 }, right: { x: w.maxX + 9, z: -3 }, gate: { x: 0, z: w.maxZ + 9 } })) {
      await L(page, 'follow', [{ x: 0, z: -3 }], 15)
      const r = await L(page, 'follow', [p], 16)
      say(!r.through && !r.there && r.x > w.minX - 0.1 && r.x < w.maxX + 0.1 && r.z < w.maxZ + 0.1, `${faction}: the wall holds (${side})`, `${r.x.toFixed(1)}, ${r.z.toFixed(1)}`)
    }
    await halt()
    if (faction === own && made.hero) {
      const e = await L(page, 'elbows')
      say(e.low >= 12 && e.high <= 150, `${faction}: elbows bend as elbows do while walking`, `${e.low}-${e.high} degrees`)
    }
  }
})
