# Duel footwork camera

The Duel's camera keeps up with the footwork, in 1v1, 2v2 and 3v3:

- **Spacing.** It steps back until every foe before you is in the picture, turns its aim part of the way to the middle of them, and comes down toward the shoulders toe to toe.
- **Dashes.** The eye trails a dash and the aim leads it, on springs.
- **Heavy, charged blows.** It leans in on your shoulder while you wind one up (a held heavy or a held elemental move), and gives a little room when a foe near you begins one.
- **Walls.** It gives way before it reaches one, looks a third of a second ahead of its own way in a dash, looks over raised walls, and never stands in a stone or under the ground.

It adds nothing to the page: no button, no setting. It is a small shift on top of the game's own camera, so looking about by hand, lock-on, the camera distance and the walls work as before. With **Reduce motion** only the room for several foes and the aim are left: no lean, no trail, no coming down. On an upright phone the player stays on the middle line, so there it only moves along the line of sight.

## How it works

| File | What |
| --- | --- |
| `rules.ts` | Pure: every number (`FOOTWORK`), what the camera wants (`wish`), the springs, walls. |
| `layer.ts` | The rules on the real camera: from where the game has put it to where it should be. |
| `fight.ts` | Who stands on the other side, who winds up, what is solid: listens to functions the game calls anyway. |
| `register.ts` | The plugin, and when it comes in. |

A plugin's `update` runs before the game places its camera. The last thing the game does there is tell the sound where the ear is (`AudioBus.setListener`), so that is wrapped while the feature is on: after the game's own walls and filmed moments, before the shake. The game never sees the shift: its own camera position stays its own, and nothing adds up from frame to frame.

It steps aside for whoever films: a pinned camera (photo mode, the closing picture) at once, an Ultimate, an Art or the last blow within half a second.

## Limits

- Only the mode `duel`. Trial, Trial 2 and Online 1v1 have cameras of their own.
- A match started with the older controls (a test hook only) does not say what is solid: there the eye stays where the game has it, and only the aim follows.

## Checks

```
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/duel-footwork-camera/duel-footwork-camera.test.ts
N=1|2|3 SIZE=390x844 OUT=<folder> node src/features/duel-footwork-camera/lab/check.cjs   # with a fresh npm run dev
```
