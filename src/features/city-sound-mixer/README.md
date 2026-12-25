# City sound mixer

A round button at the right edge of the walkable city opens a drawer with five sliders, **Mute** and **Reset**. One walks on
while it is open, and hears the change. `src/features/registry.ts` finds it; nothing outside this folder was changed. CSS
prefix `ebmx-`.

| Slider | What it is | Kept in |
| --- | --- | --- |
| Master | Settings' Master volume | `eb_settings` |
| War drums | the drums of `soundscape-wardrums`. They go with the Music slider until this one is touched; from then on only Master and Mute are over them | `elemental-bases-sound-mixer-v1` |
| City | Settings' Ambience: birds, water, forge, market, street | `eb_settings` |
| Combat | Settings' Effects: blows, elements, siege; also footsteps and buttons | `eb_settings` |
| Voices | Settings' Voices: orders, shouts, callouts, voice chat | `eb_settings` |

They are the game's own settings, so they hold in every mode and Settings shows the same values. Mute is the game's Sound
button. Letting go of War drums or Combat plays one stroke or one parry. Reset gives the game's defaults, and the drums back
to Music.

## How it works

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: joins the rest |
| `rules.ts` | Pure: the channels, the drums' volumes, what storage holds, where the button may stand |
| `drawer.ts`, `styles.ts` | The page |
| `knobs.ts` | Writes the settings. `settings.ts` has no way in but its own panel, so that is opened and closed in one call, unpainted, and its sliders are used off the page. An exported `updateSettings(patch)` there would replace this file |
| `drums.ts` | Wraps `DrumEngine.setLevels` of `soundscape-wardrums`, found by path. Without that folder there is no such slider |

**Room.** The button stands over the emote button, or at the first free place up that edge, then up the other (in a raid the
right edge is full on a phone held sideways). What the open drawer lies on is hidden until it is shut, the throws and the
gate's buttons in a raid too: the raid goes on meanwhile. The drawer shuts by itself when a building's screen opens over it.

## Limits

- Not in a visit, while building or decorating, or in a match (there it is Settings' Sound tab).
- No slider for the music itself: that is in Settings.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-sound-mixer/city-sound-mixer.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, with `npm run dev` freshly started:

```bash
ONLY=844x390,390x844 PART=walk OUT=/tmp/mixer node src/features/city-sound-mixer/lab/check.cjs
```
