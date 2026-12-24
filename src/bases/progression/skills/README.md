# Skill trees (EB 2.4)

One tree per faction: **Hero Combat Moves**, **Squad Formations & Siege Tactics**, **Base & Passive Perks**. Five
skills a branch, 27 points a tree. Pure data and rules; nothing in the game reads them yet. Import from `index.ts`.

Every branch has the same shape: 1 opens 2 and 3, 2 opens 4, and 5 needs 3 and 4. A squad's last tactic also needs the
hero's third skill. All four trees cost the same and their bonuses are worth the same (4.2 caps' worth).

| Call | What it does |
| --- | --- |
| `newSkillState(faction, points)` | An empty tree. The state is plain data and never changed in place |
| `canUnlock(id, state)`, `unlockBlock(id, state)` | Yes or no; or why not |
| `unlockSkill(id, state)` | The new state; the same object if it cannot be unlocked |
| `respec(state, branch?)` | Takes back everything, or one branch and what stood on it, for all the points |
| `passiveBonuses(state)` | Every bonus as a share (0.08 = 8%), held at `BONUS_CAPS` (10% or 20%) |
| `learnedMoves(state)`, `learnedTactics(state)` | Move ids of the game; squad orders |
| `normalizeSkillState(value, faction)` | A stored value made safe |
| `treeProblems(nodes)` | Cycles, missing or foreign prerequisites, double ids |

## For whoever wires it in

- `points` are only what is left to spend. Where they come from (levels, quests) is another step: add to `points`.
- The bonuses come on top of `FACTION_MULTIPLIERS`. Run the balance tests then.
- Hero skills name moves the game already has, by id and name (the test compares both), so a renamed move fails here.
- `tactic` is only a name for an order; no squad code knows `shield-march`, `flank`, `breach` or `assault` yet.
