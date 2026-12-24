// Plays the quarters in a real page: walks the hero from the gate to the stands with the walker, presses, and looks at
// what is on their body. With `npm run dev` running: node src/bases/city-expansion/hero-quarters/lab/check.cjs [faction ...]
const { chromium } = require('playwright')
const factions = process.argv.slice(2).length ? process.argv.slice(2) : ['stone', 'tide', 'flame', 'gale']
let bad = 0
const say = (f, ok, what, more = '') => {
  if (!ok) bad++
  console.log(ok ? 'PASS' : 'FAIL', f, what, more)
}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all(factions.map(async (f) => {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)))
    await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/hero-quarters/lab/?still&faction=${f}&level=2`)
    await page.waitForFunction('window.lab', null, { timeout: 60000 })
    say(f, (await page.evaluate(() => window.lab.ready)).every(Boolean), 'the hero and the clothes came')
    const r = await page.evaluate(async () => {
      const { lab } = window
      const hero = lab.hero()
      const input = (o) => ({ ...{ moveX: 0, moveY: 0, sprint: false, lookX: 0, lookY: 0, wheel: 0, interact: false }, ...o })
      /** Walk to a point of the plot by the walker's own stick; false when something is in the way. */
      const walk = (x, z) => {
        for (let i = 0; i < 900; i++) {
          const s = lab.walker.state
          const [dx, dz] = [x - s.x, z - s.z]
          const d = Math.hypot(dx, dz)
          if (d < 0.25) return true
          const yaw = lab.walker.orbit.yaw
          const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)]
          lab.step(1 / 30, input({ moveX: (-dx * fz + dz * fx) / d, moveY: (dx * fx + dz * fz) / d }))
        }
        return false
      }
      const names = () => {
        const out = []
        hero.root.traverse((o) => o.visible && /^(gear_|quarters-carried)/.test(o.name) && out.push(o.name))
        return out
      }
      const color = () => {
        const c = {}
        for (const { mesh } of hero.captain.lod.parts()) c[mesh.material.name] = mesh.material.color.getHexString()
        return JSON.stringify(c)
      }
      const at = (id) => lab.quarters.interactionPoints().find((p) => p.zoneId.startsWith(`hero-quarters:${id}`))
      const press = () => {
        const label = lab.walker.prompt?.label
        const t = performance.now()
        lab.walker.tap()
        const ms = performance.now() - t
        lab.step(1 / 30)
        lab.draw()
        return { label, ms: Math.round(ms) }
      }
      const out = { way: walk(3.2, 8.5) && walk(3.6, 0) && walk(3.8, -5), plain: names(), was: color() }
      const robe = lab.quarters.interactionPoints()[2]
      out.robe = [walk(robe.x, robe.z), press(), color() !== out.was]
      const suit = at('armor-samurai')
      out.suit = [walk(suit.x, suit.z), press(), names()]
      out.off = [press(), names()]
      const arms = at('arms')
      walk(5, -6.8)
      out.arms = [walk(arms.x, arms.z), press(), hero.captain.root.userData.gear?.info.key ?? null]
      const rack = at('weapon')
      out.rack = [walk(-5, -6.5) && walk(rack.x, rack.z), press(), names()]
      out.saved = lab.book.wear
      const own = lab.quarters.interactionPoints()[0]
      out.back = [walk(own.x, own.z), press(), color() === out.was]
      out.card = (walk(-3.8, -1.4), walk(-4.2, 4), press().label)
      out.words = document.querySelector('.ebhq-card')?.textContent
      lab.setLevel(5)
      lab.play(3)
      out.five = lab.info()
      const a = await lab.again()
      const b = await lab.again()
      out.leak = [a, b]
      return out
    })
    say(f, r.way, 'walked from the gate into the hall')
    say(f, r.robe[0] && r.robe[2], 'a robe from its stand dyes the hero', JSON.stringify(r.robe[1]))
    say(f, r.suit[0] && r.suit[2].some((n) => n === 'gear_plate'), 'samurai armour is on the body', JSON.stringify(r.suit.slice(1)))
    say(f, !r.off[1].includes('gear_plate'), 'and off again')
    say(f, r.arms[0] && /none|wraps|bracers|kote/.test(r.arms[2] ?? ''), 'arm guards change', JSON.stringify(r.arms.slice(1)))
    say(f, r.rack[0] && r.rack[2].includes('quarters-carried'), 'the weapon is on the back', JSON.stringify(r.rack[1]))
    say(f, r.saved.weapon && r.saved.design.gauntlets !== 'own', 'the host was given it to keep')
    say(f, r.back[0] && r.back[2], "the everyday robe brings back the fighter's own colours")
    say(f, /:/.test(r.card) && r.words?.length > 10, 'a trophy tells what it is', r.words)
    say(f, r.five.level === 5 && r.five.risen === 1 && r.five.calls <= 40 && r.five.triangles < 270000, 'level 5 stands', `${r.five.calls} calls, ${r.five.triangles} triangles`)
    say(f, r.leak[0].geometries === r.leak[1].geometries && r.leak[0].textures === r.leak[1].textures, 'nothing is left behind', JSON.stringify(r.leak))
    say(f, !errors.length, 'no errors', errors.join(' | '))
    await page.close()
  }))
  await browser.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})()
