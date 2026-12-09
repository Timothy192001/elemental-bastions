# Master plan, handoff and CLAUDE.md templates

## Contents
1. Why this format works
2. MASTER_PLAN.md template
3. The phase list that worked
4. HANDOFF.md format
5. CLAUDE.md skeleton
6. Message for whoever deploys

## 1. Why this format works

- Sessions end and context runs out. The plan, HANDOFF and CLAUDE.md are the memory: a fresh session reads them and carries on with "continue the master plan".
- Small numbered steps with a paragraph each give a clear "done" line and one commit per step.
- Autonomous mode with logged decisions keeps work moving while the owner is away, without taking choices away from them.
- Hard budgets at the top stop the slow slide into a game that only runs on a desktop.

## 2. MASTER_PLAN.md template

```markdown
# <Game> — Master Plan

Owner: <name>. Written <date>.
Step-by-step plan for making <Game> look and play like a finished game.

## INSTRUCTIONS FOR CLAUDE CODE (read this first)

**Run in AUTONOMOUS MODE:**
- Read `CLAUDE.md`, `HANDOFF.md` and this file. Work through the unticked steps in order, one at a time, without waiting.
- After each step: test, make pictures, commit, push, tick its box here, add a HANDOFF.md entry, then start the next step.
- Where a step says **ASK <OWNER>**: pick the option you recommend, build it, and record the choice and the other options under "Decisions <owner> can change".
- Use your own design judgement to fill gaps, keeping the rules and budgets.
- Stop only if something is broken after three different attempts, or the work needs money, an account, a password or a deploy. Write in HANDOFF.md exactly where you stopped and why.
- Before the session ends: push everything, write "Where I stopped" at the top of HANDOFF.md, and tell <owner> to say **"continue the master plan"**.

## The look (art direction)
<3-6 sentences in your own words: light, colour, mood, materials, motion.>
Rules of the look: real materials; wear tells a story; light is the hero; motion has weight; effects look physical; the phone budget is a hard limit.

### Performance budgets (never break these)
- 60 fps on a mid-range phone at Medium, never below 30 in the busiest scene.
- Per character ≤ 16 draw calls, ≤ 40k triangles (LODs 15k / 5k), textures ≤ 2048 (1024 phone).
- ≤ 400 live particles per effect, ≤ 2,500 on screen (Medium), half on Low.
- Every feature has Low / Medium / High behaviour tied to the quality setting.
- Measure the busiest scene before and after each step and write both numbers into HANDOFF.md.

## Rules for every step
1. Read CLAUDE.md and HANDOFF.md first; build on what is there.
2. One small, testable step at a time. Done = typecheck, tests, build green, no console errors, before / after pictures.
3. Commit, push, tick here, dated HANDOFF entry.
4. Plain English for <owner>.
5. Do not deploy (unless <owner> says so).
6. Never commit secrets or reference screenshots.
7. Free assets only, licences recorded.

## Phase 1 — <name>
<one line on what "good" looks like for this phase>

- [ ] **1.1 <Step name>**
  > <One paragraph: exactly what to build, what it should look / feel like, what to check.>

## Done log
- Phase 1:

## Decisions <owner> can change
<choice made, why, the other options, where to change it>

## Ideas for later
(<Owner> or Claude add new features here. When the phases are done, turn these into new phase steps and keep going.)
```

When ticking a step, append a short "(done <date>: what was built ... Picture `docs/master-plan/<n>-<topic>.jpg`.)" after the step name, so the plan doubles as a changelog.

## 3. The phase list that worked (adapt per game)

1. **Characters** (part by part): hands, arms, torso and cloth, face and hair, legs and feet, materials per faction, LODs and phone check.
2. **Movement**: locomotion with weight, starts / stops / turns with planted feet, idle life, jumps and landings, dodges, block / parry feel, traversal (flight here), camera feel.
3. **World and light**: time of day and sky, atmosphere and fog, wind in plants, ground detail and footprints, bases / landmarks, water / lava / ice surfaces, weather.
4. **Sound**: mix and limiter, footsteps per surface, weapon sounds, element / ability sounds, music and ambience that follow the match.
5. **Gameplay**: bot skill levels, a second mode, towers / troops / squads, classes, match flow (countdown, pause, end screens), offline / PWA.
6. **Moves and effects**: one step per faction or weapon (combo, specials, hit reactions), ultimates or big moves, reactions and finishers.
7. **Owner ideas** (here: element signature moves on a swap button and an energy bar).

Build the playable loop before Phase 1. Phases can be reordered at the owner's request (Fire effects were pulled ahead once); keep the numbering.

## 4. HANDOFF.md format

Top line, always current:
```
> **Where I stopped (<date>, <session>):** <what is done and pushed>. <Owner>: <what to try, what to ask for next>.
```

Then `## Progress log (newest first)`, one entry per step:
```
- **<date> — Master plan <n>: <name>.** Picture: `docs/master-plan/<n>-<topic>.jpg` (<what the rows show>).
  - **What changed, in plain words:** <bullets a non-coder can picture>
  - **Fixes on the way:** <bugs found while doing it>
  - **Numbers:** <script results, busy-scene ms before / after with normal spread, tests added>
  - **Check on the phone:** <what only a real device can judge, and which constant to tune>
  - **How:** <new files, functions, hooks, scripts — for the next Claude>
```

Keep an "Unverified" list (things only a real phone can show: vibration, frame rate, audio unlock, iOS layout) and a short "Rules of the road".

## 5. CLAUDE.md skeleton

- One paragraph: what the game is, who the owner is, who deploys, "do not deploy".
- Stack and commands (dev port, typecheck, test, build) and the exact list of test files in order.
- File map table: one row per file with what it owns, key functions, tuning constant names, hooks and test file. Update it every step; it is how the next session finds things without reading 6000 lines.
- Key systems: frame loop order, test hook method list, movement, combat, guard, camera conventions (yaw, forward, screen-right), sides helper, modes.
- Conventions: CSS prefixes, HUD corners, z-index table, overlay rules.
- Gotchas: headless rAF, storage try/catch, who owns pixel ratio, "do not touch the pure core without a test".
- Secrets and deploy: never commit `.env` / tokens; how to hand off a deploy.

## 6. Message for whoever deploys

```
Please deploy the latest <Game> to the PRODUCTION site.
- Repo: <url>, branch main, commit <sha> (service-worker cache version already bumped to <v>)
- Site: <host site id / url>
Steps: git pull; npm install; npm run build; deploy dist/ to production (not a preview link).
Check: on a phone in landscape, <the new thing to look for>; nothing covers the buttons; send back the URL and deploy time.
```
