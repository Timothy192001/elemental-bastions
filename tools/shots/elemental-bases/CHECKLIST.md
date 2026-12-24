# Launch checklist: Elemental Bases

Copy into the release's issue and fill it in. **Auto** is done by `run.cjs`; look through its pictures as well as its table.

## Before

- [ ] `npx tsc --noEmit`, `npm test`, `npm run build`
- [ ] `node tools/shots/elemental-bases/run.cjs --full`: nothing failed
- [ ] Every SKIP in `summary.md` is a feature that is really not in this release
- [ ] `VERSION` in `public/sw.js` is raised

## Auto, both screens

- [ ] `picker`: a first launch asks once, the choice stays, Settings changes it
- [ ] `walk`: every base walked, every building in and out, walls hold
- [ ] `buildings`, `gates`: every screen fits, right match, right pay, both stances
- [ ] `siege-attack`, `siege-defend`: won, held and lost, with an end screen
- [ ] `queue`: a rival, nobody, no server; the AI always steps in
- [ ] `trial2` and every `mode-<id>`

## By hand, on a real iPhone and a real Android phone (landscape), and a computer

A browser without a graphics card cannot judge speed, sound or feel.

- [ ] First launch on the phone: loading screen, picker, menu; nothing under the notch or the home bar
- [ ] Turned upright and back, and sent to the background and back, in a menu and in a match
- [ ] Base: flick the walking thumb, let go and tap the prompt at once: the building opens (Chrome can take a flick for a
      scroll and swallow the next tap)
- [ ] Base: camera by thumb, by mouse and by controller; never inside a wall
- [ ] Hero in robes, battlegear and shirtless: elbows bend naturally, sash, robe and hair swing, hits show
- [ ] Each faction: name, colour and hero match on every screen
- [ ] Training and forging: numbers still right after closing and opening the page
- [ ] Arena: each door starts its match, and the Skill Points arrive once
- [ ] Siege attack: every order, each faction's breach, the inside, victory, defeat, retreat
- [ ] Siege defence: both stances, traps, lanes, the Citadel lost and held
- [ ] Queue: two phones find each other; one alone gets the AI, shown as AI; airplane mode while searching
- [ ] About 60 pictures a second on a mid-range phone in the largest siege, and after ten minutes
- [ ] Sound: battle, callouts and mute; the ring switch; back after a phone call
- [ ] Offline after one visit; an update over an old version keeps the save
- [ ] Reduced motion and the safe team colours
- [ ] Only our own names and music anywhere (Flame, Tide, Stone, Gale)

## Sign-off

| Device | Browser | Tester | Date | Result |
| --- | --- | --- | --- | --- |
| | | | | |
