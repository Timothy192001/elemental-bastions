# IP audit (micro-step 4.9)

| File | What |
| --- | --- |
| `REPORT.md` | The audit: what to change, where, and to what |
| `FINDINGS.csv` | Every finding: where it stands, group, file, word, replacement, lines (`name`: the file's own name, or a name inside a model) |
| `audit.mjs` | Makes `FINDINGS.csv` again for the current commit. `--screen` prints what players can read, `--strict` fails while any is left |
| `safe.mjs` | The replacements (pure): `BANNED`, `place`, `safe` |
| `safe.test.mjs` | Test: `node docs/elemental-bases/ip-audit/safe.test.mjs` |

Groups: `show` the show's own words, `move` a move known from it, `kingdom`, `bend` the craft word and all built on it,
`plain` a bare "bend" that may be a knee or a road, `game` other games named as models.

`audit.mjs` runs `docs/ip-audit/scan.mjs` unchanged, so keep that file. It needs `npm ci` first, and no new dependency.

**For the Wave Manager.** Nothing to wire into the game. Add `node docs/elemental-bases/ip-audit/safe.test.mjs` to
`npm test`, and `audit.mjs --strict` to the launch check once REPORT.md section 1 is done (it fails until then). Run
`audit.mjs` again after each wave: line numbers move.
