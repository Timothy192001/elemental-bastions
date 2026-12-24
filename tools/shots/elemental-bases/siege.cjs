// Siege, attack and defend. What the game has today, in the built game: Fortress Siege (take the first line, lose a
// soldier, break the Throne) and Last Stand (waves against the Heartstone, held and lost). Then the base siege's own
// rules and command HUD once their folders are in this build. SIDE=attack | defend.
const { check, say, skip, openGame, env } = require('./common.cjs')
const attack = env.SIDE !== 'defend'

check(async ({ page, shot, small, full }) => {
  const H = (f, ...a) => page.evaluate(([f, a]) => window.__bastions[f](...a), [f, a])
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  /** A picture of the game at its real size. */
  const photo = async (name) => { await full(); await frames(); await shot(name); await small() }
  await small()
  await openGame(page)
  const start = async (mode, map) => {
    await page.evaluate(([mode, map]) => window.__bastions.startMode('earth', { mode, map, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false }), [mode, map])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await H('skipIntro')
    await H('freezeSim', true)
    await H('advanceSim', 4)
  }
  const ended = async (name, title) => {
    await H('freezeSim', false)
    await page.waitForFunction(() => !document.getElementById('end').hidden, null, { polling: 200 })
    await photo(name)
    const end = await page.evaluate(() => ({ title: document.getElementById('endtitle').textContent, rows: document.querySelectorAll('#endstats .stat').length }))
    say(end.rows > 0, title, end)
  }

  if (attack) {
    await start('assault', 'hollow-citadel')
    let i = await H('assaultInfo')
    say(i.band.length > 0 && i.line === 1 && i.tickets > 0, 'attack: the war band stands before the first line', { line: i.line, tickets: i.tickets, squads: i.band.length })
    await photo('siege-attack-start')
    for (const z of i.zones.filter((z) => z.line === i.line && z.id !== 'throne')) {
      await H('warp', z.x, z.z)
      for (let n = 0; n < 16; n++) { await H('setHealth', 1); await H('clearFoes'); await H('advanceSim', 1) }
    }
    await photo('siege-attack-line')
    const before = i.tickets
    i = await H('assaultInfo')
    say(i.line === 2, 'attack: standing in it takes the first line', { line: i.line, tickets: [before, i.tickets] })
    await H('hurtPlayer', 99999, 0)
    await H('advanceSim', 1)
    const after = await H('assaultInfo')
    say(after.tickets < i.tickets, 'attack: a death costs a ticket', [i.tickets, after.tickets])
    await H('advanceSim', 9)
    await H('assaultLineTo', i.lastLine ?? 5)
    await H('advanceSim', 0.5)
    const { throne } = await H('assaultInfo')
    await H('warp', throne.x, throne.z - 4)
    await photo('siege-attack-throne')
    await H('strikeCore', throne.owner, 4000)
    await H('advanceSim', 1)
    say((await H('assaultInfo')).phase === 'won', 'attack: breaking the Throne wins')
    await ended('siege-attack-end', 'attack: the end screen')
  } else {
    await start('stand', 'ruined-plain')
    await H('standWave', 1)
    await H('advanceSim', 8)
    let i = await H('standInfo')
    say(i.on && i.wave === 1 && i.foes > 0 && i.heroes > 0, 'defend: the first wave comes at the heroes', { wave: i.wave, foes: i.foes, heroes: i.heroes })
    await photo('siege-defend-wave')
    for (let n = 0; n < 60 && i.cleared < 1; n++) { await H('setHealth', 1); await H('clearFoes'); await H('advanceSim', 1); i = await H('standInfo') }
    say(i.cleared === 1 && i.heart > 0, 'defend: the wave is held, the Heartstone stands', { cleared: i.cleared, heart: i.heart })
    await H('standWave', 2)
    await H('advanceSim', 6)
    say((await H('standInfo')).wave === 2, 'defend: the next wave comes')
    await H('strikeCore', 'earth', 20000)
    await H('advanceSim', 1)
    i = await H('standInfo')
    say(i.heart <= 0, 'defend: the Heartstone can fall', { heart: i.heart })
    await ended('siege-defend-end', 'defend: losing it ends the match')
  }

  // ---- the base siege's own modules ----
  await full()
  await page.goto(`${env.VITE_URL}/tools/shots/elemental-bases/lab/`)
  await page.waitForFunction(() => window.qaLab)
  const has = (m) => page.evaluate((m) => window.qaLab.has(m), m)
  if (await has('siege/core')) {
    const r = await page.evaluate(async (attack) => {
      const S = await window.qaLab.load('siege/core')
      const play = (soldiers, hz) => {
        let s = S.createSiege(['left', 'middle', 'right'].map((lane) => ({ id: lane, lane, soldiers })))
        const phases = [s.phase]
        for (let t = 0; t < 900 * hz && s.phase !== 'results'; t++) {
          const step = S.stepSiege(s, 1 / hz)
          s = step.state
          for (const e of step.events) if (e.type === 'phase') phases.push(e.to)
        }
        return { phases, result: s.result }
      }
      const army = attack ? 14 : 2
      return { a: play(army, 60), b: play(army, 30) }
    }, attack)
    const { phases, result } = r.a
    if (attack) say(result?.winner === 'attacker' && result.reason === 'citadel-captured' && phases.length === 5, 'base siege rules: a full army breaches and takes the Citadel', phases.join(' > '))
    else say(result?.winner === 'defender', 'base siege rules: a base holds against a handful', result?.reason)
    say(JSON.stringify(r.a) === JSON.stringify(r.b), 'base siege rules: the same siege at 30 and 60 frames a second')
  } else skip('base siege rules: src/bases/siege/core is not in this build')

  const hud = await page.request.get(`${env.VITE_URL}/src/bases/siege/hud/lab/lab.ts`)
  // (a page that is not there answers with the game's own index.html)
  if (hud.ok() && (await hud.text()).includes('siegeLab')) {
    await page.goto(`${env.VITE_URL}/src/bases/siege/hud/lab/?side=${attack ? 'attack' : 'defend'}`)
    await page.waitForFunction(() => window.siegeLab)
    await page.waitForTimeout(500)
    const out = await page.evaluate(() => {
      const list = [...document.querySelectorAll('.ebsg-root button')].filter((b) => b.checkVisibility({ checkVisibilityCSS: true }))
      return { n: list.length, off: list.filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 }).map((b) => b.textContent) }
    })
    say(out.n > 3 && !out.off.length, `base siege HUD: the ${attack ? 'attacker' : 'defender'}'s buttons are on the screen`, out)
    await shot(`siege-hud-${attack ? 'attack' : 'defend'}`)
  } else skip('base siege HUD: src/bases/siege/hud is not in this build')
})
