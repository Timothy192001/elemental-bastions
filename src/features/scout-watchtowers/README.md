# Scout watchtowers

Two timber towers on the starter base's front wall, a lookout on each. When a wave comes up, the lookout on that side (both, for
the middle road) raises a signal flag for 8 seconds, and the road they come by is marked for 5.5: three arrows on the ground,
running the way they come, and a soft light over them that is seen past a parapet. Nothing is on the page: no button, no CSS.

| Where | The towers stand | Who is signalled |
| --- | --- | --- |
| Walking about the base | on the front wall, between the banners | nobody comes |
| Defend, the raid on the base | on the two front corners | each wave, once |
| Attack and Defend at the War Gate | on the defender's two corner towers | each attacking squad within 72 m of the wall; a road at most every 20 s |

- `rules.ts` pure: every number, where the towers stand, who is seen and when. `shapes.ts` tower, lookout, arm and flag.
  `marks.ts` the arrows and the light. `look.ts` draws them. `register.ts` puts them in the three places.
- Cost: 4 draw calls for both towers and lookouts, a fifth while a road is marked. No lights. Nothing is made in a frame. It is
  built while the base or siege loads, so no shader is compiled in a siege.
- It changes no combat number, and the towers cannot be climbed or broken.
- Test: `scout-watchtowers.test.ts`, run by `npm test` through `tests/scout-watchtowers.vitest.ts`.
- The built game: `PART=raid node src/features/scout-watchtowers/lab/check.cjs` (also `yard`, `defend`, `attack`; `EL`, `SIZE`,
  `OUT=<folder>` for pictures). Headless, a picture now and then comes out black behind the buttons, with this feature or
  without it: the game has drawn it, the browser's screenshot missed it. Take it again.

Not done: the enlarged city has no towers, and a phone's frame rate has not been measured.
