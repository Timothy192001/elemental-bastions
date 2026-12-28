# The enemy hero's own body

In a base siege (War Gate, Attack and Defend) the other side has a hero, whom the player fights man to man. They were drawn
as a soldier of the crowd, 18% larger: some 4,600 triangles, no face, and one punch for every attack. Up close they now have
the body a duel's foe has: face and eyes, hands, a robe that swings, the motion library's guard, steps, blows and falls.

Looks only. Health, damage, reach and timing are the siege's; nothing is added to the page.

| The siege says | The body shows |
| --- | --- |
| walks round the player, comes on | steps and strides on the motion library, eyes and head on the player |
| a blow is on its way, over marked ground | a blow of their element that fits the ground: Tide two from either side, Stone a slam, Flame three in a row, Gale one kick. Drawn back as long as the sign stands, and landing with it |
| blows at soldiers | their element's chain of five |
| Stone measures the player behind its guard | the guard is up, and a blow from the front lands on it |
| struck, held, thrown | flinches to the side it came from, staggers; scratches by soldiers do not show |
| Gale springs away | a leap back |
| falls | falls, lies there and goes down as before |

Farther than 20 / 32 / 42 m from the camera (Low / Medium / High) the crowd's figure is drawn, as before.

## Files

`rules.ts` pure: the siege's champion in the words of a `CaptainState`, every number · `body.ts` the body in the field ·
`register.ts` the plugin · `lab/check.cjs` the built game

## How it is joined

- `Stage3.figure` is asked for everybody who is drawn; the hero has a key below 0. `init`, `ready` (so the body is there when
  the loading screen lifts), `draw` and `dispose` are wrapped as well, and given back.
- The body comes from the game's own `MotionStage`, met in its `ready`, and shares its clips. `CharacterFlair` does robe and
  boots. The layers of `realistic-ai-characters` find the body in the field by themselves.
- It is drawn once at each level of detail behind the loading screen, so that nothing is sent to the graphics card in the fight.
- One body at a time. It is kept for a rematch and freed when the siege is left.
- Private parts read by name: `Stage3`'s `h`, `match`, `cut`, `leader`, and `guards` of the hero's way of fighting. The test
  fails if they are renamed.

## Limits

- The third wave's champion (`siege-champions`) and the bosses of the walkable city's raid have bodies of their own already.
- Without character-forge's fighters, or when theirs does not come, the hero stays the crowd's.
- One more fighter near the camera costs what a duel's foe costs.

## Checks

```bash
npx vitest run tests/siege-enemy-hero.vitest.ts
npm run build && OUT=shots/enemy-hero node src/features/siege-enemy-hero/lab/check.cjs   # SIDE, OWN, FOE, SIZE
```
