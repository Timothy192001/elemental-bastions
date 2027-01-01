// The edit mode in the real walkable city, driven by a real mouse, keys and fingers. Needs `npm run dev`. PASS / FAIL.
// env: FACTION (stone), PORT (47321), PART=mouse|touch|sizes (all), OUT=<folder> for pictures
const { chromium } = require('playwright')
const env = process.env
const faction = env.FACTION || 'stone'
const url = `http://127.0.0.1:${env.PORT || 47321}/src/bases/city-expansion/build-edit-mode/lab/?hold&faction=${faction}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', faction, what, ok ? '' : JSON.stringify(more)) }

async function start(browser, o) {
  const context = await browser.newContext(o)
  const page = await context.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text().slice(0, 300)) })
  await page.goto(url)
  await ready(page)
  return page
}
const ready = async (page) => {
  await page.waitForFunction(() => window.lab, null, { polling: 200, timeout: 120000 })
  await page.evaluate(() => lab.run(0.1))
}
const run = (page, s = 1.2) => page.evaluate((t) => lab.run(t), s)
const at = (page, x, z, y = 0) => page.evaluate((a) => lab.page(...a), [x, z, y])
const list = (page) => page.evaluate(() => lab.edit.pieces.map((p) => ({ ...p })))
const act = (page, what) => page.click(`[data-act="${what}"]`)
const line = (page) => page.textContent('.ebbe-say')
const picture = async (page, name) => { if (env.OUT) { await run(page, 0.1); await page.screenshot({ path: `${env.OUT}/${faction}-${name}.jpg`, type: 'jpeg', quality: 86 }) } }
/** A place where a piece fits, and one more beside the city's own things where it does not, near the middle of the view. */
const spot = (page, kind, yaw = 0, near = [0, 12]) => page.evaluate(([k, y, n]) => {
  let best = null
  for (let x = -34; x <= 34; x++) for (let z = -37; z <= 37; z++) {
    if (lab.edit.grid.check({ id: 9999, kind: k, x, z, yaw: y }, lab.edit.pieces)) continue
    const d = Math.hypot(x - n[0], z - n[1])
    if (!best || d < best.d) best = { x, z, d }
  }
  return best
}, [kind, yaw, near])
const lookAt = (page, x, z) => page.evaluate(([a, b]) => { lab.edit.view.moveTo(a, b); lab.run(0.1) }, [x, z])

async function mouse(browser) {
  const page = await start(browser, { viewport: { width: 1280, height: 800 } })
  const cam = () => page.evaluate(() => [...lab.camera.position.toArray(), ...lab.camera.quaternion.toArray()].map((v) => +v.toFixed(5)))
  const before = await cam()
  const first = await list(page)
  const crowd = await page.evaluate(() => lab.edit.colliders().length)
  await page.click('#build')
  await run(page)
  say('hides the page round the city', await page.evaluate(() => getComputedStyle(document.getElementById('build')).visibility === 'hidden'))

  // place with a click, twice, the second beside the first
  await page.click('[data-group="wall"]')
  await page.click('[data-kind="wall-short"]')
  const yaw = await page.evaluate(() => lab.edit.hand.piece.yaw)
  const s = await spot(page, 'wall-short', yaw)
  await lookAt(page, s.x, s.z)
  await page.mouse.move(...(await at(page, s.x, s.z)))
  say('the ghost is under the mouse and green', await page.evaluate(([x, z]) => { const h = lab.edit.hand; return h.piece.x === x && h.piece.z === z && !h.refusal }, [s.x, s.z]))
  await picture(page, 'green')
  await page.mouse.down()
  await page.mouse.up()
  let now = await list(page)
  say('a click places it', now.length === first.length + 1 && now.at(-1).x === s.x && now.at(-1).z === s.z, now.at(-1))
  await page.mouse.move(...(await at(page, s.x, s.z)))
  say('the same ground again is refused, in words', (await line(page)) === 'One of your pieces is in the way' && await page.isDisabled('[data-act="place"]'), await line(page))
  await page.mouse.down()
  await page.mouse.up()
  say('a click on red places nothing', (await list(page)).length === first.length + 1)
  await page.mouse.move(...(await at(page, 0, s.z)))
  say('the street stays clear', (await line(page)) === 'The street must stay clear', await line(page))
  await picture(page, 'red')
  await page.keyboard.press('Escape')
  say('Escape empties the hand', await page.evaluate(() => !lab.edit.hand && lab.edit.active))

  // pick it up and drag it
  const kinds = async (k) => (await list(page)).filter((p) => p.kind === k)
  const mine = (await kinds('wall-short'))[0]
  const free = await spot(page, 'wall-short', mine.yaw, [mine.x, mine.z + 6])
  await page.mouse.move(...(await at(page, mine.x, mine.z)))
  await page.mouse.down()
  const [tx, ty] = await at(page, free.x, free.z)
  await page.mouse.move(tx, ty, { steps: 8 })
  await page.mouse.up()
  const moved = (await kinds('wall-short'))[0]
  say('dragging moves it', moved.x === free.x && moved.z === free.z && moved.id === mine.id, [mine, free, moved])

  // turn, view, undo, redo
  await page.evaluate(() => { lab.edit.grid.real = lab.edit.grid.check; lab.edit.grid.check = () => null })
  await page.keyboard.press('r')
  await page.evaluate(() => { lab.edit.grid.check = lab.edit.grid.real })
  const turned = (await kinds('wall-short'))[0]
  say('R turns it a quarter', Math.abs(((turned.yaw - moved.yaw + 7) % (Math.PI * 2)) - ((Math.PI / 2 + 7) % (Math.PI * 2))) < 1e-6, [moved.yaw, turned.yaw])
  await page.keyboard.press('Control+z')
  say('Ctrl+Z takes one step back', (await kinds('wall-short'))[0].yaw === moved.yaw)
  await page.keyboard.press('Control+Shift+z')
  say('and Ctrl+Shift+Z goes on', (await kinds('wall-short'))[0].yaw === turned.yaw)
  await page.keyboard.press('Control+z')
  const v0 = await page.evaluate(() => [lab.edit.view.x, lab.edit.view.z, lab.edit.view.yaw, lab.edit.view.distance])
  await page.keyboard.down('d')
  await run(page, 0.4)
  await page.keyboard.up('d')
  await page.keyboard.press('e')
  await page.mouse.move(640, 300)
  await page.mouse.wheel(0, 300)
  await page.waitForTimeout(100)
  await run(page)
  const v1 = await page.evaluate(() => [lab.edit.view.x, lab.edit.view.z, lab.edit.view.yaw, lab.edit.view.distance])
  say('keys and wheel move the view', Math.hypot(v1[0] - v0[0], v1[1] - v0[1]) > 2 && Math.abs(v1[2] - v0[2] - Math.PI / 2) < 0.01 && v1[3] > v0[3] * 1.2, [v0, v1])

  // the city's own house: chosen, taken away, and undone
  const house = (await list(page)).find((p) => p.kind === 'merchant-house')
  await lookAt(page, house.x, house.z)
  await page.mouse.click(...(await at(page, house.x, house.z, 6)))
  say('a click chooses a house', await page.evaluate((id) => lab.edit.chosen === id, house.id))
  await picture(page, 'chosen')
  await page.keyboard.press('Delete')
  say('Delete takes it away', !(await list(page)).some((p) => p.id === house.id))
  await page.click('[data-group="building"]')
  await page.click('[data-kind="courtyard-shrine"]')
  await page.keyboard.press('Escape')

  // cancel asks once, then everything is as it was
  await act(page, 'cancel')
  say('Cancel asks first', await page.evaluate(() => lab.edit.active) && /again/.test(await line(page)))
  await act(page, 'cancel')
  say('Cancel drops it all', JSON.stringify(await list(page)) === JSON.stringify(first) && await page.evaluate((n) => !lab.edit.active && lab.edit.colliders().length === n, crowd))
  say('and saves nothing', await page.evaluate(() => localStorage.getItem('eb_city_layout') === null))
  say('the camera is given back', JSON.stringify(await cam()) === JSON.stringify(before), [before, await cam()])

  // keep it, load the page again, walk into it
  await page.click('#build')
  await run(page, 0.2)
  await page.click('[data-group="wall"]')
  await page.click('[data-kind="wall-short"]')
  const k = await spot(page, 'wall-short', yaw)
  await lookAt(page, k.x, k.z)
  await page.mouse.move(...(await at(page, k.x, k.z)))
  await page.keyboard.press('Enter')
  await act(page, 'done')
  say('Done closes', await page.evaluate(() => !lab.edit.active))
  await page.reload()
  await ready(page)
  now = await list(page)
  say('the layout is there after a reload', now.length === first.length + 1 && now.some((p) => p.kind === 'wall-short' && p.x === k.x && p.z === k.z), now.length)
  const stop = await page.evaluate(({ x, z, yaw: y }) => {
    // straight at the wall's back, from 3 m off
    const w = lab.walker
    Object.assign(w.state, { x: x - Math.sin(y) * 3, z: z - Math.cos(y) * 3, yaw: y })
    w.orbit.yaw = y
    for (let i = 0; i < 90; i++) w.update(1 / 30, { moveX: 0, moveY: 1, lookX: 0, lookY: 0, wheel: 0, sprint: false, interact: false })
    return (w.state.x - x) * Math.sin(y) + (w.state.z - z) * Math.cos(y)
  }, { ...k, yaw })
  say('a walker is stopped by it', stop < -1.2 && stop > -3.2, stop)
  await page.click('#build')
  await run(page, 0.2)
  await act(page, 'reset')
  say('Start over is the city as it came', (await list(page)).length === first.length)
  await act(page, 'done')

  // nothing grows from opening and closing; nothing is left at the end
  const memory = () => page.evaluate(() => { lab.build(); lab.edit.take('wall-short'); lab.edit.take('merchant-house'); lab.run(0.1); lab.edit.close(false); lab.run(0.1); return lab.info() })
  await memory()
  const m1 = await memory()
  for (let i = 0; i < 4; i++) await memory()
  const m2 = await memory()
  say('opening again costs no memory', m1.geometries === m2.geometries && m1.textures === m2.textures && m1.programs === m2.programs, [m1, m2])
  const left = await page.evaluate(() => { lab.edit.dispose(); return { bar: document.querySelectorAll('.ebbe-root,.ebbe-on').length, drawn: lab.world.scene.children.filter((c) => /^build-/.test(c.name)).length } })
  say('dispose leaves nothing', !left.bar && !left.drawn, left)
  say('no errors (mouse)', !page.errors.length, page.errors)
  await page.context().close()
}

async function touch(browser) {
  const page = await start(browser, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  const cdp = await page.context().newCDPSession(page)
  const fingers = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  const swipe = async (from, to) => {
    await fingers('touchStart', [from])
    for (let i = 1; i <= 8; i++) await fingers('touchMove', [[from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]])
    await fingers('touchEnd', [])
  }
  const n = (await list(page)).length
  await page.tap('#build')
  await run(page)
  await picture(page, 'phone-shelf')
  await page.tap('[data-group="tower"]')
  await page.tap('[data-kind="watchtower"]')
  await run(page, 0.1)
  const s = await spot(page, 'watchtower')
  await lookAt(page, s.x, s.z - 3)
  await page.touchscreen.tap(...(await at(page, s.x + 2, s.z)))
  say('a tap brings the ghost, and places nothing', await page.evaluate((x) => lab.edit.hand?.piece.x === x, s.x + 2) && (await list(page)).length === n)
  await swipe(await at(page, s.x + 2, s.z), await at(page, s.x, s.z))
  say('a finger drags the ghost', await page.evaluate(([x, z]) => lab.edit.hand?.piece.x === x && lab.edit.hand.piece.z === z, [s.x, s.z]), await page.evaluate(() => lab.edit.hand))
  await picture(page, 'phone-ghost')
  await page.tap('[data-act="place"]')
  let now = await list(page)
  say('Place builds it', now.length === n + 1 && now.at(-1).x === s.x && now.at(-1).z === s.z, now.at(-1))
  await page.tap('[data-act="putBack"]')

  const view = () => page.evaluate(() => ({ x: lab.edit.view.x, z: lab.edit.view.z, d: lab.edit.view.distance }))
  const a = await view()
  await swipe([300, 200], [420, 170])
  const b = await view()
  say('a finger on the ground slides the view', Math.hypot(b.x - a.x, b.z - a.z) > 3 && (await list(page)).length === n + 1, [a, b])
  await fingers('touchStart', [[380, 180]])
  await fingers('touchStart', [[380, 180], [460, 180]])
  for (let i = 1; i <= 6; i++) await fingers('touchMove', [[380 - i * 10, 180], [460 + i * 10, 180]])
  await fingers('touchEnd', [])
  await run(page)
  const c = await view()
  say('two fingers apart come closer', c.d < b.d * 0.6, [b.d, c.d])
  await page.evaluate(() => { lab.edit.view.zoom(3); lab.run(1) })

  // chosen first, then dragged
  const tower = (await list(page)).at(-1)
  await lookAt(page, tower.x, tower.z - 3)
  const on = await at(page, tower.x, tower.z, 3)
  await swipe(on, [on[0] + 60, on[1]])
  say('a swipe over a piece leaves it standing', JSON.stringify((await list(page)).at(-1)) === JSON.stringify(tower))
  await lookAt(page, tower.x, tower.z - 3)
  await page.touchscreen.tap(...on)
  say('a tap chooses it', await page.evaluate((id) => lab.edit.chosen === id, tower.id))
  await page.tap('[data-act="remove"]')
  say('Remove takes it away', (await list(page)).length === n)
  await page.tap('[data-act="undo"]')
  say('Undo brings it back', (await list(page)).length === n + 1)
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full') } })
  await page.tap('[data-act="done"]')
  say('a full device is told', await page.evaluate(() => lab.edit.active) && /could not save/.test(await line(page)), await line(page))
  await page.tap('[data-act="done"]')
  say('and the city is kept for the visit', await page.evaluate(() => !lab.edit.active) && (await list(page)).length === n + 1)
  say('no errors (touch)', !page.errors.length, page.errors)
  await page.context().close()
}

async function sizes(browser) {
  const page = await start(browser, { viewport: { width: 1280, height: 800 }, hasTouch: true })
  await page.evaluate(() => lab.build())
  for (const [width, height] of [[1280, 800], [844, 390], [667, 375], [568, 320], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height })
    for (const state of ['shelf', 'hand', 'chosen']) {
      await page.evaluate((s) => {
        lab.edit.act('putBack')
        lab.edit.act('putBack')
        if (s === 'hand') lab.edit.take('wall-short')
        if (s === 'chosen') { lab.edit.chosen = lab.edit.pieces[0].id; lab.edit.tell('') }
      }, state)
      const wrong = await page.evaluate(() => {
        const cards = document.querySelector('.ebbe-shelf')
        const all = [...document.querySelectorAll('.ebbe-root button, .ebbe-say')].filter((e) => e.offsetParent && !cards.contains(e)).concat(cards.offsetParent ? [cards] : [])
        const box = (e) => e.getBoundingClientRect()
        const name = (e) => e.textContent.slice(0, 12)
        const out = []
        all.forEach((e, i) => {
          const r = box(e)
          if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`${name(e)} leaves the screen`)
          if (e.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5)) out.push(`${name(e)} is small`)
          for (const f of all.slice(i + 1)) {
            const q = box(f)
            if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) out.push(`${name(e)} over ${name(f)}`)
          }
        })
        return out
      })
      say(`${width}x${height} ${state}`, !wrong.length, wrong)
    }
    if (env.OUT && width < 400) await picture(page, `size-${width}`)
  }
  await page.context().close()
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const parts = { mouse, touch, sizes }
  for (const p of env.PART ? [env.PART] : Object.keys(parts)) {
    try {
      await parts[p](browser)
    } catch (e) {
      say(`${p} ran to its end`, false, String(e).slice(0, 600))
    }
  }
  await browser.close()
  process.exit(bad ? 1 : 0)
})()
