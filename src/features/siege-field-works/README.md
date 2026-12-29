# Field works outside the walls

The garrison's army that meets an attack out on the field (`siege-field-army`) has dug in. At each of its stands two rows of
sharpened stakes stand beside the road, and a standard in the base's colours that is seen from the camp: the player sees where
the lines are, and that one is broken when its standard falls. No button and nothing on the page.

- **Where**: at the squads' own stands, first and second line, wherever the ground has room. The road itself is always free.
- **Solid** for the player's fighter, until the wall is breached. Soldiers do not know of them: they keep to the roads mostly, and
  one who leaves the road may be seen to walk through a row. Solid for them too, squads hung on the stakes and lost time: at 2200
  trophies the attackers won 2 sieges of 60 in place of 7.
- **Lost**: when the stand's squad has fallen, or is 10 m nearer to the wall. The standard then lies where it stood.
- Defending is as it was. Without `siege-field-army` there are no works.

They only read the siege: with them it is the same siege, step for step (the test compares).

Files: `rules.ts` pure, every number · `siege.ts` pure, one siege's works · `looks.ts` stakes and standards (two draw calls, one
material, no light, nothing written but a falling standard) · `register.ts` the plugin · `lab/`.

```bash
npx vitest run tests/siege-field-works.vitest.ts      # in npm test
npm run build && OUT=<folder> node src/features/siege-field-works/lab/check.cjs      # SIZE=390x844, OWN, FOE
```
