# Siege command HUD (EB 3.22)

The buttons and read-outs of a siege, for either side, over the game's own stick and moves. Import from `index.ts`. It
decides nothing about the siege: the match fills in a `SiegeView`, and presses come back as a `HudAction`. No new package.

| Where | Attacker | Defender |
| --- | --- | --- |
| Left, under the health bar | Squad cards: tap to choose any number (none = all) | Tap one to choose it |
| Below | **Orders** wheel; three roads with their wall's health | Three roads: tap to send the chosen squad (none = the first in reserve) or lay the chosen trap |
| Below that | | Traps in stock; stance: Sally / Lockdown |
| Top right | Stage clock, troops left, one more countdown; the map, in the radar's place | The same, seen from the wall |

Orders wheel: hold, slide toward one, let go; or tap it and tap one. A road tapped before aims the next Shield March, Attack
Wall or Focus Turrets. Inside the walls only Regroup and Follow Hero are left, and roads and traps are gone.

Computer: `I` steps through squads (and traps), `[` `]` `\` are the roads, `O` opens the wheel and steps round it (Shift
back), Enter gives the order, Backspace or Esc closes it. For a defender `O` changes the stance.

## Wiring

```ts
const hud = createSiegeHud({
  act(a) {
    if (a.type === 'order') { const r = issueCommand(commander, scene, a.request); return r.ok ? null : PROBLEM_TEXT[r.reason] }
    // 'deploy' { squad, lane }, 'trap' { trap, lane }, 'stance' { stance }: the defender's rules; give back words if refused
  },
  orderState(r) {
    const reason = commandProblem(commander, scene, r)
    return { wait: cooldownLeft(commander, r.command, r.squads ?? scene.squads.map((s) => s.id)), problem: reason && reason !== 'cooldown' ? PROBLEM_TEXT[reason] : null }
  },
  onWheel(open) { slow = open ? WHEEL.slow : 1 }, // as with the move wheel
  keysFree: () => playing && !overlayOpen(),
})
radar.setVisible(false); hud.show(true)   // when Stage 1 begins; hud.show(false) in scenes, pauses and results
hud.update(view)                          // every frame; it draws ten times a second
```

- Keep one `SiegeView` and change it in place. The names above are those of the attack commands (EB 3.10), and their
  requests fit as they are. Lanes carry the match's own ids, so `center` (3.3) or `middle` (3.1) both work.
- `lanes` go from the ATTACKERS' left to their right for both sides; the HUD turns them round for a defender.
- The map's roads are drawn again only when `lanes` is another array or the bounds change. For the inner stage give the
  Citadel's bounds.
- `foes` and `traps` are drawn as given: leave out what this player should not see.
- Hide the match clock (`#clock`) and the target card in a siege: the status box takes their place on narrow phones.

## Files

`rules.ts` (pure: what presses mean, orders, map fit, thumb reach), `hud.ts` (`ebsg-` CSS, in `styles.ts`), `map.ts`,
`icons.ts`. From the game: `move-wheel.ts` (which item a drag points at), `minimap.ts` `worldToRadar`, `flow.ts`
`formatTime`, the war gate's stances.

## Test

- `src/bases/siege/hud/hud.test.ts`, to be added to the `test` script in `package.json`.
- With `npm run dev`: `/src/bases/siege/hud/lab/` (`?side=defend`), and `node src/bases/siege/hud/lab/check.cjs` (about 20 s):
  ten phone screens with notches over the real pad (safe area, overlaps, button size, thumb reach), real touches, keys.
