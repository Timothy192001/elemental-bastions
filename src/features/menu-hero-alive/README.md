# menu-hero-alive

The hero on the main menu stood in one frozen pose: over a quarter of a minute their hips moved 0.0 cm and their head 2 degrees.
Now they wait like a person.

![Above: before. Middle: now, over six seconds. Below: each faction's own fighter on the Modes screen](preview.jpg)

- **They look at you,** and go on doing so while you turn them round, until you are behind them. Now and then they look at
  something else. The eyes go first, the head comes after, and a large turn of the eyes takes a blink along.
- **They shift from one leg to the other** every 6 to 11 seconds, on boots that stay where they are.
- **They lift a hand,** look at it, close it to a fist and open it again: four seconds after they appear, and at times later on.
- **They breathe** with the back and the shoulders.

Looks only, and nothing on the page. A tapped move is shown as before. With Reduce Motion, or a device set to less motion, they
stand in the menu's own pose. Blinking and the face are the work of `astra-face-realism`; this adds only where the eyes point.

- `rules.ts` (pure): what they look at and when, which leg they stand on, the hand, the breath.
- `body.ts`: the pose that makes, laid over the menu's own (`stand` in `src/hub/standing.ts`) and written where `Standing` goes back
  to in each picture, so that the cloth and the way into and out of a tapped move stay its own work. The legs are solved to the
  places the boots stand in.
- `register.ts`: wraps `Standing.update`, and `HeroFace.find` and `FaceClock.step` for the eyes.
- `lab/check.cjs`: the built menu, measured on the bones that are drawn. `MODES=1` for the factions' own bodies.

`tests/menu-hero-alive.vitest.ts` measures the shipped bodies, and fails if what is used of `Standing`'s own fields changes.
