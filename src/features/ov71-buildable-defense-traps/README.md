# OV-71: buildable defense traps

Ember mines, frost snares and stone spikes that a defender **lays wherever they like**: on the road before the War Gate while
the walkable city is defended ("Defend"), and on the ground before the wall in a base siege that the player defends. The
other traps of the raid (`buildable-defense-traps`, `gate-defense-traps`, `siege-tower-traps`, `combat-siege`) have places of
their own; these keep clear of every one of them, laid or not.

## Playing it

Orders, More, then one of the three tiles under "Place anywhere". The drawer shuts and the trap is in your hand: its mark lies
where your finger, the mouse or the middle of the view points, with its reach dashed round it. **Tap the ground** to lay it.
A drag still looks about and the left thumb still walks. Red with a cross: nothing can lie there. Pointing at the wall from
behind means the first ground beyond it. Orders, Escape or the right mouse button puts it back; so do 15 seconds.
Keys: Z, X, C while the tiles are to be seen; Enter lays it.

| | arms | fuse | reach | does | cools |
|---|---|---|---|---|---|
| Ember Mine | 1.6 s | 0.45 s | 2.6 m | wide blast, burns, throws back | 14 s |
| Frost Snare | 1.2 s | 0.3 s | 2.2 m | holds, then slows for 4 s | 12 s |
| Stone Spikes | 1.4 s | 0.35 s | 1.7 m | hits hardest, throws up | 16 s |

Two of each at once. One more moves the oldest, and its cool-down goes with it. They cost nothing and are not saved.

## On the screen

No button and no line while the drawer is shut. The tiles stand in the drawer (`ebot-`), where `clean-hud-orders` keeps them
behind More; the one line that says what to do is there only while a trap is carried, and no finger meets it.

The marks are drawn for noon: a dark plate, a dark line on both sides of a bright one, and an outline of its own for each kind
(round, six-sided, square), so colour is never the only sign. Arming, the line is drawn round once; stepped on, the ground it
will strike fills up from the middle; cooling, the mark is grey and its line runs round until it is armed again.

## Files

- `register.ts`: finds the fight (`cityRaid`, `joinSieges`); the rest is loaded with the first one.
- `rules.ts`: pure. `TrapField` (phases, cool-downs, the nearest free place), `TRAPS`, `RULES`.
- `front.ts`: what a fight has to give. `raid.ts`: `raid.update` is wrapped on that one raid and given back. `siege.ts`: stepped
  as one of the match's followers, strikes through `strikeAt`, sounds and shakes as the siege's own traps do.
- `hand.ts`: the trap that is carried. `tiles.ts`: the tiles and the line. `looks.ts`, `shapes.ts`: what is seen.

## Cost

Five draw calls at most (one for all marks, one a kind, one for splinters), about 2,200 triangles if everything there can be is
drawn, no light, no shader change in a fight: the two programs are asked for once and nothing is shown before they are there.
Armed and waiting they send nothing to the card. In the test, a tick leaves about 0.2 kB while they wait, 0.4 kB with six going
off again and again, and 2.9 kB with one in the hand that points somewhere else on a siege's ground each time (limit: 6 kB; in
the game the place is looked for 20 times a second).

## Balance

- Raid with nobody else helping (Tide): 25 raiders fall without them, 30 with six; it is lost either way.
- Siege, the computer on both sides, 96 sieges at 800 trophies with six traps laid once: the defenders win 37 instead of 31.

## Tests

`tests/ov71-buildable-defense-traps.vitest.ts` (runs in CI). In the built game: `lab/check.cjs` (`FRONT=raid` or `siege`,
`SIZE`, `OUT=<folder>`).

## Not done

- A controller cannot lay one: the Orders drawer itself has no controller buttons yet.
- They are laid by the defender only; the computer never lays any.
