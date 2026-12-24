// Pictures from the lab (dev server running): node src/bases/city-expansion/cannon-upgrades/lab/shots.cjs <outDir>
// Env: PORT (47321), ONLY (part of a scene's name), W / H.
const { chromium } = require('playwright')
const out = process.argv[2] || 'shots'
const AMMO = ['magma-mortar', 'ember-scattershot', 'frost-lance', 'surge-wave', 'shatter-boulder', 'quake-mortar', 'cyclone-push', 'razor-volley']
const SCENES = []
for (const a of ['magma-mortar', 'frost-lance', 'shatter-boulder', 'cyclone-push']) {
  SCENES.push([`tiers-${a}`, (l, a) => { l.show(a); l.run(0.1); l.view([3.4, 10.6, 9.4], [0, 7.9, -0.9]) }, a])
  SCENES.push([`back-${a}`, (l, a) => { l.show(a); l.run(0.1); l.view([-1.8, 9.7, -5], [-5.2, 8, -0.7]) }, a])
}
for (const a of AMMO) {
  SCENES.push([`muzzle-${a}`, (l, a) => { l.show(a); l.fire(); l.run(0.12); l.view([9, 10, 8], [0, 8, 1]) }, a])
  SCENES.push([`flight-${a}`, (l, a) => { l.show(a, 2); l.fire(1); l.run(0.42); l.view([12, 9, 6], [0, 7, 12]) }, a])
  ;[0.1, 0.4, 1.3].forEach((t, i) => SCENES.push([`hit${i}-${a}`, (l, [a, t]) => { l.show(a, 2); l.fire(1); l.land(t); l.view([8, 6, 13.5], [0, 0.6, 24]) }, [a, t]]))
}
SCENES.push(['aim', (l) => { l.show('quake-mortar', 3); l.fire(1); l.aim(true); l.run(1.6); l.view([5, 12, -10], [0, 6, 14]) }])
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const todo = SCENES.filter(([n]) => !process.env.ONLY || n.includes(process.env.ONLY))
  const one = async () => {
    const p = await b.newPage({ viewport: { width: +(process.env.W || 760), height: +(process.env.H || 460) } })
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('console', (m) => { if (m.type() === 'error' || /shader|WebGL.*(error|invalid)/i.test(m.text())) errors.push(m.text().slice(0, 900)) })
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/cannon-upgrades/lab/index.html?still`)
    await p.waitForFunction(() => window.lab, null, { timeout: 60000 })
    await p.waitForTimeout(800)
    for (let s; (s = todo.shift()); ) {
      await p.evaluate(`(${s[1]})(window.lab, ${JSON.stringify(s[2] ?? null)}); window.lab.aim(false)`)
      await p.screenshot({ path: `${out}/${s[0]}.png` })
    }
    return p
  }
  const [p] = await Promise.all([one(), one(), one()])
  if (!process.env.ONLY) for (const a of ['ember-scattershot', 'surge-wave']) console.log(a, JSON.stringify(await p.evaluate((a) => { window.lab.show(a, 3); return window.lab.bench(900) }, a)))
  console.log(JSON.stringify({ errors: [...new Set(errors)] }))
  await b.close()
})()
