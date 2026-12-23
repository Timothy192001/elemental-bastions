// Trial 2's buttons and bars from tools/bend-hud-lab (dev server).
//   node tools/shots/bend-hud.cjs            pictures per device and state -> OUT/bend-hud-<screen>-<state>.png
//   CHECK=1 node tools/shots/bend-hud.cjs    real touches (two fingers at once), keys and a fake controller: PASS / FAIL
// Env: KIT (water | fire | air: with CHECK=1 their own buttons and the layout; left out: earth, with the touch, key and controller drills), PORT (47321), OUT (shots), ONLY (a part of a picture's name).
const { chromium } = require('playwright')
const port = process.env.PORT || 47321
const out = process.env.OUT || 'shots'
const only = process.env.ONLY || ''

/** what each state does to the lab */
const STATES = {
  ready: (l) => l.reset(),
  cooling: (l) => {
    l.reset()
    l.state.stamina = 61
    l.cool({ 'stone-wall': 3.6, 'slab-shot': 0.5, 'mountain-spikes': 4.4, 'stone-ride': 1.8, 'earth-block': 2.6, 'stone-kick': 5.1, dodge: 0.6 })
  },
  low: (l) => {
    l.reset()
    l.state.stamina = 11
    l.state.rest = -99
  },
  active: (l) => {
    l.reset()
    l.fake({ active: 'mountain-spikes' })
    l.pick('stone')
  },
  denied: (l) => {
    l.reset()
    l.state.stamina = 9.5
    l.state.rest = -99
    l.pick('stone')
    l.run(1)
    l.bend.push('mountain-spikes')
    l.run(24)
  },
  frozen: (l) => {
    l.reset()
    l.state.frozen = 1.7
  },
  stunned: (l) => {
    l.reset()
    l.ctx.stun = 2
  },
  // the press has counted, the ice has not burst yet
  breaking: (l) => {
    l.reset()
    l.state.frozen = 1.7
    l.run(2)
    l.bend.push('break-free')
    l.run(3)
  },
  // the round is called over the start card, and the longest call of all at the end of a round
  opening: (l) => {
    l.reset()
    l.brief()
    l.call('Hajime!')
  },
  closing: (l) => {
    l.reset()
    l.call('K.O. · You win the round')
  },
}

const PS = 'DualSense Wireless Controller'
const XBOX = 'Xbox Wireless Controller'
/** a phone's notch and home bar [top, right, bottom, left] */
const NOTCH = [0, 47, 21, 47]
// `key`: a key was pressed last (a keyboard on a phone or a tablet); `browser`: a phone's browser with its bars showing
const SCREENS = [
  { name: 'keys-1280', w: 1280, h: 800, states: ['ready', 'cooling', 'low', 'active', 'denied', 'frozen', 'breaking', 'stunned', 'opening', 'closing'] },
  { name: 'ps-1280', w: 1280, h: 800, pad: PS, states: ['ready', 'cooling', 'frozen'], shoulder: 4 },
  { name: 'xbox-1280', w: 1280, h: 800, pad: XBOX, states: ['ready', 'cooling'], shoulder: 5 },
  { name: 'keys-844', w: 844, h: 390, states: ['ready', 'cooling', 'denied', 'frozen'] },
  { name: 'keys-667', w: 667, h: 375, key: true, states: ['ready', 'cooling', 'frozen'] },
  { name: 'phone-keys-844', w: 844, h: 390, touch: true, key: true, notch: NOTCH, states: ['ready', 'cooling'] },
  { name: 'phone-pad-844', w: 844, h: 390, pad: PS, touch: true, notch: NOTCH, states: ['ready', 'cooling', 'frozen', 'opening'], shoulder: 6 },
  { name: 'phone-pad-667', w: 667, h: 375, pad: XBOX, touch: true, states: ['cooling'] },
  { name: 'phone-844', w: 844, h: 390, touch: true, notch: NOTCH, states: ['ready', 'cooling', 'low', 'active', 'denied', 'frozen', 'breaking', 'stunned', 'opening', 'closing'] },
  { name: 'phone-667', w: 667, h: 375, touch: true, states: ['ready', 'cooling', 'denied', 'frozen', 'opening', 'closing'] },
  { name: 'phone-932', w: 932, h: 430, touch: true, notch: [0, 59, 21, 59], states: ['cooling', 'frozen'] },
]

const errors = []
async function open(b, s) {
  const c = await b.newContext({ viewport: { width: s.w, height: s.h }, hasTouch: !!s.touch, isMobile: !!s.touch, deviceScaleFactor: s.touch ? 2 : 1 })
  if (s.settings) await c.addInitScript((set) => localStorage.setItem('eb_settings', JSON.stringify({ ...set, version: 2 })), s.settings)
  const p = await c.newPage()
  p.on('pageerror', (e) => errors.push(`${s.name}: ${e}`))
  await p.goto(`http://127.0.0.1:${port}/tools/bend-hud-lab/${process.env.KIT ? `?kit=${process.env.KIT}` : ''}`)
  await p.waitForFunction(() => window.ready, null, { timeout: 60000 })
  await p.evaluate(({ notch, pad, shoulder }) => {
    lab.auto(false)
    if (notch) lab.notch(...notch)
    if (pad) {
      lab.input.padScript = { id: pad, axes: [0, 0, 0, 0], buttons: Array(17).fill(false) }
      lab.input.padScript.buttons[shoulder ?? 16] = true
    }
    lab.run(1)
  }, s)
  if (s.key) {
    await p.keyboard.press('KeyW')
    await p.evaluate(() => lab.run(1))
  }
  return p
}

async function pictures(b) {
  for (const s of SCREENS) {
    const todo = s.states.filter((st) => `${s.name}-${st}`.includes(only))
    if (!todo.length) continue
    const p = await open(b, s)
    for (const st of todo) {
      // the state before is over first (Break Free stays for a moment after the ice)
      await p.evaluate(() => (document.querySelector('#ebx-brief')?.remove(), lab.call(''), lab.reset(), lab.run(30)))
      await p.waitForTimeout(100) // (the radar draws 15 times a second of real time)
      await p.evaluate(`(${STATES[st]})(window.lab); ${s.touch ? '' : 'lab.brief(); '}lab.run(${st === 'denied' ? 1 : 3})`)
      if (st !== 'denied') await p.waitForTimeout(300) // what the state before left behind has faded
      const file = `${out}/bend-hud-${s.name}-${st}.png`
      await p.screenshot({ path: file })
      console.log(file)
    }
    await p.context().close()
  }
}

let failed = 0
function check(name, ok, got) {
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  got ${JSON.stringify(got)}`}`)
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** what the Break-Free line says ('' = not on screen) */
const heldText = (p) => p.evaluate(() => { const h = document.querySelector('.ebe-held'); return h.hidden ? '' : h.querySelector('p').textContent })

async function touches(b) {
  const p = await open(b, { name: 'touch', w: 844, h: 390, touch: true, notch: NOTCH })
  const cdp = await p.context().newCDPSession(p)
  const fingers = new Map()
  // one frame of the game after every touch event, so what it did is in the log at once
  const send = async (type) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers].map(([id, [x, y]]) => ({ id, x, y })) })
    await p.evaluate(() => lab.run(1))
  }
  const down = (...f) => (f.forEach(([id, x, y]) => fingers.set(id, [x, y])), send('touchStart'))
  const move = (id, x, y) => (fingers.set(id, [x, y]), send('touchMove'))
  // one finger of two is lifted by leaving it out of the next list; touchEnd lifts them all
  const up = (id) => (fingers.delete(id), send(fingers.size ? 'touchMove' : 'touchEnd'))
  const log = () => p.evaluate(() => ({ ...lab.log, moves: [...lab.log.moves] }))
  const fresh = () => p.evaluate(() => (lab.reset(), lab.run(1)))
  /** the middle of a button, by its name on screen */
  const at = (name) =>
    p.evaluate((n) => {
      const el = [...document.querySelectorAll('#touch button')].find((e) => e.offsetParent && (e.querySelector('.ebe-name')?.textContent ?? e.textContent) === n)
      const r = el.getBoundingClientRect()
      return [r.left + r.width / 2, r.top + r.height / 2]
    }, name)

  await fresh()
  await down([1, 150, 280])
  await move(1, 150, 225)
  let l = await log()
  check('the left thumb walks', l.forward > 0.9, l.forward)
  await down([2, ...(await at('Splitstone'))])
  l = await log()
  check('a second finger fires a move as it lands, still walking', same(l.moves, ['splitstone']) && l.forward > 0.9, l)
  const [x, y] = await at('Splitstone')
  await move(2, x - 60, y - 40)
  await move(2, x - 160, y - 90)
  l = await log()
  check('dragging off that button neither turns the camera nor fires again', l.look === 0 && l.moves.length === 1, l)
  await up(2)
  l = await log()
  check('letting go does nothing more, and the walk goes on', l.moves.length === 1 && l.forward > 0.9 && l.look === 0, l)
  await up(1)

  for (const [tab, names, ids] of [
    ['Stone', ['Earth Block', 'Spikes', 'Stone Ride', 'Dodge'], ['earth-block', 'mountain-spikes', 'stone-ride', 'dodge']],
    ['Earth', ['Splitstone', 'Stone Wall', 'Slab Shot', 'Gauntlets', 'Slam', 'Dodge'], ['splitstone', 'stone-wall', 'slab-shot', 'rock-gauntlets', 'seismic-slam', 'dodge']],
  ]) {
    await fresh()
    if (tab !== 'Earth') { // (it is open already; a tap on the open tab goes over to the other)
      await down([1, ...(await at(tab))])
      await up(1)
    }
    for (const n of names) {
      await down([1, ...(await at(n))])
      await up(1)
    }
    l = await log()
    check(`${tab} tab, then each of its buttons once`, same(l.moves, ids) && l.look === 0, l.moves)
  }

  await fresh()
  const tabs = await p.evaluate(() => [...document.querySelectorAll('#touch .ebe-tab')].filter((e) => e.offsetParent).map((e) => e.textContent.trim()))
  check('two tabs, Earth and Stone, and no other element', tabs.length === 2 && /Earth/.test(tabs[0]) && /Stone/.test(tabs[1]), tabs)
  await fresh()
  await down([1, ...(await at('Block'))])
  const on = (await log()).guards
  await up(1)
  l = await log()
  check('Block for as long as the thumb is on it', on && !l.guards && l.look === 0 && l.moves.length === 0, l)

  await fresh()
  await down([1, ...(await at('Dodge'))], [2, ...(await at('Punch'))])
  l = await log()
  check('two buttons in the same touch both count', same(l.moves, ['dodge']) && l.punches === 1 && l.attack, l)
  await up(1)
  await up(2)
  for (const simple of [true, false]) {
    await fresh()
    await p.evaluate((s) => (lab.input.simple = s), simple)
    await down([1, ...(await at('Jump'))])
    l = await log()
    check(`Jump acts on touch-down (Simple controls ${simple ? 'on' : 'off'})`, l.jumps === 1 && l.jumpEdges === 1 && l.dodges === 0, l)
    await up(1)
  }
  await fresh()
  await down([1, 470, 200])
  await move(1, 440, 190)
  await up(1)
  l = await log()
  check('the empty field still turns the camera', l.look > 0 && l.moves.length === 0, l)

  await fresh()
  await p.evaluate(() => ((lab.state.frozen = 2), lab.run(2)))
  const free = await at('Break Free')
  await down([1, ...free])
  await up(1)
  await p.evaluate(() => lab.run(4))
  const st = await p.evaluate(() => ({ id: lab.state.id, moves: [...lab.log.moves] }))
  check('Break Free breaks free', same(st, { id: 'break-free', moves: ['break-free'] }), st)
  await p.evaluate(() => ((lab.state.frozen = 0), lab.run(2)))
  await down([1, ...free])
  await up(1)
  l = await log()
  check('the next hurried tap there does not land on a move', same(l.moves, ['break-free']), l.moves)
  await p.evaluate(() => lab.run(30))

  // the whole of it as it runs by itself: the press counts, the ice bursts, the four moves are back
  await fresh()
  await p.evaluate(() => ((lab.state.frozen = 2), lab.run(2)))
  const said = [await heldText(p)]
  await down([1, ...free])
  await up(1)
  said.push(await heldText(p))
  const burst = await p.evaluate(() => { let n = 0; while (lab.state.frozen > 0 && n < 119) (lab.run(1), n++); return n / 60 })
  await p.evaluate(() => lab.run(60))
  said.push(await heldText(p))
  check('the line says that the tap has counted, and goes with the ice', same(said, ['Frozen! Tap Break Free', 'Frozen! Breaking free…', '']) && burst < 1, { said, burst })
  await down([1, ...(await at('Splitstone'))])
  await up(1)
  l = await log()
  check('then the moves are back under the thumb', l.moves[l.moves.length - 1] === 'splitstone' && (await p.evaluate(() => document.getElementById('ebe-touch').className)) === '', l.moves)
  check('the device is touch', (await p.evaluate(() => lab.bend.device())) === 'touch')
  await p.context().close()
}

async function keys(b) {
  const p = await open(b, { name: 'keys', w: 1280, h: 800 })
  const log = () => p.evaluate(() => ({ ...lab.log, moves: [...lab.log.moves] }))
  const tap = async (k) => {
    await p.keyboard.down(k)
    await p.evaluate(() => lab.run(1))
    await p.keyboard.up(k)
    await p.evaluate(() => lab.run(1))
  }
  const ALL = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal']
  const four = ['splitstone', 'stone-wall', 'slab-shot', 'rock-gauntlets']
  const rest = ['earth-block', 'mountain-spikes', 'stone-ride', 'dodge', ...four]
  await p.evaluate(() => lab.reset())
  for (const k of ALL) await tap(k)
  let l = await log()
  check('every key gives its move once', same(l.moves, [...four, ...rest, 'seismic-slam', ...rest.slice(1)]), l.moves)
  await tap('Tab')
  for (const k of ['KeyQ', 'KeyE', 'KeyR', 'KeyF']) await tap(k)
  l = await log()
  check('Tab, and the shared row is Stone', same(l.moves.slice(-4), ['earth-block', 'mountain-spikes', 'stone-ride', 'dodge']) && l.locks === 0, l.moves)
  await tap('Tab')
  await p.keyboard.down('KeyK')
  await p.evaluate(() => lab.run(2))
  const guards = (await log()).guards
  await p.keyboard.up('KeyK')
  await p.evaluate(() => lab.run(1))
  check('K held blocks', guards && !(await log()).guards, guards)
  for (const k of ['KeyT', 'KeyG', 'KeyL', 'KeyU']) await tap(k)
  l = await log()
  const usual = ['swaps', 'dashes', 'dodges', 'skills', 'switches', 'abilities', 'storms']
  check('none of the usual jobs of those keys is done', usual.every((k) => l[k] === 0) && !l.holds && !(await p.evaluate(() => lab.wheel.isOpen())), l)
  await tap('KeyJ')
  await tap('Space')
  l = await log()
  check('J punches, Space jumps', l.punches === 1 && l.jumps === 1 && l.jumpEdges === 1, l)
  await p.keyboard.down('KeyW')
  await p.keyboard.down('Shift')
  await tap('KeyE')
  l = await log()
  check('a move while sprinting: the run goes on', l.forward === 1 && l.sprint && l.moves[l.moves.length - 1] === 'stone-wall', l)
  await p.keyboard.up('Shift')
  await p.keyboard.up('KeyW')
  await p.evaluate(() => ((lab.state.frozen = 2), lab.run(1)))
  await tap('KeyF')
  check('F breaks free, and the line says so', (await p.evaluate(() => lab.state.id)) === 'break-free' && (await heldText(p)) === 'Frozen! Breaking free…', await heldText(p))
  await p.evaluate(() => (lab.reset(), (lab.state.frozen = 2), lab.run(2)))
  await tap('KeyF')
  await p.evaluate(() => ((lab.state.frozen = 0), lab.run(2)))
  await tap('KeyF')
  l = await log()
  check('a hurried second F throws no Rock Gauntlets', same(l.moves, ['break-free', 'break-free']) && (await p.evaluate(() => lab.state.id)) !== 'rock-gauntlets', l.moves)
  await p.evaluate(() => (lab.run(30), lab.reset(), lab.run(1)))
  await tap('KeyF')
  l = await log()
  check('a moment later F is Rock Gauntlets again', same(l.moves, ['rock-gauntlets']) && (await p.evaluate(() => lab.state.id)) === 'rock-gauntlets', l.moves)
  check('the device is keys', (await p.evaluate(() => lab.bend.device())) === 'keys')
  await p.evaluate(() => (lab.play(false), lab.reset()))
  for (const k of ['KeyR', 'KeyQ', 'KeyC', 'KeyF', 'KeyX', 'KeyE', 'KeyG', 'KeyZ']) await tap(k)
  l = await log()
  check('off again, every key has its usual job back', l.moves.length === 0 && usual.every((k) => l[k] >= 1) && (await p.evaluate(() => lab.wheel.isOpen())), { ...l, wheel: await p.evaluate(() => lab.wheel.isOpen()) })
  await p.context().close()
}

async function controller(b) {
  const p = await open(b, { name: 'pad', w: 1280, h: 800, pad: PS })
  const [A, B, X, Y, LB, RB, LT, RT, , , L3, R3] = [...Array(12).keys()]
  /** the buttons held in each read, one after the other */
  const play = (reads, axes = [0, 0, 0, 0]) =>
    p.evaluate(
      ({ reads, axes }) => {
        lab.input.padScript.axes = axes
        for (const r of [[], ...reads, []]) {
          lab.input.padScript.buttons = Array.from({ length: 17 }, (_, i) => r.includes(i))
          lab.run(1)
        }
        lab.input.padScript.axes = [0, 0, 0, 0]
        const l = { ...lab.log, moves: [...lab.log.moves] }
        lab.reset()
        return l
      },
      { reads, axes },
    )
  await play([])
  for (const [name, sh, ids] of [['L1', LB, ['splitstone', 'stone-wall', 'slab-shot', 'rock-gauntlets']], ['L2', LT, ['earth-block', 'mountain-spikes', 'stone-ride', 'dodge']], ['R1', RB, ['splitstone', 'stone-wall', 'slab-shot', 'rock-gauntlets']]]) {
    const l = await play([A, B, X, Y].flatMap((f) => [[sh], [sh, f], [f]]))
    check(`${name} + each face button: its four moves, no jump, punch, swap, dash or block`, same(l.moves, ids) && !l.jumps && !l.jumpEdges && !l.punches && !l.swaps && !l.dashes && !l.dodges, l)
  }
  let l = await play([[A], [], [B], [], [X], [], [Y], [], [RT]])
  check('alone: jump, Dodge, punch, Slab Shot; R2 does not punch', same(l.moves, ['dodge', 'slab-shot']) && l.jumps === 1 && l.jumpEdges === 1 && l.punches === 1 && !l.dodges, l)
  l = await play([[L3], [LT], [LT]], [0, -1, 0.8, 0])
  check('the sticks still walk and look, L3 sprints, L2 is no block', l.look > 0 && !l.holds, l)
  for (const [name, held] of [['nothing', []], ['L1', [LB]], ['L2', [LT]], ['R1', [RB]]]) {
    await play([held])
    await p.evaluate(() => ((lab.state.frozen = 2), lab.run(2)))
    const got = await p.evaluate(
      ({ held, A }) => {
        const at = (...on) => ((lab.input.padScript.buttons = Array.from({ length: 17 }, (_, i) => on.includes(i))), lab.run(1))
        at(...held)
        at(...held, A)
        const id = lab.state.id
        at(...held)
        lab.state.frozen = 0
        lab.run(2)
        at(...held, A) // the hurried second press
        const out = { id, after: lab.state.id, jumps: lab.log.jumpEdges, moves: [...lab.log.moves] }
        at()
        lab.run(40)
        lab.reset()
        return out
      },
      { held, A },
    )
    check(`cross breaks free with ${name} held, as the screen says, and a second press is no move and no jump`, got.id === 'break-free' && !['splitstone', 'earth-block'].includes(got.after) && !got.jumps && got.moves.every((m) => m === 'break-free'), got)
  }
  l = await play([[R3], [], [RB], [RB, X]])
  check('R3 turns Earth to Stone: no lock-on, no storm', !l.locks && !l.storms && same(l.moves, ['stone-ride']), l)
  await play([[RT], [RT]])
  await p.evaluate((RT) => ((lab.input.padScript.buttons = Array.from({ length: 17 }, (_, i) => i === RT)), lab.run(2)), RT)
  check('R2 held blocks', await p.evaluate(() => lab.log.guards), null)
  check('the device is pad', (await p.evaluate(() => lab.bend.device())) === 'pad')
  await p.evaluate(() => lab.play(false))
  l = await play([[LB], [], [RB], [], [B], [], [A], []])
  check('off again: L1 swaps, R1 dashes, circle dodges, cross jumps', l.swaps === 1 && l.dashes === 1 && l.dodges === 1 && l.jumpEdges === 1 && l.moves.length === 0, l)
  await p.context().close()
}

/** Every size of screen and HUD: nothing of ours over the duel's bars, clock and calls, the radar, the top row, the
 * hint line or the start card; no name cut off, nothing under the notch, every button on a touch screen takes a finger
 * over at least 44 x 44 px. */
async function layout(b) {
  for (const s of [
    ...SCREENS,
    { name: 'keys-1024', w: 1024, h: 768 },
    { name: 'phone-800', w: 800, h: 360, touch: true, notch: [0, 32, 0, 32] },
    { name: 'phone-in-browser-844', w: 844, h: 340, touch: true, notch: NOTCH },
    { name: 'phone-in-browser-667', w: 667, h: 331, touch: true },
    // too small for the calls between the buttons: they lie over Slab Shot while both fighters stand still
    { name: 'phone-568', w: 568, h: 320, touch: true, tight: true },
    { name: 'tablet', w: 1180, h: 820, touch: true },
  ]) {
    if (s.name === 'xbox-1280') continue
    for (const hudScale of [0.85, 1, 1.25]) {
      const p = await open(b, { ...s, settings: { hudScale } })
      const bad = await p.evaluate(({ notch, touch, tight }) => {
        const bad = []
        const box = (el) => el.getBoundingClientRect()
        const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).opacity !== '0'
        const name = (el) => el.id || `${el.className} ${el.textContent.trim().slice(0, 14)}`
        const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
        const [t, r, bt, l] = notch ?? [0, 0, 0, 0]
        // opening: the start card with each short call; closing: the longest call of all, long after the card has gone
        for (const state of ['ready', 'frozen', 'opening', ...(tight ? [] : ['final', 'closing'])]) {
          lab.reset()
          if (state === 'frozen') lab.state.frozen = 2
          document.querySelector('#ebx-brief')?.remove()
          document.querySelector('#lookmsg').hidden = touch || state === 'final' // as game.ts: the mouse is not caught yet
          if (state !== 'closing' && state !== 'final') lab.brief()
          lab.call({ opening: 'Hajime!', final: 'Final round', closing: 'K.O. · You win the round' }[state] ?? '')
          lab.run(40) // Break Free stays for a moment after the ice (a hurried tap must not land on a move)
          const card = document.querySelector('#ebx-brief')
          if (card) card.style.animation = 'none' // it fades in: judge it at its full strength
          const ours = [...document.querySelectorAll('.ebe-group,.ebe-head,.ebe-stam,.ebe-held,#touch button')].filter(shown)
          const top = '#mute,#ebs-settings-button,#ebt-help,#btn-pause'
          const theirs = [...document.querySelectorAll(`#ebd-hud .ebd-name,#ebd-hud .ebd-hp,#ebd-hud .ebd-time,#ebd-hud .ebd-pips,#ebd-call,#ebx-brief,#hint,#lookmsg,.ebm-minimap,${top}`)].filter(shown).filter((e) => getComputedStyle(e).visibility !== 'hidden')
          if (state === 'closing' && !theirs.some((e) => e.id === 'ebd-call')) bad.push('the call was not on screen, so it was not checked')
          if (state === 'opening' && touch && !theirs.some((e) => e.id === 'ebx-brief')) bad.push('the start card was not on screen, so it was not checked')
          if (state === 'opening' && !touch && innerWidth > 760 && !theirs.some((e) => e.id === 'hint' && e.textContent)) bad.push('the hint was not on screen, so it was not checked')
          // what a finger hits 21.5 px left, right, above and below the middle of each button that can be touched now
          if (touch && state !== 'opening') {
            for (const el of [...document.querySelectorAll(`#touch button,${top}`)].filter(shown)) {
              const q = box(el)
              const cx = q.left + q.width / 2
              const cy = q.top + q.height / 2
              const miss = [[-21.5, 0], [21.5, 0], [0, -21.5], [0, 21.5]].filter(([x, y]) => !el.contains(document.elementFromPoint(cx + x, cy + y)))
              if (miss.length) bad.push(`${state}: ${name(el)} (${Math.round(q.width)} x ${Math.round(q.height)}) takes no finger at ${JSON.stringify(miss)}`)
            }
          }
          for (const a of ours) {
            const q = box(a)
            if (q.left < l - 0.5 || q.top < t || q.right > innerWidth - r + 0.5 || q.bottom > innerHeight - bt + 0.5) bad.push(`${state}: ${name(a)} is off the safe screen`)
            for (const o of theirs) if (hit(q, box(o))) bad.push(`${state}: ${name(a)} over ${name(o)}`)
          }
          // the duel's own parts: the clock clear of the buttons above it, the foe's bar of the radar, the call of the card
          const duel = '#ebd-hud,#ebd-call,#ebx-brief'
          for (const a of theirs) for (const o of theirs) if (a !== o && a.closest(duel) && a.closest('#ebd-hud') !== (o.closest('#ebd-hud') ?? 0) && hit(box(a), box(o))) bad.push(`${state}: ${name(a)} meets ${name(o)}`)
          for (const n of document.querySelectorAll('.ebe-name')) {
            const host = n.closest('button,.ebe-cell')
            if (!shown(host)) continue
            const range = document.createRange()
            range.selectNodeContents(n)
            const w = range.getBoundingClientRect()
            const h = box(host)
            if (w.left < h.left + 1 || w.right > h.right - 1) bad.push(`${state}: ${n.textContent} is wider than its button`)
          }
        }
        return [...new Set(bad)]
      }, { notch: s.notch, touch: !!s.touch, tight: !!s.tight })
      check(`${s.name} at HUD size ${hudScale}`, bad.length === 0, bad)
      await p.context().close()
    }
  }
}

/** Water's, Fire's and Air's own buttons (KIT): every one of them by touch, by key and by controller. */
async function kitMoves(b) {
  const P = await open(b, { name: 'touch', w: 844, h: 390, touch: true, notch: NOTCH })
  const kit = await P.evaluate(async (k) => {
    const m = await import('/src/game/bending-moves.ts')
    const { familyMoves, stancesOf, BEND_KITS, FAMILY_NAME } = m
    const kit = BEND_KITS[k]
    const fams = [...new Set(kit.order.filter((id) => id !== 'dodge').map((id) => m.BEND_MOVES[id].family))]
    const two = kit.families.length < 4 ? [] : stancesOf(kit)
    return { plain: fams.filter((f) => !two.includes(f)).map((f) => ({ name: FAMILY_NAME[f], ids: familyMoves(f) })), two: two.map((f) => ({ name: FAMILY_NAME[f], ids: familyMoves(f) })), rows: kit.rows.map((r) => [...r]), shared: stancesOf(kit).map((f) => ({ name: FAMILY_NAME[f], ids: familyMoves(f) })) }
  }, process.env.KIT)
  const cdp = await P.context().newCDPSession(P)
  const tap = async (i, sel) => {
    const [x, y] = await P.evaluate(([i, sel]) => {
      const r = [...document.querySelectorAll('#touch button')].filter((e) => e.offsetParent && e.matches(sel))[i].getBoundingClientRect()
      return [r.left + r.width / 2, r.top + r.height / 2]
    }, [i, sel])
    for (const type of ['touchStart', 'touchEnd']) {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchStart' ? [{ id: 1, x, y }] : [] })
      await P.evaluate(() => lab.run(1))
    }
  }
  const moves = (p) => p.evaluate(() => [...lab.log.moves])
  const tabs = [...kit.plain.map((f, i) => [f, i, kit.two.length ? 1 : i]), ...(kit.two.length ? [[kit.two[0], 2, 1], [kit.two[1], 2, 2]] : [])]
  for (const [f, tab, times] of tabs) {
    await P.evaluate(() => (lab.reset(), lab.run(1)))
    if (tab === 2) await tap(0, '.ebe-tab') // (tapped while it is open, the third turns the stance)
    for (let i = 0; i < times; i++) await tap(tab, '.ebe-tab')
    const n = await P.evaluate(() => [...document.querySelectorAll('#touch .ebe-mv:not(.ebe-block)')].filter((e) => e.offsetParent).length)
    for (let i = 0; i < n; i++) await tap(i, '.ebe-mv:not(.ebe-block)')
    const got = await moves(P)
    // (Dodge has its button on every tab)
    const own = (l) => l.filter((id) => id !== 'dodge').sort()
    check(`${f.name} by touch`, same(own(got), own(f.ids)) && got.includes('dodge'), got)
  }
  await P.context().close()
  const p = await open(b, { name: 'keys', w: 1280, h: 800 })
  const rows = [['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'], ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyG'], ['KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyT']]
  for (const [name, keys, ids, tab] of [
    ...kit.rows.map((ids, i) => [`row ${i + 1}`, rows[i], ids, false]),
    ...kit.shared.map((f, i) => [`${f.name} on the shared row`, rows[2], f.ids, i === 1]),
  ]) {
    await p.evaluate(() => (lab.reset(), lab.run(1)))
    if (tab) { await p.keyboard.press('Tab'); await p.evaluate(() => lab.run(1)) }
    for (const k of keys.slice(0, ids.length)) { await p.keyboard.press(k); await p.evaluate(() => lab.run(1)) }
    const got = await moves(p)
    check(`${name} by key`, same(got, ids), got)
  }
  await p.context().close()
}

;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  if (process.env.CHECK) for (const part of process.env.KIT ? [kitMoves, layout] : [touches, keys, controller, layout]) await part(b)
  else await pictures(b)
  await b.close()
  if (errors.length) console.log(JSON.stringify({ errors }))
  if (process.env.CHECK) console.log(failed ? `${failed} FAILED` : 'all passed')
})()
