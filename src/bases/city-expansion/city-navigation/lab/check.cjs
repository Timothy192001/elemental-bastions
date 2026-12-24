// Drives the lab in a real page: npx vite --host 127.0.0.1 --port 47321, then node lab/check.cjs [folder for pictures]
const { chromium } = require('playwright')
const out = process.argv[2]
const U = 'http://127.0.0.1:47321/src/bases/city-expansion/city-navigation/lab/?still=1&quality=low&'
let bad = 0
const check = (ok, what) => {
  if (!ok) bad++
  console.log(ok ? 'PASS' : 'FAIL', what)
}
const open = async (b, query, width, height, touch = true) => {
  const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: touch })
  p.on('pageerror', (e) => check(false, `page error: ${e.message}`))
  await p.goto(U + query)
  await p.waitForFunction(() => window.lab, null, { timeout: 60000 })
  await p.evaluate(() => lab.run(0.1))
  p.shot = async (name) => out && p.screenshot({ path: `${out}/${name}.png` })
  return p
}

/** Every button on the page: on the screen, 44 px, clear of the others (the zoom button lies on the map). */
const buttons = (p) => p.evaluate(() => {
  const all = [...document.querySelectorAll('.ebnv-hud button,.ebnv-map button')].filter((b) => b.offsetParent && !b.closest('.ebnv-list'))
  const open = lab.nav.isOpen
  const r = all.filter((b) => !open || b.closest('.ebnv-map')).map((b) => [b.className || b.textContent, b.getBoundingClientRect()])
  const wrong = []
  for (const [n, a] of r) {
    if (a.width < 43.9 || a.height < 43.9) wrong.push(`${n} small ${a.width}x${a.height}`)
    if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) wrong.push(`${n} off the screen`)
    for (const [m, c] of r) if (n !== m && a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) wrong.push(`${n} over ${m}`)
  }
  const list = document.querySelector('.ebnv-list')
  if (open && list.clientHeight < 88) wrong.push(`list only ${list.clientHeight} high`)
  return wrong
})

async function sizes(b) {
  await Promise.all([[844, 390], [667, 375], [390, 844], [1280, 800]].map(async ([w, h], i) => {
    const p = await open(b, `faction=${['stone', 'flame', 'gale', 'tide'][i]}&level=5`, w, h, w < 1000)
    await p.evaluate(() => (lab.nav.setWaypoint('war-gate'), lab.run(0.1)))
    check(!(await buttons(p)).length, `${w}x${h} dial and waypoint: ${await buttons(p)}`)
    await p.shot(`dial-${w}`)
    await p.click('.ebnv-dial')
    await p.waitForTimeout(100)
    check(!(await buttons(p)).length, `${w}x${h} map: ${await buttons(p)}`)
    await p.shot(`map-${w}`)
    await p.close()
  }))
}

async function play(b) {
  const p = await open(b, 'faction=tide&level=3', 844, 390)
  const s = (f) => p.evaluate(f)
  await p.touchscreen.tap(...(await s(() => { const r = document.querySelector('.ebnv-dial').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })))
  check(await s(() => lab.nav.isOpen), 'a tap on the dial opens the map')
  // One tap on each key place's pin sets the waypoint there.
  const spots = await s(() => {
    const c = document.querySelector('.ebnv-sheet canvas').getBoundingClientRect()
    const reach = lab.nav.navigator.map.half * 1.1 + 3
    return lab.nav.places.filter((q) => !['landmark', 'building'].includes(q.kind)).map((q) => [q.id, c.x + c.width / 2 - (q.x * c.width) / 2 / reach, c.y + c.height / 2 - (q.z * c.height) / 2 / reach])
  })
  for (const [id, x, y] of spots) {
    await p.touchscreen.tap(x, y)
    check((await s(() => lab.nav.waypoint?.placeId)) === id, `one tap on the ${id} pin`)
  }
  await p.keyboard.press('Escape')
  check(!(await s(() => lab.nav.isOpen)), 'Escape closes the map')
  await p.keyboard.press('KeyM')
  check(await s(() => lab.nav.isOpen), 'M opens it')
  await p.click('.ebnv-list button:has-text("Arena")')
  await p.click('.ebnv-go')
  check(await s(() => !lab.nav.isOpen && lab.nav.navigator.walking), 'Run there closes the map and runs')
  await s(() => lab.run(3))
  await p.shot('running')
  await s(() => lab.run(30))
  check(await s(() => lab.log.includes('arrive Arena') && !lab.nav.waypoint), 'it arrives, and the waypoint goes')
  await s(() => lab.nav.openMap())
  await p.click('.ebnv-list button:has-text("Blacksmith")')
  await p.click('.ebnv-acts button:has-text("Travel")')
  check(await s(() => lab.log.includes('travel blacksmith') && Math.hypot(lab.walker.state.x - lab.nav.navigator.place('blacksmith').stand.x, lab.walker.state.z - lab.nav.navigator.place('blacksmith').stand.z) < 1), 'Travel puts the player there')
  // A tap on a signpost's board in the scene.
  const board = await s(() => {
    const n = lab.nav
    const q = n.navigator.posts[0]
    lab.walker.state.x = q.x + 1.6
    lab.walker.state.z = q.z - 2.8
    lab.run(0.1)
    lab.pin([q.x + 1.6, 1.8, q.z - 3.2], [q.x, 1.8, q.z])
    const h = n.signs.boards.find((k) => k.place.kind === 'training')
    const v = h.from.clone().lerp(h.to, 0.6).project(lab.camera)
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]
  })
  await p.touchscreen.tap(...board)
  check((await s(() => lab.nav.waypoint?.kind)) === 'training', 'a tap on the Training Ground board sets the waypoint')
  await p.shot('signpost')
  await s(() => (lab.pin(null), lab.nav.setWaypoint('war-gate')))
  const grew = await s(() => { const a = lab.nav.waypoint.z; lab.level(5); lab.run(2); return [a, lab.nav.waypoint?.z] })
  check(grew[1] > grew[0] + 80, `the War Gate waypoint moves out as the city grows: ${grew.map(Math.round)}`)
  const cost = await s(() => lab.cost())
  check(cost.calls <= 10, `signposts and light in the largest city: ${cost.calls} draws, ${cost.triangles} triangles`)
  // Nothing is left behind.
  const left = await s(() => {
    const before = { ...lab.renderer.info.memory }
    lab.nav.dispose()
    lab.nav.dispose()
    lab.draw()
    return { before, after: { ...lab.renderer.info.memory }, page: document.querySelectorAll('[class^=ebnv]').length, css: [...document.querySelectorAll('style')].some((e) => e.textContent.includes('.ebnv-')), group: lab.nav.group.parent }
  })
  check(left.page === 0 && !left.css && !left.group && left.after.textures === 0 && left.before.geometries > left.after.geometries, `dispose: ${JSON.stringify(left)}`)
  await p.close()
}

;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  await Promise.all([sizes(b), play(b)])
  await b.close()
  process.exitCode = bad ? 1 : 0
})()
